import React, { useState, useEffect, useMemo, useRef } from "react";
import { simulate, emiFor, rollForward, paymentImpacts, todayStr, ymd } from "../lib/loanMath.js";
import { inr, lakh, dur, nice, monthOf, Gig, PayLog, Goal, RateShift, Quotes, Reminders, Update, SafetyForm, Tax, Share, History } from "./HomeLoanTools.jsx";

// ============================================================
// Admin → Home loan. This repo is PUBLIC: never put loan figures, bank names,
// links or notes in this file. Everything personal comes from the `home_loan`
// row and `home_loan_entries`, which row-level security opens only for their
// owner, or from home_loan_view() for the view-only sign-in
// (supabase/home_loan.sql, supabase/home_loan_tools.sql).
// ============================================================
const ICONS = [
  <><path d="M5 8h30v20H18l-8 7v-7H5z" /><path d="M13 15h14M13 21h9" /></>,
  <><path d="M5 16 20 6l15 10H5zM5 34h30" /><path d="M10 20v10M20 20v10M30 20v10" /></>,
  <><path d="M20 4l14 5v10c0 9-6 14-14 17C12 33 6 28 6 19V9z" /><path d="M14 20l4 4 8-9" /></>,
];

const TABS = [["home", "Overview"], ["faster", "Pay it off faster"], ["rates", "Rates and banks"], ["records", "Records"]];
const COLS = "id,kind,on_date,data,created_at,removed_at";
const byDate = (a, b) => (a.on_date === b.on_date ? (a.created_at < b.created_at ? -1 : 1) : a.on_date < b.on_date ? -1 : 1);

// Everything on the page follows from the bank's first figures plus the entries.
function build(d, entries) {
  const live = entries.filter((e) => !e.removed_at).sort(byDate);
  const of = (k) => live.filter((e) => e.kind === k);
  const emiDay = d.emiDay || 10;
  const first = { asOf: d.asOf, main: d.calc.balance, linked: d.linked.balance, rate: d.calc.rate, emi: d.calc.emi, linkedEmi: d.linked.emi };
  // Two figures for the same date: the one entered last wins.
  const ups = of("update").filter((e) => e.on_date >= d.asOf).map((e) => ({ asOf: e.on_date, ...e.data }));
  const snaps = [first, ...ups].filter((s, i, all) => all[i + 1]?.asOf !== s.asOf);
  const payments = of("payment").map((e) => ({ id: e.id, date: e.on_date, amount: e.data.amount, note: e.data.note }));
  const snap = snaps[snaps.length - 1], today = todayStr();
  const now = rollForward(snap, payments, today, emiDay);
  const settingsRow = of("settings").sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).pop();
  return { d, emiDay, snaps, snap, payments, now, settings: settingsRow?.data, settingsOn: settingsRow?.data.savings != null ? settingsRow.on_date : null, quotes: of("quote"),
    impacts: paymentImpacts(snaps, payments, emiDay), pristine: snaps.length === 1 && !ups.length && !now.emis && !now.extra };
}

