// booking-notify — fires server-side the instant a booking enquiry is saved.
//
// This is the RELIABLE notification path. The old alert was a client-side
// ntfy beacon from the VISITOR's browser (navigator.sendBeacon in
// BookingApp.jsx) — it failed silently whenever their browser blocked
// ntfy.sh, they closed the tab, or VIC's ntfy app had been offloaded. A
// premium 3-day Rome wedding enquiry sat unseen for 5 days because of it.
//
// Now a Postgres trigger on `public.bookings` INSERT POSTs the new row here
// (see supabase/booking_notify.sql). This function:
//   1. Emails VIC via Resend (durable, hits his phone, leaves a record) — the backbone.
//   2. Fires the ntfy push server-side too (bonus, no longer browser-dependent).
// It ALWAYS returns 200 so a notification hiccup can never roll back the insert.
//
// Secrets (Supabase function env):
//   RESEND_API_KEY   (already set — shared with gig-mailer / newsletter-manager)
//   NOTIFY_TO        destination inbox(es), comma-separated (default vrentertainment67@gmail.com)
//   NOTIFY_SECRET    shared secret the DB trigger sends in x-notify-secret
//   NTFY_TOPIC       (default djvic-bookings-7k9f3hQ2pX8mN5vR)
//   WA_PHONE         VIC's WhatsApp number, digits only incl. country code (e.g. 919611711677)
//   WA_APIKEY        CallMeBot API key from the one-time opt-in (https://www.callmebot.com/blog/free-api-whatsapp-messages/)
// WhatsApp + ntfy are best-effort extras; the email is the backbone.
// Deploy with verify_jwt = false; auth is the NOTIFY_SECRET header instead.

const RESEND_KEY = Deno.env.get("RESEND_API_KEY");
const SEND_FROM = "bookings@djvicofficial.com";
const NOTIFY_TO = (Deno.env.get("NOTIFY_TO") || "vrentertainment67@gmail.com")
  .split(",").map((s) => s.trim()).filter(Boolean);
