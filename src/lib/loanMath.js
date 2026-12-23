// Pure loan arithmetic for the admin's Home loan tab. No figures live here:
// this repo is PUBLIC, everything personal is passed in.
const pad = (n) => String(n).padStart(2, "0");
export const ymd = (y, m, d) => { const t = new Date(y, m - 1, d); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
export const todayStr = () => { const t = new Date(); return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
const parts = (s) => s.split("-").map(Number);
export const fyOf = (s) => { const [y, m] = parts(s); const a = m >= 4 ? y : y - 1; return `${a}-${pad((a + 1) % 100)}`; };

// Month by month: interest on what is left, then the EMI and any extra come off.
// Month 0 is the month of the balance; the yearly extra lands each December.
// `exact` counts the last, partly used month as a fraction.
export function simulate({ balance, emi, rate, startMonth }, { monthly = 0, yearly = 0, lump = 0 } = {}) {
  const r = rate / 1200, pay = emi + monthly;
  let b = Math.max(0, balance - lump), interest = 0, m = 0, exact = 0;
  const points = [b];
  while (b > 0.5 && m < 600) {
    m++;
    const i = b * r;
    interest += i;
    exact = m - 1 + Math.min(1, (b + i) / pay);
    b = Math.max(0, b + i - pay);
    if ((startMonth - 1 + m) % 12 === 11) b = Math.max(0, b - yearly);
    points.push(b);
  }
  return { m, exact, interest, points, never: b > 0.5 };
}

export function emiFor(balance, rate, n) {
  const r = rate / 1200;
  return r ? (balance * r) / (1 - (1 + r) ** -n) : balance / n;
}

// Carry a bank figure forward to `to`: each EMI date passed takes one EMI, each
// logged extra payment comes off the main loan. Snapshot: { asOf, main, linked, rate, emi, linkedEmi }.
export function rollForward(snap, payments, to, emiDay, onEvent) {
  const [y0, m0, d0] = parts(snap.asOf);
  let { main, linked } = snap;
  // Month 0 = month of the last EMI already inside the snapshot.
  let last = d0 >= emiDay ? [y0, m0] : [m0 === 1 ? y0 - 1 : y0, m0 === 1 ? 12 : m0 - 1];
  let emis = 0, extra = 0;
  const r = snap.rate / 1200;
  const queue = payments.filter((p) => p.date > snap.asOf && p.date <= to).sort((a, b) => (a.date < b.date ? -1 : 1));
  const payUpTo = (date) => {
    while (queue.length && queue[0].date <= date) {
      const p = queue.shift(), a = Math.min(main, p.amount);
      main -= a; extra += a;
      onEvent?.({ date: p.date, interest: 0, principal: a, extra: true });
    }
  };
  for (let g = 0; g < 700; g++) {
    const ny = last[1] === 12 ? last[0] + 1 : last[0], nm = last[1] === 12 ? 1 : last[1] + 1;
    const date = ymd(ny, nm, emiDay);
    if (date > to) break;
    payUpTo(date);
    const im = main * r, il = linked * r;
    const pm = Math.min(main, snap.emi - im), pl = Math.min(linked, snap.linkedEmi - il);
    main -= pm; linked -= pl; emis++; last = [ny, nm];
    onEvent?.({ date, interest: im + il, principal: pm + pl });
    if (main < 0.5 && linked < 0.5) break;
  }
  payUpTo(to);
  return { balance: main, linked, rate: snap.rate, emi: snap.emi, linkedEmi: snap.linkedEmi, startYear: last[0], startMonth: last[1], emis, extra, asOf: snap.asOf };
}

const lastBefore = (snaps, date) => snaps.filter((s) => s.asOf < date).pop() || snaps[0];

// What each extra payment did, measured on the day it was paid.
export function paymentImpacts(snaps, payments, emiDay) {
  const sorted = [...payments].sort((a, b) => (a.date < b.date ? -1 : 1));
  const latest = snaps[snaps.length - 1].asOf;
  return sorted.map((p, i) => {
    const st = rollForward(lastBefore(snaps, p.date), sorted.slice(0, i), p.date, emiDay);
    const a = simulate(st), b = simulate(st, { lump: p.amount });
    return { ...p, saved: a.interest - b.interest, months: a.exact - b.exact, included: p.date <= latest };
  });
}

// Interest and principal by financial year. `done` is what the bank had already
// recorded in the first snapshot's year; later months are worked out.
export function taxYears(snaps, payments, emiDay, done, until) {
  const out = {};
  const add = (e) => { const k = fyOf(e.date); const o = (out[k] ||= { fy: k, interest: 0, principal: 0 }); o.interest += e.interest; o.principal += e.principal; };
  snaps.forEach((s, i) => rollForward(s, payments, snaps[i + 1]?.asOf || until, emiDay, add));
  if (done) { const o = (out[done.fy] ||= { fy: done.fy, interest: 0, principal: 0 }); o.interest += done.interest; o.principal += done.principal; }
  return Object.values(out).sort((a, b) => (a.fy < b.fy ? -1 : 1));
}

// A fair test: the same EMI either way, and the moving cost could instead have
// been paid into the current loan. `match` is the rate the current bank would
// need (after its own fee) to equal the offer.
export function compareQuote(calc, rate, cost, matchFee = 0) {
  const stay = simulate(calc, { lump: cost }).interest;
  const move = simulate({ ...calc, rate });
  if (move.never) return null;
  const net = stay - move.interest - cost;
  const gross = simulate(calc).interest - move.interest;
  const at = (r) => simulate({ ...calc, rate: r }).interest + matchFee;
  const goal = move.interest + cost;
  let match = null;
  if (at(calc.rate) > goal) {
    let lo = 0.1, hi = calc.rate;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (at(mid) > goal) hi = mid; else lo = mid; }
    match = lo;
  }
  return { net, gross, m: move.m, match, verdict: net >= 300000 ? "yes" : net > 0 ? "maybe" : "no" };
}