export default function HomeLoan({ supabase, preset }) {
  const [d, setD] = useState(preset?.data || null);
  const [entries, setEntries] = useState(preset?.entries || []);
  const [err, setErr] = useState("");
  const [soft, setSoft] = useState("");
  const [hide, setHide] = useState(false);
  const [tab, setTab] = useState("home");
  const [draft, setDraft] = useState({ amount: "", date: "" });

  useEffect(() => {
    if (preset) return;
    let live = true;
    Promise.all([
      supabase.from("home_loan").select("data").limit(1).maybeSingle(),
      supabase.from("home_loan_entries").select(COLS).order("on_date"),
    ]).then(([a, b]) => {
      if (!live) return;
      if (a.error) return setErr("Couldn't load your loan figures. Check your connection and open this page again.");
      if (!a.data) return setErr("No loan figures are saved for this login.");
      if (b.error) setSoft("Couldn't load the payments and updates you've saved, so the figures below may be out of date. Open this page again.");
      else setEntries(b.data);
      setD(a.data.data);
    });
    return () => { live = false; };
  }, [supabase, preset]);

  const s = useMemo(() => (d ? build(d, entries) : null), [d, entries]);
  if (err || !s) return <div className="hl"><HLStyles /><h1 className="hl-h1">Home loan</h1><p className="s">{err || "Loading…"}</p></div>;

  const edit = !preset && !soft;
  const save = edit ? async (kind, on_date, data) => {
    const r = await supabase.from("home_loan_entries").insert({ kind, on_date, data }).select(COLS).single();
    if (r.error) return "Couldn't save. Check your connection and try again.";
    setEntries((e) => [...e, r.data]);
    return "";
  } : null;
  const remove = edit ? async (id, what) => {
    if (!confirm(`Remove ${what}? It stays in your history but stops counting.`)) return;
    const removed_at = new Date().toISOString();
    const { error } = await supabase.from("home_loan_entries").update({ removed_at }).eq("id", id);
    if (error) alert("Couldn't remove it. Check your connection and try again.");
    else setEntries((e) => e.map((x) => (x.id === id ? { ...x, removed_at } : x)));
  } : null;
  const calc = s.now;
  const paidOff = calc.balance < 1;

  return (
    <div className={hide ? "hl hide" : "hl"}>
      <HLStyles />
      <div className="hl-row">
        <div><h1 className="hl-h1">Home loan</h1><p className="s">{s.pristine ? d.source : `Estimated from the bank's figures of ${nice(s.snap.asOf)}`}</p></div>
        <button aria-pressed={hide} onClick={() => setHide(!hide)}>{hide ? "Show amounts" : "Hide amounts"}</button>
      </div>
      <nav className="tabs" aria-label="Home loan sections">{TABS.map(([k, t]) => <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>{t}</button>)}</nav>
      {soft && <p className="warn" role="alert">{soft}</p>}
      {tab === "home" && <HomeTab s={s} edit={edit} onUpdate={() => setTab("records")} viewer={!!preset} />}
      {paidOff && (tab === "faster" || tab === "rates") && <p className="hl-card">The main loan is paid off.</p>}
      {tab === "faster" && !paidOff && <>
        <Gig calc={calc} settings={s.settings} onLog={edit ? (amount) => { setDraft({ amount: String(amount), date: todayStr() }); document.getElementById("hl-log")?.scrollIntoView({ behavior: "smooth" }); } : null} />
        <PayLog impacts={s.impacts} note={d.payNote} settings={s.settings} save={save} remove={remove} draft={draft} setDraft={setDraft} />
        <Extra calc={calc} hide={hide} />
        <Goal calc={calc} settings={s.settings} save={save} />
      </>}
      {tab === "rates" && !paidOff && <>
        <RateShift calc={calc} />
        <Quotes calc={calc} quotes={s.quotes} matchFee={d.matchFee || 0} save={save} remove={remove} />
        <Banks b={d.banks} mine={calc.rate} was={d.calc.rate} />
      </>}
      {tab === "records" && <>
        {edit && <Update snap={s.snap} snaps={s.snaps} payments={s.payments} emiDay={s.emiDay} save={save} />}
        <SafetyForm settings={s.settings} savedOn={s.settingsOn} save={save} />
        <Tax snaps={s.snaps} payments={s.payments} emiDay={s.emiDay} tax={d.tax} />
        {edit && <Share supabase={supabase} />}
        <History entries={entries} remove={remove} />
      </>}
    </div>
  );
}

