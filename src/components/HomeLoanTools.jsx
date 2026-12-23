import React, { useState, useMemo } from "react";
import { simulate, emiFor, rollForward, taxYears, compareQuote, todayStr, ymd, fyOf } from "../lib/loanMath.js";

// Tools for the Home loan tab. This repo is PUBLIC: no figures, bank names or
// personal details in this file. See HomeLoan.jsx.
export const inr = (n) => (n < -0.5 ? "−" : "") + "₹" + Math.abs(Math.round(n)).toLocaleString("en-IN");
export const lakh = (n, d = 1) => (Math.abs(n) < 100000 ? inr(n) : `${n < 0 ? "−" : ""}₹${(Math.abs(n) / 1e5).toFixed(d)} lakh`);
const plural = (n, w) => (n ? `${n} ${w}${n > 1 ? "s" : ""}` : "");
export const dur = (m) => (m <= 0 ? "No change" : [plural(Math.floor(m / 12), "year"), plural(m % 12, "month")].filter(Boolean).join(" "));
const about = (m) => (m < 0.95 ? "under a month" : dur(Math.round(m)));
export const nice = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); };
export const monthOf = (calc, m) => new Date(calc.startYear, calc.startMonth - 1 + m, 1).toLocaleDateString("en-IN", { month: "short", year: "numeric" });

const digits = (s) => String(s).replace(/[^\d]/g, "").slice(0, 10);
function Money({ id, label, value, onChange, hint }) {
  return (
    <div className="f">
      <label htmlFor={id}>{label}</label>
      <div className="amt"><span>₹</span><input id={id} className="m" inputMode="numeric" autoComplete="off" value={value === "" ? "" : Number(value).toLocaleString("en-IN")} onChange={(e) => onChange(digits(e.target.value))} /></div>
      {hint && <span className="s">{hint}</span>}
    </div>
  );
}
function Field({ id, label, hint, ...p }) {
  return <div className="f"><label htmlFor={id}>{label}</label><input id={id} autoComplete="off" {...p} />{hint && <span className="s">{hint}</span>}</div>;
}
function useSave(save, done) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(null);
  const go = async (...a) => {
    setBusy(true); setMsg(null);
    const e = await save(...a);
    setBusy(false); setMsg(e ? { bad: true, t: e } : { t: "Saved." });
    if (!e) done?.();
  };
  return [go, busy, msg && <p role="status" className={msg.bad ? "warn" : "ok"}>{msg.t}</p>, setMsg];
}

export const safetyOf = (s) => (s?.monthlyCosts && s?.months ? { need: s.monthlyCosts * s.months, have: s.savings || 0 } : null);
function Safety({ settings, spend, amount }) {
  const f = safetyOf(settings);
  if (!f) return <p className="s">Fill in your safety money under Records and this will warn you if a payment leaves you short.</p>;
  const left = f.have - (spend ? amount : 0);
  return left >= f.need
    ? <p className="ok">Your safety money stays covered: <span className="m">{inr(left)}</span> left, you want <span className="m">{inr(f.need)}</span>.</p>
    : <p className="warn">Careful: {spend ? "if this comes from savings, you'd have" : "your savings are"} <span className="m">{inr(left)}</span>, below the <span className="m">{inr(f.need)}</span> you want kept aside. Top that up first.</p>;
}

