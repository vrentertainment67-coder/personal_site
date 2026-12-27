// ── Content plan: view-only posting calendar for @djvicofficial, @thevicfix and YouTube ──
// Data: src/data/content_plan.json, kept up to date by Claude whenever something is
// scheduled, posted or moved. Nothing here schedules or edits anything.
import React, { useMemo, useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, CalendarDays, List, Sparkles, Check, Smartphone } from "lucide-react";
import PLAN from "../data/content_plan.json";

const PAGES = {
  djvic: { label: "DJ Vic", handle: "@djvicofficial", color: "#C9A84C" },
  vicfix: { label: "The Vic Fix", handle: "@thevicfix", color: "#5FA8D3" },
  youtube: { label: "YouTube", handle: "DJ Vic Official", color: "#E0533D" },
};
const TYPES = { reel: "Reel", carousel: "Carousel", story: "Story", post: "Post", short: "Short", episode: "Full episode", video: "Video" };
const STATUS = {
  posted: { label: "Out", hint: "Already went out" },
  scheduled: { label: "Scheduled", hint: "Booked in Instagram, Business Suite or YouTube" },
  waiting: { label: "Waiting", hint: "Needs your OK or a step from you" },
  planned: { label: "Planned", hint: "Made, not scheduled yet" },
  todo: { label: "To make", hint: "Not made yet" },
};
const KINDS = { todo: "To do", ready: "Ready, no date yet", idea: "Ideas", hold: "On hold" };
// Builds the message Vic pastes into his Claude chat (desktop or Remote Control on the phone).
function brief(x, isPost) {
  const p = PAGES[x.page];
  const lines = [`From the Content plan (${p.label}, ${p.handle}):`, `"${x.title}"`];
  if (isPost) lines.push(`Planned for ${dayLabel(x.date)}${x.time ? ", " + fmt12(x.time) : ""} as a ${TYPES[x.type]}${x.where ? " on " + x.where : ""}. Status: ${STATUS[x.status].label}.`);
  if (x.note) lines.push(`Note: ${x.note}`);
  lines.push(isPost ? "Please get this ready, show me before anything is scheduled, and update the Content plan when it's done."
                    : "Please finish this, check with me before posting or deleting anything, and update the Content plan when it's done.");
  return lines.join("\n");
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    const a = document.createElement("textarea"); a.value = t; a.style.position = "fixed"; a.style.opacity = "0";
    document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {} a.remove(); return ok;
  }
}
function AskClaude({ x, isPost }) {
  const [done, setDone] = useState(false);
  if (x.owner === "vic") return <span className="cp-yours"><Smartphone size={12} /> Yours to do</span>;
  return (
    <button className={done ? "cp-ask ok" : "cp-ask"} onClick={async (e) => { e.stopPropagation(); if (await copyText(brief(x, isPost))) { setDone(true); setTimeout(() => setDone(false), 4000); } }}>
      {done ? <><Check size={12} /> Copied. Paste it in your Claude chat</> : <><Sparkles size={12} /> Ask Claude to do this</>}
    </button>
  );
}