function HomeTab({ s, edit, onUpdate, viewer }) {
  const { d, now, snap, emiDay, settings } = s;
  const today = todayStr(), [y, m, day] = today.split("-").map(Number);
  const owed = now.balance + now.linked, total = d.owed + d.paidBack, paid = Math.max(0, total - owed);
  const run = simulate(now);
  const nextEmi = ymd(y, day >= emiDay ? m + 1 : m, emiDay);
  const r = now.rate / 1200, interest = (now.balance + now.linked) * r;
  const bill = s.pristine ? d.emi : { interest, total: Math.min(now.emi, now.balance * (1 + r)) + Math.min(now.linkedEmi, now.linked * (1 + r)) };
  const principal = bill.principal ?? bill.total - bill.interest;
  const tenth = Math.round((bill.interest / bill.total) * 10);
  const age = Math.round((new Date(today) - new Date(snap.asOf)) / 864e5);
  let reset = d.nextReset;
  while (reset < today) { const [a, b, c] = reset.split("-").map(Number); reset = ymd(a, b + 3, c); }
  // The latest rate change: the bank's first one, or whatever the updates show since.
  let change = d.change;
  for (let i = 1; i < s.snaps.length; i++) {
    const a = s.snaps[i - 1], b = s.snaps[i];
    if (a.rate === b.rate) continue;
    const c = { balance: b.main, emi: b.emi, startYear: 2000, startMonth: 1 };
    const was = simulate({ ...c, rate: a.rate }), is = simulate({ ...c, rate: b.rate });
    change = { seen: nice(b.asOf), from: a.rate, to: b.rate, months: is.m - was.m, interest: is.interest - was.interest, undo: emiFor(b.main, b.rate, was.exact) - b.emi };
  }
  const up = change.months >= 0;
  const goal = settings?.goalYear && settings.goalYear > now.startYear ? Math.max(0, emiFor(now.balance, now.rate, (settings.goalYear - now.startYear) * 12 + 12 - now.startMonth) - now.emi) : null;
  const saved = s.impacts.reduce((a, p) => a + p.saved, 0);
  return <>
      {age > 100 && <p className="warn">These figures are {Math.floor(age / 30)} months old. {edit ? <button className="x" onClick={onUpdate}>Update from a statement</button> : "They need a newer statement."}</p>}
      <section className="hl-card own">
        <div>
          <p className="s">You still owe</p>
          <p className="hero m">{lakh(owed, 2)}</p>
          <div className="facts">
            <div><span className="s">Loan finishes</span><strong className="big">{s.pristine ? d.finishes : monthOf(now, run.m)}</strong></div>
            <div><span className="s">Time left</span><strong className="big">{s.pristine ? d.timeLeft : dur(run.m)}</strong></div>
            <div><span className="s">Paid back so far</span><strong className="big gold m">{lakh(paid, 2)}</strong></div>
            {saved > 0 && <div><span className="s">Saved by extra payments</span><strong className="big green m">{lakh(saved)}</strong></div>}
          </div>
          {goal != null && <p style={{ marginTop: 14 }}>Your goal is {settings.goalYear}. {goal < 1 ? "You're on track." : <>It takes about <strong className="gold m">{inr(goal)}</strong> extra a month from now.</>}</p>}
        </div>
        <House pct={Math.min(100, Math.round((paid / total) * 100))} />
      </section>

      <div className="two">
        <section className="hl-card">
          <h2>Where your next EMI goes</h2>
          <p className="s"><span className="m">{inr(bill.total)}</span> leaves your {d.emi.from} account on {nice(nextEmi)}. Out of every ₹10, about ₹{tenth} is interest.</p>
          <div className="coins" role="img" aria-label={`Ten rupee coins: ${tenth} go to interest, ${10 - tenth} reduce the loan`}>
            {Array.from({ length: 10 }, (_, i) => <i key={i} className={i >= tenth ? "g" : ""}>₹</i>)}
          </div>
          <div className="leg">
            <div><span className="key g">Interest to the bank</span><strong className="big m">{inr(bill.interest)}</strong></div>
            <div><span className="key">Reduces your loan</span><strong className="big gold m">{inr(principal)}</strong></div>
          </div>
        </section>
        <section className="hl-card">
          <h2>What changed</h2>
          <p className="s">Your interest rate went {up ? "up" : "down"} {change.seen ? `by the ${change.seen} figures` : `on ${change.date}`}</p>
          <div className="shift">
            <strong className="big">{change.from}%</strong>
            <svg viewBox="0 0 44 24" role="img" aria-label={up ? "went up to" : "went down to"}><path d="M2 12h38M30 3l10 9-10 9" fill="none" stroke={up ? "#e0785a" : "#4fae6c"} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <strong className={up ? "big up" : "big green"}>{change.to}%</strong>
          </div>
          <div className="mon" role="img" aria-label={`${Math.abs(change.months)} months`}>{Array.from({ length: Math.min(60, Math.abs(change.months)) }, (_, i) => <i key={i} className={up ? "" : "dn"} />)}</div>
          <p><strong>{Math.abs(change.months)} {up ? "extra" : "fewer"} months</strong> and about <strong className="m">{lakh(Math.abs(change.interest))}</strong> {up ? "more" : "less"} interest.</p>
          {up ? <p className="undo">Raise the EMI by this to undo it<strong className="big gold m">{inr(change.undo)} a month</strong></p> : <p className="undo">Keep paying the same EMI to get the full benefit.</p>}
          <p className="s">The rate can change again on {nice(reset)}.</p>
        </section>
      </div>

      <Reminders emiDay={emiDay} nextEmi={nextEmi} nextReset={reset} canAdd={!viewer} />

      <section className="hl-card">
        <h2>What to do next</h2>
        <div className="steps">
          {d.steps.map((st, i) => (
            <div key={st.title}>
              <svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="#C9A84C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">{ICONS[i % ICONS.length]}</svg>
              <strong>{i + 1}. {st.title}</strong><span className="s">{st.text}</span>
              {st.url && !viewer && <a href={st.url} target="_blank" rel="noopener noreferrer">{st.link}</a>}
            </div>
          ))}
        </div>
      </section>

      <section className="hl-card">
        <h2>Still to confirm</h2>
        <ul>{d.confirm.map(([what, state]) => <li key={what}><span>{what}</span><em>{state}</em></li>)}</ul>
      </section>
      <p className="s foot">{d.footnote} {(d.links || []).map(([t, u]) => <a key={u} href={u} target="_blank" rel="noopener noreferrer">{t}</a>)}</p>
  </>;
}