// ---------- Gig fee → loan ----------
export function Gig({ calc, settings, onLog }) {
  const [fee, setFee] = useState(""), [share, setShare] = useState(10);
  const amount = Math.min(calc.balance, Math.round(Number(fee || 0) * share / 100));
  const base = useMemo(() => simulate(calc), [calc]);
  const cur = useMemo(() => simulate(calc, { lump: amount }), [calc, amount]);
  return (
    <section className="hl-card">
      <h2>I just got paid for a gig</h2>
      <p className="s">Type what reached your account and choose how much of it goes to the loan.</p>
      <div className="grid">
        <Money id="hl-fee" label="Gig money received" value={fee} onChange={setFee} />
        <div className="f"><span className="lab">Share for the loan</span><div className="chips">{[5, 10, 15, 20, 30].map((v) => <button key={v} aria-pressed={share === v} onClick={() => setShare(v)}>{v}%</button>)}</div></div>
      </div>
      {amount > 0 && <>
        <div className="res" aria-live="polite">
          <div><span className="s">Put into the loan</span><strong className="m">{inr(amount)}</strong></div>
          <div><span className="s">Interest you save</span><strong className="gold m">{lakh(base.interest - cur.interest)}</strong></div>
          <div><span className="s">Finishes sooner by</span><strong>{about(base.exact - cur.exact)}</strong></div>
        </div>
        <Safety settings={settings} />
        {onLog && <div className="chips"><button onClick={() => onLog(amount)}>I've paid this, add it to my log</button></div>}
      </>}
    </section>
  );
}

// ---------- Extra payment log ----------
export function PayLog({ impacts, note, settings, save, remove, draft, setDraft }) {
  const [text, setText] = useState("");
  const today = todayStr();
  const date = draft.date || today, amount = Number(draft.amount || 0);
  const [go, busy, msg] = useSave(save, () => { setDraft({ amount: "", date: "" }); setText(""); });
  const total = impacts.reduce((a, p) => ({ paid: a.paid + p.amount, saved: a.saved + p.saved, months: a.months + p.months }), { paid: 0, saved: 0, months: 0 });
  return (
    <section className="hl-card" id="hl-log">
      <h2>Extra payments you've made</h2>
      {impacts.length ? (
        <div className="res">
          <div><span className="s">Extra paid so far</span><strong className="m">{lakh(total.paid)}</strong></div>
          <div><span className="s">Interest saved</span><strong className="gold m">{lakh(total.saved)}</strong></div>
          <div><span className="s">Finishes sooner by</span><strong>{about(total.months)}</strong></div>
        </div>
      ) : <p className="s">Nothing logged yet. Each payment you add shows what it saved.</p>}
      {save && <>
        <div className="grid">
          <Money id="hl-pay" label="Extra amount paid" value={draft.amount} onChange={(v) => setDraft({ ...draft, amount: v })} />
          <Field id="hl-pdate" label="Date paid" type="date" max={today} value={date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
          <Field id="hl-pnote" label="Note (optional)" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        {amount > 0 && <Safety settings={settings} spend amount={amount} />}
        <div className="chips"><button className="go" disabled={busy || !amount || !date || date > today} onClick={() => go("payment", date, { amount, note: text.trim() })}>{busy ? "Saving…" : "Add payment"}</button></div>
        {msg}
        <p className="s">This only keeps a record. It pays nothing. When you pay the bank, ask them to shorten the loan and keep the EMI the same. {note}</p>
      </>}
      {impacts.length > 0 && <ul className="log">{[...impacts].reverse().map((p) => (
        <li key={p.id}>
          <div><strong className="m">{inr(p.amount)}</strong> <span className="s">{nice(p.date)}{p.note ? ` · ${p.note}` : ""}</span>
            <span className="s d">Saved <span className="m">{lakh(p.saved)}</span>, finishes {about(p.months)} sooner</span></div>
          <div className="r"><em>{p.included ? "Before your latest bank figure" : "Not yet seen on a statement"}</em>{remove && <button className="x" onClick={() => remove(p.id, "this payment")}>Remove</button>}</div>
        </li>
      ))}</ul>}
    </section>
  );
}

// ---------- Goal ----------
export function Goal({ calc, settings, save }) {
  const base = useMemo(() => simulate(calc), [calc]);
  const end = new Date(calc.startYear, calc.startMonth - 1 + base.m, 1).getFullYear();
  const first = calc.startYear + 2;
  const [year, setYear] = useState(Math.max(first, Math.min(end - 1, settings?.goalYear || calc.startYear + 8)));
  const [go, busy, msg, setMsg] = useSave(save || (async () => ""));
  if (end - 1 <= first) return null;
  const n = (year - calc.startYear) * 12 + 12 - calc.startMonth;
  const extra = Math.max(0, Math.ceil(emiFor(calc.balance, calc.rate, n) - calc.emi));
  const cur = simulate(calc, { monthly: extra });
  return (
    <section className="hl-card">
      <h2>Pick your finish year</h2>
      <p className="s">Choose when you want to be loan-free and see what it takes at today's rate.</p>
      <label htmlFor="hl-goal"><span>Loan-free by December</span><output>{year}</output></label>
      <input id="hl-goal" type="range" min={first} max={end - 1} step="1" value={year} onChange={(e) => { setYear(+e.target.value); setMsg(null); }} />
      <div className="res" aria-live="polite">
        <div><span className="s">Extra needed every month</span><strong className="gold m">{inr(extra)}</strong></div>
        <div><span className="s">Total a month</span><strong className="m">{inr(calc.emi + extra)}</strong></div>
        <div><span className="s">Interest you save</span><strong className="m">{lakh(base.interest - cur.interest)}</strong></div>
      </div>
      {save && <div className="chips"><button disabled={busy || settings?.goalYear === year} onClick={() => go("settings", todayStr(), { ...settings, goalYear: year })}>{settings?.goalYear === year ? "This is your goal" : `Make ${year} my goal`}</button></div>}
      {msg}
    </section>
  );
}

// ---------- What if rates change ----------
export function RateShift({ calc }) {
  const [by, setBy] = useState(0.5);
  const base = useMemo(() => simulate(calc), [calc]);
  const rate = Math.max(0.5, calc.rate + by);
  const cur = useMemo(() => simulate({ ...calc, rate }), [calc, rate]);
  const more = cur.m - base.m, undo = emiFor(calc.balance, rate, base.exact) - calc.emi;
  return (
    <section className="hl-card">
      <h2>What if the interest rate changes?</h2>
      <p className="s">Your bank keeps the EMI the same and makes the loan longer or shorter instead.</p>
      <label htmlFor="hl-rate"><span>Rate goes {by < 0 ? "down" : "up"} by</span><output>{Math.abs(by).toFixed(2)}%</output></label>
      <input id="hl-rate" type="range" min="-1.5" max="2" step="0.25" value={by} onChange={(e) => setBy(+e.target.value)} />
      <div className="res" aria-live="polite">
        <div><span className="s">New rate</span><strong>{rate.toFixed(2)}%</strong></div>
        <div><span className="s">Loan finishes</span><strong>{cur.never ? "Never" : monthOf(calc, cur.m)}</strong></div>
        <div><span className="s">Interest</span><strong className={cur.never || cur.interest > base.interest ? "up m" : "gold m"}>{cur.never ? "Keeps growing" : by === 0 ? "No change" : `${lakh(Math.abs(cur.interest - base.interest))} ${by > 0 ? "more" : "less"}`}</strong></div>
      </div>
      {cur.never ? <p className="warn">At this rate your EMI would barely cover the interest. You would have to raise it by at least <strong className="m">{inr(undo)}</strong> a month.</p>
        : by > 0 ? <p className="undo">{dur(more)} longer. To cancel it out, raise the EMI by<strong className="big gold m">{inr(undo)} a month</strong></p>
        : by < 0 ? <p className="undo">{dur(-more)} shorter, as long as you keep paying the same EMI. If the bank offers to lower the EMI, say no.</p> : null}
    </section>
  );
}

// ---------- Bank quotes ----------
const QV = { yes: ["Worth switching", "#7fcf93"], maybe: ["Use it to bargain", "#e0b13c"], no: ["Stay where you are", "#a5a59c"] };
function QuoteResult({ calc, q, matchFee }) {
  const r = useMemo(() => compareQuote(calc, q.rate, q.cost, matchFee), [calc, q.rate, q.cost, matchFee]);
  if (!r) return <p className="warn">At that rate your EMI would never clear the loan.</p>;
  const [label, color] = QV[r.verdict];
  return (
    <div className="qr">
      <strong style={{ color }}>{label}</strong>
      <span className="s">{r.gross > 0 ? <>Saves <span className="m">{lakh(r.gross)}</span> of interest{r.gross > q.cost ? <>, <span className="m">{lakh(r.gross - q.cost)}</span> after costs. </> : ", less than the cost of moving. "}</> : "No interest saved. "}
        {r.net > 0 ? <>That is <span className="m">{lakh(r.net)}</span> better than putting the same cost into your loan today. </> : "You'd do better putting the same cost into your loan today. "}
        {r.match ? `Your bank would match it at about ${r.match.toFixed(2)}%.` : ""}</span>
    </div>
  );
}
export function Quotes({ calc, quotes, matchFee, save, remove }) {
  const blank = { bank: "", rate: "", cost: "", till: "" };
  const [q, setQ] = useState(blank);
  const set = (k) => (e) => setQ({ ...q, [k]: e.target ? e.target.value : e });
  const [go, busy, msg] = useSave(save || (async () => ""), () => setQ(blank));
  const rate = Number(q.rate), ready = rate >= 4 && rate <= 20 && q.cost !== "";
  const today = todayStr();
  return (
    <section className="hl-card">
      <h2>Check a real quote</h2>
      <p className="s">Enter what a bank offers you. It assumes you keep paying the same EMI.</p>
      {save && <>
        <div className="grid">
          <Field id="hl-qb" label="Bank" maxLength={40} value={q.bank} onChange={set("bank")} />
          <Field id="hl-qr" label="Interest rate (%)" inputMode="decimal" value={q.rate} onChange={(e) => setQ({ ...q, rate: e.target.value.replace(/[^\d.]/g, "") })} />
          <Money id="hl-qc" label="All costs of moving" value={q.cost} onChange={set("cost")} hint="Fees, legal, valuation, stamp duty, insurance" />
          <Field id="hl-qt" label="Quote valid until (optional)" type="date" value={q.till} onChange={set("till")} />
        </div>
        {ready && <QuoteResult calc={calc} q={{ rate, cost: Number(q.cost) }} matchFee={matchFee} />}
        <div className="chips"><button className="go" disabled={busy || !ready || !q.bank.trim()} onClick={() => go("quote", today, { bank: q.bank.trim(), rate, cost: Number(q.cost), till: q.till || null })}>{busy ? "Saving…" : "Save this quote"}</button></div>
        {msg}
      </>}
      {quotes.length > 0 ? <ul className="log">{[...quotes].reverse().map((e) => (
        <li key={e.id}><div><strong>{e.data.bank}, {e.data.rate.toFixed(2)}%</strong> <span className="s">saved {nice(e.on_date)}{e.data.till ? (e.data.till < today ? ` · expired ${nice(e.data.till)}` : ` · valid until ${nice(e.data.till)}`) : ""}</span>
          <QuoteResult calc={calc} q={e.data} matchFee={matchFee} /></div>
          {remove && <div className="r"><button className="x" onClick={() => remove(e.id, "this quote")}>Remove</button></div>}</li>
      ))}</ul> : !save && <p className="s">No quotes saved yet.</p>}
      <p className="s">"Worth switching" means at least ₹3 lakh better than staying. Show any good quote to your own bank before you move.</p>
    </section>
  );
}

// ---------- Reminders ----------
const compact = (s) => s.replace(/-/g, "");
const nextDay = (s) => { const [y, m, d] = s.split("-").map(Number); return ymd(y, m, d + 1); };
function ics(items) {
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const body = items.map((e, i) => ["BEGIN:VEVENT", `UID:hl-${e.key}@djvicofficial.com`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`, `RRULE:${e.rule}`, `SUMMARY:${e.title}`, "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${e.title}`, "TRIGGER:PT9H", "END:VALARM", "END:VEVENT"].join("\r\n"));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Home loan//EN", ...body, "END:VCALENDAR", ""].join("\r\n");
}
const gcal = (e) => `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${compact(e.date)}/${compact(nextDay(e.date))}&recur=${encodeURIComponent("RRULE:" + e.rule)}`;
export function Reminders({ emiDay, nextEmi, nextReset, canAdd }) {
  const t = todayStr(), [y, m] = t.split("-").map(Number);
  let checkup = null;
  for (let i = 0; !checkup; i++) { const d = ymd(y, m + i, 1); if (d > t && [2, 5, 8, 11].includes(+d.slice(5, 7))) checkup = d; }
  const [ey, em] = nextEmi.split("-").map(Number);
  let warn = ymd(ey, em, emiDay - 1); if (warn < t) warn = ymd(ey, em + 1, emiDay - 1);
  const items = [
    { key: "emi", date: warn, show: nextEmi, title: "Home loan EMI goes out tomorrow: check your balance", label: "Next EMI goes out", rule: "FREQ=MONTHLY" },
    { key: "rate", date: nextReset, show: nextReset, title: "Home loan rate check: did my rate change?", label: "Bank can change your rate", rule: "FREQ=MONTHLY;INTERVAL=3" },
    { key: "score", date: checkup, show: checkup, title: "Check both credit scores and any extra payment for the loan", label: "Check both credit scores", rule: "FREQ=MONTHLY;INTERVAL=3" },
  ].sort((a, b) => (a.show < b.show ? -1 : 1));
  const days = (d) => Math.round((new Date(d) - new Date(t)) / 864e5);
  const download = () => {
    const u = URL.createObjectURL(new Blob([ics(items)], { type: "text/calendar" }));
    const a = document.createElement("a"); a.href = u; a.download = "home-loan-reminders.ics"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  return (
    <section className="hl-card">
      <h2>Coming up</h2>
      <ul>{items.map((e) => <li key={e.key}><div><span>{e.label}</span><span className="s d">{nice(e.show)}, {days(e.show) === 0 ? "today" : days(e.show) === 1 ? "tomorrow" : `in ${days(e.show)} days`}</span></div>
        {canAdd && <a href={gcal(e)} target="_blank" rel="noopener noreferrer">Add to Google Calendar</a>}</li>)}</ul>
      {canAdd && <><div className="chips"><button onClick={download}>Download all three for another calendar</button></div>
        <p className="s">They repeat by themselves and show no amounts. The EMI one reminds you the day before.</p></>}
    </section>
  );
}

// ---------- Update the bank's figures ----------
export function Update({ snap, snaps, payments, emiDay, save }) {
  const today = todayStr();
  const blank = { date: today, main: "", linked: "", rate: String(snap.rate), emi: String(snap.emi), linkedEmi: String(snap.linkedEmi), source: "" };
  const [f, setF] = useState(blank);
  const set = (k) => (v) => setF({ ...f, [k]: v?.target ? v.target.value : v });
  const [go, busy, msg] = useSave(save, () => setF({ ...blank, rate: f.rate, emi: f.emi, linkedEmi: f.linkedEmi }));
  const main = Number(f.main), linked = Number(f.linked || 0), rate = Number(f.rate), emi = Number(f.emi);
  const prev = snaps.filter((s) => s.asOf <= f.date).pop();
  const expect = prev && f.date <= today ? rollForward(prev, payments, f.date, emiDay) : null;
  let bad = "";
  if (!f.date || f.date > today) bad = "Choose the date on the statement. It can't be in the future.";
  else if (!prev) bad = `That is older than your first saved figure (${nice(snaps[0].asOf)}).`;
  else if (f.main !== "") {
    if (main < 1000) bad = "Check the balance on the main loan.";
    else if (!(rate >= 4 && rate <= 20)) bad = "Check the interest rate.";
    else if (emi <= (main * rate) / 1200) bad = "That EMI wouldn't cover the interest. Check the numbers.";
  }
  const gap = expect && main ? main - expect.balance : 0;
  return (
    <section className="hl-card">
      <h2>Update from a bank statement</h2>
      <p className="s">Copy the numbers from a statement or the bank's app. The whole page recalculates.</p>
      <div className="grid">
        <Field id="hl-ud" label="Date on the statement" type="date" max={today} value={f.date} onChange={set("date")} />
        <Money id="hl-um" label="Main loan still owed" value={f.main} onChange={set("main")} hint={expect ? <>This page expects about <span className="m">{inr(expect.balance)}</span></> : null} />
        <Money id="hl-ul" label="Small linked loan still owed" value={f.linked} onChange={set("linked")} hint={expect ? <>Expected about <span className="m">{inr(expect.linked)}</span></> : null} />
        <Field id="hl-ur" label="Interest rate (%)" inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value.replace(/[^\d.]/g, "") })} />
        <Money id="hl-ue" label="Main loan EMI" value={f.emi} onChange={set("emi")} />
        <Money id="hl-ule" label="Linked loan EMI" value={f.linkedEmi} onChange={set("linkedEmi")} />
        <Field id="hl-us" label="Where the numbers came from" maxLength={80} placeholder="e.g. January statement" value={f.source} onChange={set("source")} />
      </div>
      {bad && <p className="warn">{bad}</p>}
      {!bad && main > 0 && Math.abs(gap) > 2000 && <p className="warn">This is <span className="m">{inr(Math.abs(gap))}</span> {gap > 0 ? "more" : "less"} than expected. {gap > 0 ? "Check for a missed EMI, a charge or an extra payment that hasn't been credited." : "Check whether an extra payment is missing from your log."} You can still save it.</p>}
      <div className="chips"><button className="go" disabled={busy || !!bad || !main || f.linked === "" || f.linkedEmi === "" || !f.source.trim()} onClick={() => go("update", f.date, { main, linked, rate, emi, linkedEmi: Number(f.linkedEmi), source: f.source.trim() })}>{busy ? "Saving…" : "Save these figures"}</button></div>
      {msg}
      <p className="s">If the linked loan is finished, enter 0.</p>
    </section>
  );
}