const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const p2 = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const fmt12 = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? ":" + p2(m) : ""} ${h < 12 ? "AM" : "PM"}`; };
const dayLabel = (s) => { const d = new Date(s + "T00:00:00"); return `${WD[(d.getDay() + 6) % 7]} ${d.getDate()} ${MON[d.getMonth()].slice(0, 3)}`; };

export default function ContentPlan() {
  const today = iso(new Date());
  const [pages, setPages] = useState({ djvic: true, vicfix: true, youtube: true });
  const [view, setView] = useState(() => (typeof window !== "undefined" && window.innerWidth < 760 ? "list" : "month"));
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [open, setOpen] = useState(null);
  useEffect(() => { const k = (e) => e.key === "Escape" && setOpen(null); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);

  const items = useMemo(() => PLAN.items.filter((i) => pages[i.page]), [pages]);
  const byDay = useMemo(() => { const m = {}; items.forEach((i) => { (m[i.date] ||= []).push(i); }); return m; }, [items]);

  const counts = useMemo(() => {
    const c = {}; PLAN.items.filter((i) => i.date >= today).forEach((i) => { c[i.status] = (c[i.status] || 0) + 1; }); return c;
  }, [today]);

  // month grid, Monday first
  const y = cursor.getFullYear(), mo = cursor.getMonth();
  const first = new Date(y, mo, 1), lead = (first.getDay() + 6) % 7;
  const days = new Date(y, mo + 1, 0).getDate();
  const cells = []; for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(iso(new Date(y, mo, d)));
  while (cells.length % 7) cells.push(null);

  const listDays = useMemo(() => Object.keys(byDay).filter((d) => d >= today).sort(), [byDay, today]);
  const Pill = ({ i, compact }) => (
    <button className={`cp-pill st-${i.status}${i.date < today && i.status === "scheduled" ? " past" : ""}`} style={{ "--pc": PAGES[i.page].color }}
      onClick={() => setOpen(i)} title={`${PAGES[i.page].label} · ${TYPES[i.type]} · ${i.title}`}>
      <span className="cp-ty">{i.time ? fmt12(i.time) + " · " : ""}{TYPES[i.type]}</span>
      <span className="cp-ti">{i.title}</span>
    </button>
  );

  return (
    <div className="cp">
      <style>{CSS}</style>
      <div className="cp-head">
        <div>
          <h2>Content plan</h2>
          <p className="cp-sub">What goes out on which page, and when. View only: Claude updates it whenever something is scheduled, posted or moved. Last updated {dayLabel(PLAN.updated)}.</p>
        </div>
        <div className="cp-sum">
          {["scheduled", "waiting", "planned", "todo"].map((s) => (
            <div key={s} className={`cp-stat st-${s}`} title={STATUS[s].hint}><strong>{counts[s] || 0}</strong><span>{STATUS[s].label}</span></div>
          ))}
        </div>
      </div>

      <div className="cp-bar">
        <div className="cp-chips">
          {Object.entries(PAGES).map(([k, p]) => (
            <button key={k} className={pages[k] ? "cp-chip on" : "cp-chip"} style={{ "--pc": p.color }} onClick={() => setPages({ ...pages, [k]: !pages[k] })}>
              <i />{p.label}<em>{p.handle}</em>
            </button>
          ))}
        </div>
        <div className="cp-views">
          <button className={view === "month" ? "on" : ""} onClick={() => setView("month")}><CalendarDays size={14} /> Month</button>
          <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}><List size={14} /> Coming up</button>
        </div>
      </div>

      <div className="cp-legend">
        {Object.entries(STATUS).map(([k, s]) => <span key={k} className={`cp-lg st-${k}`} title={s.hint}><b />{s.label}</span>)}
      </div>

      {view === "month" && (
        <div className="cp-month">
          <div className="cp-mnav">
            <button onClick={() => setCursor(new Date(y, mo - 1, 1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
            <h3>{MON[mo]} {y}</h3>
            <button onClick={() => setCursor(new Date(y, mo + 1, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
            <button className="cp-today" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</button>
          </div>
          <div className="cp-grid">
            {WD.map((w) => <div key={w} className="cp-wd">{w}</div>)}
            {cells.map((d, n) => (
              <div key={n} className={"cp-cell" + (!d ? " empty" : "") + (d === today ? " today" : "") + (d && d < today ? " gone" : "")}>
                {d && <div className="cp-dn">{Number(d.slice(8))}</div>}
                {d && (byDay[d] || []).map((i, k) => <Pill key={k} i={i} compact />)}
              </div>
            ))}
          </div>
        </div>
      )}

      {view === "list" && (
        <div className="cp-list">
          {listDays.length === 0 && <p className="cp-sub">Nothing coming up for the pages selected.</p>}
          {listDays.map((d) => (
            <div key={d} className={"cp-day" + (d === today ? " today" : "")}>
              <div className="cp-dl">{d === today ? "Today · " : ""}{dayLabel(d)}</div>
              <div className="cp-rows">
                {byDay[d].map((i, k) => (
                  <button key={k} className={`cp-row st-${i.status}`} style={{ "--pc": PAGES[i.page].color }} onClick={() => setOpen(i)}>
                    <span className="cp-meta">
                      <span className="cp-time">{i.time ? fmt12(i.time) : "time tbc"}</span>
                      <span className="cp-page">{PAGES[i.page].label}</span>
                      <span className="cp-type">{TYPES[i.type]}</span>
                    </span>
                    <span className="cp-title">{i.title}</span>
                    <span className={`cp-badge st-${i.status}`}>{STATUS[i.status].label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="cp-bucket">
        <h3>Bucket</h3>
        <p className="cp-sub">Things without a date yet: work still to do, ready pieces, ideas.</p>
        <div className="cp-bgrid">
          {Object.entries(KINDS).map(([k, label]) => {
            const rows = PLAN.bucket.filter((b) => b.kind === k && pages[b.page]);
            if (!rows.length) return null;
            return (
              <div key={k} className="cp-bcol">
                <h4>{label} <span>{rows.length}</span></h4>
                {rows.map((b, n) => (
                  <div key={n} className="cp-bitem" style={{ "--pc": PAGES[b.page].color }}>
                    <div className="cp-bt">{b.title}</div>
                    {b.note && <div className="cp-bn">{b.note}</div>}
                    <div className="cp-bfoot"><span className="cp-bp">{PAGES[b.page].label}</span><AskClaude x={b} /></div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {open && (
        <div className="cp-modal" onClick={() => setOpen(null)}>
          <div className="cp-card" style={{ "--pc": PAGES[open.page].color }} onClick={(e) => e.stopPropagation()}>
            <div className="cp-cpage">{PAGES[open.page].label} <em>{PAGES[open.page].handle}</em></div>
            <h3>{open.title}</h3>
            <dl>
              <dt>When</dt><dd>{dayLabel(open.date)}{open.time ? ", " + fmt12(open.time) : ", time to be decided"}</dd>
              <dt>Type</dt><dd>{TYPES[open.type]}</dd>
              {open.where && <><dt>Where</dt><dd>{open.where}</dd></>}
              <dt>Status</dt><dd><span className={`cp-badge st-${open.status}`}>{STATUS[open.status].label}</span> {STATUS[open.status].hint}</dd>
              {open.note && <><dt>Note</dt><dd>{open.note}</dd></>}
            </dl>
            <div className="cp-cfoot">
              {["todo", "planned", "waiting"].includes(open.status) && <AskClaude x={open} isPost />}
              <button className="cp-close" onClick={() => setOpen(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const CSS = `