function House({ pct }) {
  return (
    <div className="house">
      <svg viewBox="0 0 300 268" role="img" aria-label={`A house of 100 bricks. ${pct} are gold, for the part of the loan paid back.`}>
        <path d="M22 106 150 18 278 106" fill="none" stroke="#C9A84C" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M216 60V26h22v49" fill="none" stroke="#C9A84C" strokeWidth="5" strokeLinejoin="round" />
        {Array.from({ length: 100 }, (_, i) => (
          <rect key={i} x={40 + (i % 10) * 22} y={247 - Math.floor(i / 10) * 15} width="20" height="13" rx="2" fill={i < pct ? "#C9A84C" : "#2f2f2b"} />
        ))}
      </svg>
      <p className="s">Each brick is 1% of your loan. <strong className="gold">{pct} are paid back.</strong></p>
    </div>
  );
}

const CHIPS = [5000, 10000, 15000, 25000];
function Extra({ calc, hide }) {
  const [monthly, setMonthly] = useState(5000);
  const [yearly, setYearly] = useState(0);
  const base = useMemo(() => simulate(calc), [calc]);
  const cur = useMemo(() => simulate(calc, { monthly, yearly }), [calc, monthly, yearly]);
  const mon = (m) => monthOf(calc, m);
  // Months into each calendar year; month 1 is the first payment.
  const firstYear = new Date(calc.startYear, calc.startMonth, 1).getFullYear();
  const lastYear = new Date(calc.startYear, calc.startMonth - 1 + base.m, 1).getFullYear();
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => {
    const before = (firstYear + i - calc.startYear) * 12 - calc.startMonth; // payments made before that January
    const part = (m) => Math.max(0, Math.min(1, (m - before) / 12)) * 100;
    return { y: firstYear + i, paid: part(cur.m), end: part(base.m) };
  });
  return (
    <section className="hl-card">
      <h2>What if I pay a little extra?</h2>
      <p className="s">Move the sliders. This is only a calculator and pays nothing.</p>
      <div className="two sl">
        <div>
          <label htmlFor="hl-ex"><span>Extra every month</span><output className="m">{inr(monthly)}</output></label>
          <input id="hl-ex" type="range" min="0" max="50000" step="1000" value={monthly} onChange={(e) => setMonthly(+e.target.value)} />
        </div>
        <div>
          <label htmlFor="hl-lu"><span>Extra once a year, in December</span><output className="m">{inr(yearly)}</output></label>
          <input id="hl-lu" type="range" min="0" max="500000" step="10000" value={yearly} onChange={(e) => setYearly(+e.target.value)} />
        </div>
      </div>
      <div className="chips">
        {CHIPS.map((v) => <button key={v} aria-pressed={monthly === v && yearly === 0} onClick={() => { setMonthly(v); setYearly(0); }}>{inr(v)} a month</button>)}
      </div>
      <div className="res" aria-live="polite" aria-atomic="true">
        <div><span className="s">Loan finishes</span><strong>{mon(cur.m)}</strong></div>
        <div><span className="s">Sooner by</span><strong>{dur(base.m - cur.m)}</strong></div>
        <div><span className="s">Interest you save</span><strong className="gold m">{lakh(Math.max(0, base.interest - cur.interest))}</strong></div>
      </div>
      <div className="yrs" role="img" aria-label={`You pay until ${mon(cur.m)} instead of ${mon(base.m)}`}>
        {years.map(({ y, paid, end }) => (
          <div key={y}><i style={{ background: `linear-gradient(90deg,#C9A84C ${paid}%,#4fae6c ${paid}% ${end}%,#22221f ${end}%)` }} />{y}</div>
        ))}
      </div>
      <div className="leg st"><span className="key">Years you are still paying</span><span className="key gr">Loan-free years you gain</span></div>
      <Balance base={base} cur={cur} mon={mon} calc={calc} hide={hide} />
      <div className="leg st"><span className="key g">If nothing changes</span><span className="key">With your extra</span></div>
    </section>
  );
}