// ---------- Safety money ----------
export function SafetyForm({ settings, savedOn, save }) {
  const [f, setF] = useState({ savings: String(settings?.savings ?? ""), monthlyCosts: String(settings?.monthlyCosts ?? ""), months: settings?.months || 6 });
  const [go, busy, msg] = useSave(save || (async () => ""));
  const costs = Number(f.monthlyCosts || 0), need = costs * f.months, have = Number(f.savings || 0);
  const pct = need ? Math.min(100, (have / need) * 100) : 0;
  return (
    <section className="hl-card">
      <h2>Safety money</h2>
      <p className="s">Money to live on if gigs slow down. Keep this aside before paying extra into the loan.</p>
      {save && <div className="grid">
        <Money id="hl-ss" label="Savings you can reach quickly" value={f.savings} onChange={(v) => setF({ ...f, savings: v })} />
        <Money id="hl-sc" label="What you spend in a month" value={f.monthlyCosts} onChange={(v) => setF({ ...f, monthlyCosts: v })} hint="Include the EMI" />
        <div className="f"><span className="lab">Months to keep aside</span><div className="chips">{[3, 6, 9, 12].map((n) => <button key={n} aria-pressed={f.months === n} onClick={() => setF({ ...f, months: n })}>{n}</button>)}</div></div>
      </div>}
      {need > 0 ? <>
        <div className="bar" role="img" aria-label={`${Math.round(pct)}% of your safety money is in place`}><i style={{ width: `${pct}%`, background: pct >= 100 ? "#4fae6c" : "#e0b13c" }} /></div>
        <p>{have >= need ? <>Covered. You have <strong className="m">{inr(have - need)}</strong> above your safety line.</> : <>You're <strong className="m">{inr(need - have)}</strong> short of <span className="m">{inr(need)}</span>.</>} {savedOn && <span className="s">Last saved {nice(savedOn)}.</span>}</p>
      </> : !save && <p className="s">Not filled in yet.</p>}
      {save && <div className="chips"><button className="go" disabled={busy || !costs || f.savings === ""} onClick={() => go("settings", todayStr(), { ...settings, savings: have, monthlyCosts: costs, months: f.months })}>{busy ? "Saving…" : "Save"}</button></div>}
      {msg}
    </section>
  );
}

// ---------- Tax years ----------
export function Tax({ snaps, payments, emiDay, tax }) {
  const thisFy = fyOf(todayStr());
  const rows = useMemo(() => {
    const y = +thisFy.slice(0, 4);
    const worked = taxYears(snaps, payments, emiDay, tax?.done, `${y + 2}-03-31`);
    const past = (tax?.past || []).filter((p) => !worked.some((w) => w.fy === p.fy)).map((p) => ({ ...p, how: "Bank's schedule" }));
    return [...past, ...worked.map((w) => ({ ...w, how: w.fy === thisFy ? "Part bank figures, part estimate" : w.fy < thisFy ? "Worked out from your figures" : "Estimate" }))];
  }, [snaps, payments, emiDay, tax, thisFy]);
  const csv = () => {
    const t = [["Financial year", "Interest", "Principal", "Basis"], ...rows.map((r) => [r.fy, Math.round(r.interest), Math.round(r.principal), r.how])].map((r) => r.map((c) => `"${c}"`).join(",")).join("\r\n");
    const u = URL.createObjectURL(new Blob(["\ufeff" + t], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = u; a.download = "home-loan-by-year.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  return (
    <section className="hl-card">
      <h2>Year by year, for your CA</h2>
      <p className="s">April to March, both loans together. Extra payments count as principal.</p>
      <div className="tw"><table>
        <thead><tr><th scope="col">Year</th><th scope="col">Interest</th><th scope="col">Principal</th><th scope="col">Basis</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.fy} className={r.fy === thisFy ? "now" : ""}><th scope="row">{r.fy}</th><td className="m">{inr(r.interest)}</td><td className="m">{inr(r.principal)}</td><td className="s">{r.how}</td></tr>)}</tbody>
      </table></div>
      <div className="chips"><button onClick={csv}>Download for my CA</button></div>
      <p className="s">{tax?.note} File your return from the bank's own interest certificate. Ask your CA what you can claim under your tax regime.</p>
    </section>
  );
}