.cp{color:#F2EDE4;font-size:14px}
.cp h2{margin:0;font-size:22px;letter-spacing:.5px}
.cp h3{margin:0;font-size:16px}
.cp-sub{color:#9a9a92;margin:4px 0 0;font-size:13px;line-height:1.45}
.cp-head{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start;margin-bottom:14px}
.cp-head>div:first-child{max-width:560px}
.cp-sum{display:flex;gap:8px;flex-wrap:wrap}
.cp-stat{background:#141414;border:1px solid #262626;border-radius:10px;padding:8px 12px;min-width:76px;text-align:center}
.cp-stat strong{display:block;font-size:20px}
.cp-stat span{font-size:11px;color:#9a9a92;text-transform:uppercase;letter-spacing:.8px}
.cp-stat.st-waiting strong{color:#E9A23B}.cp-stat.st-todo strong{color:#E06C5A}.cp-stat.st-scheduled strong{color:#7CC48B}
.cp-bar{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.cp-chips{display:flex;gap:8px;flex-wrap:wrap}
.cp-chip{display:flex;align-items:center;gap:7px;background:#111;border:1px solid #2a2a2a;color:#777;border-radius:999px;padding:7px 12px;cursor:pointer;font-size:13px}
.cp-chip i{width:10px;height:10px;border-radius:50%;background:var(--pc);opacity:.35}
.cp-chip em{font-style:normal;color:#666;font-size:11px}
.cp-chip.on{color:#F2EDE4;border-color:var(--pc)}.cp-chip.on i{opacity:1}
.cp-views{display:flex;background:#111;border:1px solid #2a2a2a;border-radius:10px;overflow:hidden}
.cp-views button{display:flex;align-items:center;gap:6px;background:none;border:0;color:#9a9a92;padding:7px 12px;cursor:pointer;font-size:13px}
.cp-views button.on{background:#C9A84C;color:#0A0A0A}
.cp-legend{display:flex;gap:14px;flex-wrap:wrap;margin:0 0 12px;font-size:12px;color:#9a9a92}
.cp-lg{display:flex;align-items:center;gap:6px}
.cp-lg b{width:22px;height:10px;border-radius:3px;display:inline-block;background:#3a3a3a}
.cp-lg.st-posted b{background:#2a2a2a}.cp-lg.st-scheduled b{background:#6a6a66}
.cp-lg.st-waiting b{background:transparent;border:1.5px solid #E9A23B}
.cp-lg.st-planned b{background:transparent;border:1.5px dashed #9a9a92}
.cp-lg.st-todo b{background:transparent;border:1.5px dashed #E06C5A}
.cp-mnav{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.cp-mnav h3{min-width:150px;text-align:center}
.cp-mnav button{background:#141414;border:1px solid #2a2a2a;color:#F2EDE4;border-radius:8px;padding:5px 8px;cursor:pointer;display:flex}
.cp-today{font-size:12px;padding:5px 10px!important}
.cp-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
.cp-wd{font-size:11px;color:#9a9a92;text-transform:uppercase;letter-spacing:1px;padding:2px 4px}
.cp-cell{background:#111;border:1px solid #1f1f1f;border-radius:8px;min-height:104px;padding:5px;display:flex;flex-direction:column;gap:3px;min-width:0}
.cp-cell.empty{background:transparent;border-color:transparent}
.cp-cell.gone{opacity:.55}
.cp-cell.today{border-color:#C9A84C;box-shadow:inset 0 0 0 1px #C9A84C}
.cp-dn{font-size:12px;color:#9a9a92;font-weight:600}
.cp-cell.today .cp-dn{color:#C9A84C}
.cp-pill{display:flex;flex-direction:column;align-items:flex-start;text-align:left;width:100%;background:#1c1c1c;border:0;border-left:3px solid var(--pc);border-radius:4px;padding:3px 5px;cursor:pointer;color:#F2EDE4;min-width:0}
.cp-pill .cp-ty{font-size:10px;color:var(--pc);font-weight:600;white-space:nowrap}
.cp-pill .cp-ti{font-size:11px;line-height:1.25;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;width:100%}
.cp-pill.st-posted,.cp-pill.past{background:#151515;opacity:.6}
.cp-pill.st-waiting{background:transparent;outline:1.5px solid #E9A23B;outline-offset:-1.5px}
.cp-pill.st-planned{background:transparent;outline:1.5px dashed #555;outline-offset:-1.5px}
.cp-pill.st-todo{background:transparent;outline:1.5px dashed #E06C5A;outline-offset:-1.5px}
.cp-list{display:flex;flex-direction:column;gap:12px}
.cp-dl{font-size:12px;color:#C9A84C;text-transform:uppercase;letter-spacing:1px;margin-bottom:5px;font-weight:600}
.cp-rows{display:flex;flex-direction:column;gap:4px}
.cp-meta{display:grid;grid-template-columns:72px 92px 84px;gap:10px;align-items:center}
.cp-row{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;text-align:left;background:#121212;border:1px solid #1f1f1f;border-left:3px solid var(--pc);border-radius:6px;padding:8px 10px;color:#F2EDE4;cursor:pointer;font-size:13px}
.cp-time{color:#9a9a92;font-size:12px}.cp-page{color:var(--pc);font-weight:600;font-size:12px}.cp-type{color:#bdb8ae;font-size:12px}
.cp-badge{font-size:10px;text-transform:uppercase;letter-spacing:.8px;padding:3px 7px;border-radius:999px;background:#2a2a2a;color:#cfcac0;white-space:nowrap}
.cp-badge.st-scheduled{background:#1f3324;color:#8fd39c}.cp-badge.st-waiting{background:#3a2c12;color:#f0b75a}
.cp-badge.st-todo{background:#3a1d18;color:#f08a78}.cp-badge.st-planned{background:#262626;color:#bdb8ae}.cp-badge.st-posted{background:#1a1a1a;color:#777}
.cp-bucket{margin-top:26px;border-top:1px solid #222;padding-top:16px}
.cp-bgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;margin-top:12px}
.cp-bcol h4{margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#C9A84C}
.cp-bcol h4 span{color:#777;margin-left:4px}
.cp-bitem{background:#121212;border:1px solid #1f1f1f;border-left:3px solid var(--pc);border-radius:6px;padding:9px 10px;margin-bottom:6px}
.cp-bt{font-size:13px}.cp-bn{font-size:12px;color:#9a9a92;margin-top:3px;line-height:1.4}.cp-bp{font-size:11px;color:var(--pc);margin-top:5px}
.cp-modal{position:fixed;inset:0;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;z-index:50;padding:16px}
.cp-card{background:#141414;border:1px solid #2a2a2a;border-top:4px solid var(--pc);border-radius:12px;max-width:440px;width:100%;padding:18px}
.cp-cpage{color:var(--pc);font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:1px}.cp-cpage em{font-style:normal;color:#777;text-transform:none;letter-spacing:0;margin-left:4px}
.cp-card h3{margin:6px 0 12px;font-size:18px}
.cp-card dl{display:grid;grid-template-columns:70px 1fr;gap:7px 10px;margin:0;font-size:13px}
.cp-card dt{color:#9a9a92}.cp-card dd{margin:0;line-height:1.45}
.cp-close{background:#C9A84C;color:#0A0A0A;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;font-weight:600}
.cp-bfoot{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:7px;flex-wrap:wrap}
.cp-bfoot .cp-bp{margin-top:0}
.cp-ask{display:inline-flex;align-items:center;gap:5px;background:transparent;border:1px solid #C9A84C;color:#C9A84C;border-radius:999px;padding:4px 10px;font-size:11px;cursor:pointer}
.cp-ask:hover{background:#C9A84C;color:#0A0A0A}
.cp-ask.ok{border-color:#7CC48B;color:#8fd39c;background:transparent}
.cp-yours{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:#9a9a92}
.cp-cfoot{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:16px;flex-wrap:wrap}
@media (max-width:760px){
 .cp-row{grid-template-columns:1fr auto;grid-template-areas:"title badge" "meta meta";gap:4px 10px}
 .cp-row .cp-title{grid-area:title}.cp-row .cp-badge{grid-area:badge}
 .cp-row .cp-meta{grid-area:meta;display:flex;gap:10px;font-size:11px}
 .cp-sum{width:100%;flex-wrap:nowrap}.cp-stat{flex:1;min-width:0;padding:6px 4px}.cp-stat span{font-size:9px;letter-spacing:.4px}
 .cp-cell{min-height:70px}.cp-pill .cp-ti{display:none}
}
`;