function Balance({ base, cur, mon, calc, hide }) {
  const ref = useRef(null);
  const [W, setW] = useState(820);
  const [hov, setHov] = useState(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const H = 260, L = 8, T = 18, span = base.m + 1;
  const top = Math.ceil(base.points[0] / 5e6) * 5e6;
  const X = (m) => L + (m / span) * (W - L * 2);
  const Y = (v) => T + (1 - v / top) * (H - T - 26);
  const line = (p) => p.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join("");
  const area = (p) => `${line(p)}L${X(p.length - 1)} ${Y(0)}L${X(0)} ${Y(0)}Z`;
  const step = W < 520 ? 5 : 2;
  const ticks = [];
  for (let y = Math.ceil((calc.startYear + 2) / step) * step; (y - calc.startYear) * 12 - calc.startMonth + 1 < span - 12; y += step) ticks.push(y);
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    setHov(Math.max(0, Math.min(base.m, Math.round(((e.clientX - r.left - L) / (W - L * 2)) * span))));
  };
  const right = hov != null && X(hov) > W / 2;
  const at = (p) => (hide ? "hidden" : lakh(p[hov] || 0));
  return (
    <svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} height={H} role="img" onPointerMove={move} onPointerLeave={() => setHov(null)}
      aria-label={`Loan left falls to zero in ${mon(base.m)} with no change, or ${mon(cur.m)} with your extra`}>
      {[0, top / 2, top].map((v) => (
        <g key={v}><line x1={L} x2={W - L} y1={Y(v)} y2={Y(v)} stroke="#2b2b28" />{v > 0 && <text className="m" x={W - L} y={Y(v) - 5} textAnchor="end">₹{v / 1e5} lakh</text>}</g>
      ))}
      {ticks.map((y) => <text key={y} x={X((y - calc.startYear) * 12 - calc.startMonth + 1)} y={H - 6} textAnchor="middle">{y}</text>)}
      <path d={area(base.points)} fill="#77776f" opacity=".16" /><path d={area(cur.points)} fill="#C9A84C" opacity=".22" />
      <path d={line(base.points)} fill="none" stroke="#77776f" strokeWidth="2" strokeDasharray="8 4" />
      <path d={line(cur.points)} fill="none" stroke="#C9A84C" strokeWidth="2.5" />
      {hov != null && (
        <g textAnchor={right ? "end" : "start"}>
          <line x1={X(hov)} x2={X(hov)} y1={T} y2={Y(0)} stroke="#a5a59c" />
          <rect x={right ? X(hov) - 196 : X(hov) + 4} y={T} width="192" height="58" rx="6" fill="#1b1b19" />
          <text className="hi" x={X(hov) + (right ? -12 : 12)} y={T + 17}>{mon(hov)}</text>
          <text x={X(hov) + (right ? -12 : 12)} y={T + 34}>No change: {at(base.points)}</text>
          <text x={X(hov) + (right ? -12 : 12)} y={T + 50}>With extra: {at(cur.points)}</text>
        </g>
      )}
    </svg>
  );
}