// ---------- View-only access ----------
export function Share({ supabase }) {
  const [st, setSt] = useState(undefined), [name, setName] = useState(""), [pass, setPass] = useState("");
  const load = () => supabase.rpc("home_loan_viewer_status").then(({ data, error }) => setSt(error ? "err" : data));
  React.useEffect(() => { load(); }, []); // eslint-disable-line
  const [go, busy, msg] = useSave(async () => {
    const { error } = await supabase.rpc("home_loan_set_viewer", { p_name: name, p_pass: pass });
    return error ? "Couldn't save that. Use a name of 2 to 40 letters and a password of 12 to 72 characters." : "";
  }, () => { setPass(""); setName(""); load(); });
  const drop = async () => {
    if (!confirm("Remove view-only access?")) return;
    const { error } = await supabase.rpc("home_loan_remove_viewer");
    if (error) alert("Couldn't remove access. Try again."); else load();
  };
  return (
    <section className="hl-card">
      <h2>Let someone view this page</h2>
      <p className="s">They sign in at /admin with "View home loan only". They can look but change nothing, and can't open any other part of your admin.</p>
      {st === "err" && <p className="warn">Couldn't check who has access. Open this page again.</p>}
      {st && st !== "err" && <ul><li><div><strong>{st.name}</strong><span className="s d">{st.last_seen ? `Last looked ${nice(st.last_seen.slice(0, 10))}` : "Hasn't signed in yet"}</span></div><button className="x" onClick={drop}>Remove access</button></li></ul>}
      <div className="grid">
        <Field id="hl-vn" label={st && st !== "err" ? "New name" : "Name"} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <Field id="hl-vp" label="Password" type="password" autoComplete="new-password" maxLength={72} value={pass} onChange={(e) => setPass(e.target.value)} hint="At least 12 characters. Three or four random words work well." />
      </div>
      <div className="chips"><button className="go" disabled={busy || name.trim().length < 2 || pass.length < 12} onClick={() => go()}>{busy ? "Saving…" : st && st !== "err" ? "Replace access" : "Give access"}</button></div>
      {msg}
      <p className="s">Tell them the password yourself. It can't be shown again. Five wrong tries lock it for 15 minutes.</p>
    </section>
  );
}

export function LoanViewerLogin({ supabase, onOpen, onBack }) {
  const [name, setName] = useState(""), [pass, setPass] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    const { data, error } = await supabase.rpc("home_loan_view", { p_name: name, p_pass: pass });
    setBusy(false);
    if (data) onOpen(data);
    else setErr(error ? "Couldn't connect. Try again." : "That name and password didn't work. After five wrong tries, wait 15 minutes.");
  };
  return (
    <form onSubmit={go}>
      <p style={{ margin: "0 0 14px" }}>View home loan only</p>
      <div className="field"><label htmlFor="lv-n">Name</label><input id="lv-n" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="field"><label htmlFor="lv-p">Password</label><input id="lv-p" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></div>
      {err && <p role="alert" style={{ color: "#f0947a", fontSize: 14 }}>{err}</p>}
      <button className="btn" disabled={busy || !name || !pass}>{busy ? "Opening…" : "Open"}</button>
      <button type="button" className="linkb" onClick={onBack}>Back to admin sign-in</button>
    </form>
  );
}

// ---------- History ----------
const WHAT = {
  update: (d) => <>Bank figures: <span className="m">{inr(d.main + d.linked)}</span> owed at {d.rate}% ({d.source})</>,
  payment: (d) => <>Extra payment: <span className="m">{inr(d.amount)}</span></>,
  quote: (d) => <>Quote: {d.bank} at {d.rate}%</>,
  settings: () => "Safety money or goal changed",
};
export function History({ entries, remove }) {
  if (!entries.length) return null;
  return (
    <section className="hl-card">
      <h2>Everything you've entered</h2>
      <p className="s">Nothing is ever erased. Removed entries stay here but no longer count.</p>
      <ul className="log">{[...entries].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 60).map((e) => (
        <li key={e.id} className={e.removed_at ? "gone" : ""}><div><span>{WHAT[e.kind](e.data)}</span><span className="s d">For {nice(e.on_date)}, entered {nice(e.created_at.slice(0, 10))}{e.removed_at ? `, removed ${nice(e.removed_at.slice(0, 10))}` : ""}</span></div>
          {remove && !e.removed_at && e.kind === "update" && <div className="r"><button className="x" onClick={() => remove(e.id, "these bank figures")}>Remove</button></div>}</li>
      ))}</ul>
    </section>
  );
}