const NOTIFY_SECRET = Deno.env.get("NOTIFY_SECRET") || "";
const NTFY_TOPIC = Deno.env.get("NTFY_TOPIC") || "djvic-bookings-7k9f3hQ2pX8mN5vR";
const WA_PHONE = Deno.env.get("WA_PHONE") || "";
const WA_APIKEY = Deno.env.get("WA_APIKEY") || "";
const ADMIN_URL = "https://djvicofficial.com/admin";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-notify-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const esc = (v: unknown) =>
  String(v ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const typeLabel = (t: string) =>
  ({ wedding: "Wedding", corporate: "Corporate", private: "Private event", club: "Club / nightlife",
     festival: "Festival", sangeet: "Sangeet", birthday: "Birthday", other: "Event" } as Record<string, string>)[t] ||
  (t ? t.charAt(0).toUpperCase() + t.slice(1) : "Event");

function fmtWhen(iso?: string) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short",
      year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
    }) + " IST";
  } catch { return iso; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    // Auth: the DB trigger must present the shared secret.
    if (!NOTIFY_SECRET || req.headers.get("x-notify-secret") !== NOTIFY_SECRET) {
      return json({ error: "unauthorized" }, 401);
    }

    const body = await req.json().catch(() => ({}));
    // Accept both a bare row and a Supabase-webhook-style { record }.
    const r = body?.record || body || {};
    const name = r.name || "Someone";
    const type = typeLabel(r.event_type || "");
    const when = r.event_date
      ? (r.event_end_date && r.event_end_date !== r.event_date
          ? `${r.event_date} → ${r.event_end_date}` : r.event_date)
      : "date flexible / TBC";
    const where = [r.venue, r.city].filter(Boolean).join(", ") || "—";
    const contact = r.contact || "—";
    const budget = r.budget || "—";
    const source = r.source || "website";
    const organiser = r.organiser || "";
    const message = r.message || "";
    const received = fmtWhen(r.created_at) || fmtWhen(new Date().toISOString());

    // ── 1) Email via Resend (the reliable backbone) ──────────────────────
    let emailOk = false, emailErr = "";
    if (RESEND_KEY) {
      const row = (label: string, val: string) =>
        `<tr><td style="padding:4px 14px 4px 0;color:#8a8268;font-size:13px;white-space:nowrap;vertical-align:top">${label}</td>` +
        `<td style="padding:4px 0;color:#1a1a1a;font-size:14px">${val}</td></tr>`;
      const html =
        `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto">
          <div style="background:#0a0908;border-radius:12px 12px 0 0;padding:20px 22px">
            <div style="color:#c9a84c;font-size:12px;letter-spacing:.14em;text-transform:uppercase">New booking enquiry</div>
            <div style="color:#fff;font-size:24px;font-weight:700;margin-top:4px">${esc(name)}</div>
          </div>
          <div style="border:1px solid #e7e2d6;border-top:none;border-radius:0 0 12px 12px;padding:18px 22px">
            <table style="border-collapse:collapse;width:100%">
              ${row("Type", esc(type))}
              ${row("Date", esc(when))}
              ${row("Where", esc(where))}
              ${row("Budget", esc(budget))}
              ${row("Contact", esc(contact))}
              ${organiser ? row("Organiser", esc(organiser)) : ""}
              ${row("Source", esc(source))}
              ${row("Received", esc(received))}
            </table>
            ${message ? `<div style="margin-top:14px;padding:12px 14px;background:#f6f3ea;border-left:3px solid #c9a84c;border-radius:4px;color:#2a2a2a;font-size:14px;line-height:1.55;white-space:pre-wrap">${esc(message)}</div>` : ""}
            <a href="${ADMIN_URL}" style="display:inline-block;margin-top:18px;background:#c9a84c;color:#1a1407;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:8px">Open in admin →</a>
          </div>
        </div>`;
      const payload: Record<string, unknown> = {
        from: `DJ VIC Bookings <${SEND_FROM}>`,
        to: NOTIFY_TO,
        subject: `🎧 New ${type} enquiry — ${name} (${when})`,
        html,
      };
      // Let VIC reply straight from his inbox when the enquirer left an email.
      if (EMAIL_RE.test(contact)) payload.reply_to = contact;

      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const out = await res.json().catch(() => ({}));
        emailOk = res.ok && !!out?.id;
        if (!emailOk) emailErr = JSON.stringify(out).slice(0, 300);
      } catch (e) { emailErr = String(e).slice(0, 300); }
    } else {
      emailErr = "RESEND_API_KEY not configured";
    }

    // ── 2) ntfy push (server-side bonus) ─────────────────────────────────
    let pushOk = false;
    try {
      // Publish via JSON (not headers) so UTF-8 title/message (em dashes,
      // non-ASCII client names) don't break the request — HTTP headers are
      // latin-1 only, which silently failed the header-based version.
      const res = await fetch("https://ntfy.sh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: NTFY_TOPIC,
          title: `New booking request - ${name}`,
          message:
            `${type} · ${when}\nContact: ${contact}\nWhere: ${where}\nBudget: ${budget}` +
            (source ? `\nSource: ${source}` : "") + (message ? `\n\n"${message.slice(0, 400)}"` : ""),
          priority: 5,
          tags: ["studio_microphone", "headphone"],
        }),
      });
      pushOk = res.ok;
    } catch { /* best-effort */ }

    // ── 3) WhatsApp to VIC via CallMeBot (server-side, best-effort) ───────
    let waOk = false;
    if (WA_PHONE && WA_APIKEY) {
      try {
        // Keep client PII (phone, message) OUT of the WhatsApp text — it goes
        // through CallMeBot, a free 3rd party. Full details are in the email.
        const text =
          `🎧 New ${type} enquiry — ${name}\n` +
          `📅 ${when}\n📍 ${where}\n💰 ${budget}\n\n` +
          `Full details in your email / open ${ADMIN_URL}`;
        const u = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(WA_PHONE)}` +
          `&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(WA_APIKEY)}`;
        const res = await fetch(u);
        waOk = res.ok;
      } catch { /* best-effort */ }
    }

    return json({ ok: true, emailOk, emailErr: emailErr || undefined, pushOk, waOk });
  } catch (e) {
    // Never fail the trigger — log and return 200.
    return json({ ok: false, error: String(e).slice(0, 300) });
  }
});