const VERDICT = { yes: ["Worth asking", "#7fcf93"], maybe: ["Barely worth it", "#e0b13c"], no: ["Not worth it", "#a5a59c"] };
function Banks({ b, mine, was }) {
  const pos = (r) => ((r - b.axis[0]) / (b.axis[1] - b.axis[0])) * 100;
  return (
    <section className="hl-card">
      <h2>Should I move to another bank?</h2>
      <p className="s">{b.intro}</p>
      {was !== mine && <p className="warn">The savings below were worked out when your rate was {was.toFixed(2)}%. Ask for fresh rates before relying on them.</p>}
      <div className="facts">
        <div><span className="s">Worth it below about</span><strong className="big green">{b.below}%</strong></div>
        <div><span className="s">Moving costs roughly</span><strong className="big m">{inr(b.cost)}</strong></div>
        <div><span className="s">{b.bestLabel}</span><strong className="big gold m">{lakh(b.best)}</strong></div>
      </div>
      <div className="bk">
        {b.rows.map((r) => {
          const [label, color] = VERDICT[r.verdict];
          return (
            <div className="bk-row" key={r.name + r.note}>
              <div className="bk-n"><strong>{r.name}</strong><span className="s">{r.note}</span></div>
              <div className="bk-t" aria-hidden="true">
                <i className="me" style={{ left: `${pos(mine)}%` }} />
                <i className="rg" style={{ left: `${pos(r.lo)}%`, width: `${pos(r.hi) - pos(r.lo)}%`, background: color }} />
              </div>
              <div className="bk-r"><strong>{r.lo === r.hi ? `${r.lo.toFixed(2)}%` : `${r.lo.toFixed(2)}–${r.hi.toFixed(2)}%`}</strong><span style={{ color }}>{label}</span><span className="s m">{r.saving}</span></div>
            </div>
          );
        })}
      </div>
      <p className="s"><span className="key">The gold line is your rate today, {mine.toFixed(2)}%. Further left is cheaper.</span></p>
      <p className="s" style={{ marginTop: 8 }}>{b.footnote}</p>
    </section>
  );
}

function HLStyles() {
  return <style>{`
  .hl{--g2:#a5a59c;--dim:#77776f;font-size:15px;line-height:1.55;}
  .hl p{margin:0}.hl h2{font-size:18px;font-weight:600;margin:0 0 4px}.hl .s{color:var(--g2);font-size:14px}.hl a{color:var(--gold);font-size:14px}
  .hl-h1{font:42px/1 'Bebas Neue',Impact,sans-serif;letter-spacing:1px;margin:0 0 4px}
  .hl-row{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
  .hl-card{background:#111110;border:1px solid var(--line);border-radius:14px;padding:22px;margin-top:16px;min-width:0}
  .hl .two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;margin-top:16px}.hl .two .hl-card{margin-top:0}.hl .two.sl{margin-top:0;gap:0 32px}
  .hl .big{font:44px/1 'Bebas Neue',Impact,sans-serif;letter-spacing:.5px;display:block;margin:6px 0 2px}
  .hl .gold{color:var(--gold)}.hl .green{color:#7fcf93}.hl .up{color:#f0947a}
  .hl.hide .m{filter:blur(9px);user-select:none}
  .hl button{font:500 13px Inter,sans-serif;color:var(--off);background:none;border:1px solid rgba(232,232,224,.25);border-radius:9px;padding:9px 14px;cursor:pointer;min-height:40px}
  .hl button:hover,.hl button[aria-pressed=true]{border-color:var(--gold);color:var(--gold)}.hl :focus-visible{outline:2px solid var(--gold);outline-offset:2px}
  .hl .own{display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:32px;align-items:center;padding:28px}
  .hl .hero{font:92px/1 'Bebas Neue',Impact,sans-serif;color:var(--gold);margin:4px 0 18px}
  .hl .s+.facts{margin-top:14px}.hl .facts{display:flex;gap:16px 34px;flex-wrap:wrap}.hl .house svg{width:100%;display:block}.hl .house p{text-align:center;margin-top:10px}
  .hl .coins{display:grid;grid-template-columns:repeat(5,minmax(0,60px));justify-content:center;gap:12px 14px;margin:26px 0 22px}
  .hl .coins i{aspect-ratio:1;border-radius:50%;display:grid;place-items:center;font:500 25px Inter,sans-serif;background:#4a4a45;color:#E8E8E0}.hl .coins i.g{background:var(--gold);color:#14110a}
  .hl .leg{display:flex;justify-content:space-between;gap:12px;font-size:14px}.hl .leg>div:last-child{text-align:right}.hl .leg .big{font-size:38px}.hl .leg.st{justify-content:flex-start;flex-wrap:wrap;margin-top:10px}
  .hl .key::before{content:'';display:inline-block;width:10px;height:10px;border-radius:2px;background:var(--gold);margin-right:7px}.hl .key.g::before{background:var(--dim)}.hl .key.gr::before{background:#4fae6c}
  .hl .shift{display:flex;align-items:center;gap:16px;margin:14px 0 4px}.hl .shift .big{font-size:56px;margin:0}.hl .shift svg{width:40px;flex:none}
  .hl .mon{display:grid;grid-template-columns:repeat(15,1fr);gap:4px;margin:18px 0 8px}.hl .mon i{aspect-ratio:1;border-radius:3px;background:#e0785a}
  .hl .undo{margin:16px 0 8px;border-top:1px solid var(--line);padding-top:14px}
  .hl label{display:flex;justify-content:space-between;gap:12px;margin-top:20px}.hl output{font-weight:600;color:var(--gold)}.hl input[type=range]{width:100%;accent-color:var(--gold);height:28px;margin:2px 0 0}
  .hl .chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
  .hl .res{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;border-top:1px solid var(--line);margin-top:22px;padding-top:18px}.hl .res strong{display:block;font:46px/1 'Bebas Neue',Impact,sans-serif;letter-spacing:.5px;margin-top:6px}
  .hl .yrs{display:grid;grid-template-columns:repeat(16,1fr);gap:4px;margin-top:22px}.hl .yrs div{text-align:center;font-size:11px;color:var(--g2)}.hl .yrs i{display:block;height:44px;border-radius:5px;margin-bottom:5px}
  .hl .chart{width:100%;display:block;margin-top:28px;touch-action:pan-y}.hl .chart text{fill:var(--g2);font:12px Inter,sans-serif}.hl .chart text.hi{fill:#E8E8E0}
  .hl .bk{margin:18px 0 14px}.hl .bk-row{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) 150px;gap:18px;align-items:center;padding:12px 0;border-top:1px solid var(--line)}
  .hl .bk-n strong,.hl .bk-n span,.hl .bk-r strong,.hl .bk-r span{display:block}.hl .bk-r{text-align:right;font-size:14px}.hl .bk-r strong{font-size:17px}
  .hl .bk-t{position:relative;height:40px}.hl .bk-t::before{content:'';position:absolute;left:0;right:0;top:19px;height:2px;background:#33332f}
  .hl .bk-t .me{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--gold)}.hl .bk-t .rg{position:absolute;top:13px;height:14px;min-width:14px;border-radius:7px;transform:translateX(-7px);padding-right:14px;box-sizing:content-box!important;min-width:0;box-shadow:0 0 0 2px #111110}
  .hl .steps{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:16px}.hl .steps>div{border-top:2px solid var(--gold);padding-top:14px}.hl .steps svg{width:40px;display:block;margin:0 0 10px}.hl .steps strong{font-size:17px;display:block}.hl .steps .s{display:block;margin-bottom:6px}
  .hl ul{list-style:none;margin:12px 0 0;padding:0}.hl li{display:flex;justify-content:space-between;gap:16px;padding:12px 0;border-top:1px solid var(--line)}.hl li em{font-style:normal;color:var(--g2);text-align:right}
  .hl .tabs{display:flex;gap:4px;margin-top:18px;border-bottom:1px solid var(--line);overflow-x:auto}.hl .tabs button{border:0;border-bottom:2px solid transparent;border-radius:0;padding:10px 14px;font-size:15px;white-space:nowrap;color:var(--g2)}.hl .tabs button[aria-current]{color:var(--gold);border-color:var(--gold)}.hl .tabs button:focus-visible{outline-offset:-2px}
  .hl .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px;margin-top:18px;align-items:start}.hl .f label,.hl .f .lab{display:block;margin:0 0 6px;font-size:14px}.hl .f .s{display:block;margin-top:5px;font-size:13px}.hl .f .chips{margin-top:0}
  .hl .f input{width:100%;min-width:0;height:44px;background:#1b1b19;border:1px solid rgba(232,232,224,.25);border-radius:9px;color:var(--off);font:16px Inter,sans-serif;padding:0 12px;color-scheme:dark}.hl .amt{position:relative}.hl .amt span{position:absolute;left:12px;top:10px;color:var(--g2)}.hl .amt input{padding-left:28px}
  .hl .go{background:var(--gold);color:#14110a;border-color:var(--gold);font-weight:600}.hl .go:hover{color:#14110a;filter:brightness(1.1)}.hl button:disabled{opacity:.45;cursor:default}.hl .x{padding:6px 12px;font-size:13px}
  .hl p.warn,.hl p.ok{margin-top:14px;padding-left:12px;border-left:3px solid #e0b13c}.hl p.ok{border-color:#4fae6c}.hl .hl-card>.chips+.s,.hl .hl-card>.s:last-child:not(:first-child){margin-top:12px}
  .hl .res+.s,.hl p.ok+.s{margin-top:14px}.hl li a{text-align:right}
  .hl .d{display:block}.hl .log{margin-top:18px}.hl .log li,.hl li{align-items:center}.hl .log .r{text-align:right;flex:none;display:flex;gap:12px;align-items:center}.hl .log .r em{font-size:13px;max-width:130px}.hl li.gone{opacity:.55}.hl li.gone span{text-decoration:line-through}
  .hl .qr{margin-top:12px}.hl .qr strong{display:block;font-size:17px}.hl .mon i.dn{background:#4fae6c}.hl .bar{height:14px;border-radius:7px;background:#2b2b28;margin:20px 0 10px;overflow:hidden}.hl .bar i{display:block;height:100%}
  .hl .tw{overflow-x:auto;margin-top:14px}.hl table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}.hl th,.hl td{text-align:right;padding:10px 12px;border-top:1px solid var(--line);font-weight:400;white-space:nowrap}.hl thead th{border:0;color:var(--g2);font-size:13px}.hl th:first-child{text-align:left;padding-left:0}.hl th:last-child,.hl td:last-child{text-align:left}.hl tr.now th{color:var(--gold);font-weight:600}
  .hl .foot{margin-top:20px}.hl .foot a{margin-left:10px;white-space:nowrap}
  @media(max-width:760px){
    .hl .two,.hl .own,.hl .steps{grid-template-columns:minmax(0,1fr)}.hl .own{gap:22px;padding:22px}.hl .hero{font-size:66px}.hl .house{max-width:240px;margin:auto}
    .hl-card{padding:20px 18px}.hl .shift .big{font-size:50px}.hl .yrs{grid-template-columns:repeat(8,1fr)}.hl .yrs i{height:34px}
    .hl .res{grid-template-columns:1fr;gap:12px}.hl .res div{display:flex;justify-content:space-between;align-items:baseline;gap:12px}.hl .res strong{font-size:36px;text-align:right}
    .hl .bk-row{grid-template-columns:minmax(0,1fr) auto;gap:4px 14px}.hl .bk-t{grid-column:1/3;grid-row:2;height:30px}.hl .bk-t::before{top:14px}.hl .bk-t .rg{top:8px}
    .hl .log li{flex-wrap:wrap}.hl .log .r{width:100%;justify-content:space-between;text-align:left}.hl .log .r em{max-width:none;text-align:left}.hl .tabs button{padding:10px}
    .hl .foot a{margin:8px 14px 0 0;display:inline-block}
  }
  `}</style>;
}
