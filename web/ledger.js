// Pledge-to-allocation ledger. Pure logic: no DOM, no network, so the same file can run on a server.
//
// The only stored state is an append-only list of events. Claims, bills and balances are always recomputed from it.
// Each event carries the hash of the one before, so editing or deleting history is detectable.
// All money is whole sen (RM1 = 100), which avoids rounding drift.
export const NOTICE = 'SIMULATED TRANSACTION. NO MONEY TRANSFERRED.';
export const TERMS = { rescuerShare: 0.85, feeSen: 100, version: 'proposed-85-15' }; // a proposal, not an agreement
export const CLAIM = { REPORTED: 'Reported', WAITING: 'Awaiting confirmation', REVIEW: 'Under review', CONFIRMED: 'Confirmed', DISPUTED: 'Disputed', REJECTED: 'Rejected' };
const OPEN = [CLAIM.REPORTED, CLAIM.WAITING, CLAIM.REVIEW, CLAIM.DISPUTED];

// ---- Money ----
export function allocate(confirmed, pledgeSen, capSen, terms = TERMS) {
  for (const v of [confirmed, pledgeSen, capSen]) if (!Number.isInteger(v) || v < 0) throw new Error('Amounts must be whole and not negative');
  const gross = confirmed * pledgeSen, capped = Math.min(gross, capSen), fee = Math.min(terms.feeSen, capped), net = capped - fee;
  const rescuers = Math.round(net * terms.rescuerShare);
  return { gross, capped, fee, net, rescuers, platform: net - rescuers };
}
// Equal shares that always add back to the total: leftover sen go to the first claims.
export function shares(total, ids) {
  const n = ids.length; if (!n) return {};
  const each = Math.floor(total / n), extra = total - each * n;
  return Object.fromEntries(ids.map((id, i) => [id, each + (i < extra ? 1 : 0)]));
}

// ---- Tamper-evident event log ----
// 53-bit non-cryptographic hash (cyrb53, public domain). It detects accidental or casual edits.
// A live server must use HMAC-SHA-256 with a secret key and keep the log where users cannot write.
function digest(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
}
const body = e => JSON.stringify([e.n, e.type, e.key, e.at, e.actor, e.data, e.prev]);
export function verify(log) {
  let prev = 'start';
  for (let i = 0; i < log.length; i++) { const e = log[i]; if (!e || e.n !== i + 1 || e.prev !== prev || e.hash !== digest(body(e))) return { ok: false, at: i + 1 }; prev = e.hash; }
  return { ok: true, events: log.length };
}
// `key` makes each action happen once: repeating it returns the first event and changes nothing.
function add(log, type, key, actor, data, at) {
  const old = log.find(e => e.key === key); if (old) return old;
  const e = { n: log.length + 1, type, key, at: at || new Date().toISOString(), actor, data, prev: log.length ? log[log.length - 1].hash : 'start' };
  e.hash = digest(body(e)); log.push(e); return e;
}
const need = (ok, why) => { if (!ok) throw new Error(why); };

// ---- Current state, rebuilt from events ----
export function claims(log, season) {
  const m = new Map();
  for (const e of log) {
    if (e.data.season !== season || !e.data.claim) continue;
    const c = m.get(e.data.claim) || { id: e.data.claim, animal: e.data.animal, day: e.data.day, evidence: [], flags: [], history: [] };
    c.history.push(e);
    if (e.type === 'claim.reported') { c.status = CLAIM.REPORTED; c.evidence.push('Rescuer reported the adoption'); c.flags.push(...(e.data.flags || [])); }
    if (e.type === 'claim.requested') c.status = CLAIM.WAITING;
    if (e.type === 'claim.adopter') { c.evidence.push(e.data.yes ? `Adopter confirmed, reference ${e.data.reference}` : 'Adopter says this did not happen'); c.status = !e.data.yes ? CLAIM.DISPUTED : c.flags.length ? CLAIM.REVIEW : CLAIM.CONFIRMED; }
    if (e.type === 'claim.silent') { c.evidence.push('No reply from the adopter in 7 days'); c.status = CLAIM.REVIEW; }
    if (e.type === 'claim.questioned') { c.flags.push('Questioned by a supporter'); c.status = CLAIM.DISPUTED; }
    if (e.type === 'claim.decided') { c.evidence.push(`Reviewer: ${e.data.note}`); c.status = e.data.approve ? CLAIM.CONFIRMED : CLAIM.REJECTED; }
    if (e.type === 'claim.closed') { c.evidence.push('Not settled by the end of the season, so not billed'); c.status = CLAIM.REJECTED; }
    m.set(e.data.claim, c);
  }
  return [...m.values()];
}
export function transactions(log) {
  const m = new Map();
  for (const e of log) {
    const id = e.data.tx; if (!id) continue;
    if (e.type === 'bill.created') m.set(id, { ...e.data, id, created: e.at, payment: 'Not paid', attempts: 0, refunded: 0, kept: e.data.capped, history: [] });
    const t = m.get(id); if (!t) continue; t.history.push(e);
    if (e.type === 'payment.failed') { t.payment = 'Failed'; t.attempts++; t.reason = e.data.reason; }
    if (e.type === 'payment.succeeded') { t.payment = 'Paid'; t.attempts++; t.method = e.data.method; t.reference = e.data.reference; }
    if (e.type === 'payment.cancelled') t.payment = 'Cancelled';
    if (e.type === 'refund.recorded') { Object.assign(t, e.data.now); t.refunded += e.data.amount; t.claims = e.data.claims; t.payment = t.kept ? 'Partly refunded' : 'Refunded'; }
  }
  return [...m.values()].map(t => ({ ...t, simulated: true, collected: ['Paid', 'Partly refunded', 'Refunded'].includes(t.payment) ? t.capped : 0 }));
}

// ---- Actions ----
export const agree = (log, { season, supporter, animals, pledge, cap }) => {
  need(Number.isInteger(pledge) && pledge > 0 && Number.isInteger(cap) && cap >= pledge, 'The cap must cover at least one homecoming');
  return add(log, 'pledge.agreed', `${season}:pledge`, 'Supporter', { season, supporter, animals, pledge, cap, terms: TERMS });
};
export const sponsorAgree = (log, { season, name, rate, budget, animals }) => add(log, 'sponsor.agreed', `${season}:sponsor`, 'Sponsor', { season, name, rate, budget, animals, terms: TERMS });

export function report(log, { season, animal, day, flags = [] }) {
  const claim = `${season}:${animal}`; // one claim per animal per season, however often it is sent
  need(!log.some(e => e.type === 'bill.created' && e.data.season === season), 'This season is already billed');
  add(log, 'claim.reported', `${claim}:reported`, 'Rescuer', { season, claim, animal, day, flags });
  add(log, 'claim.requested', `${claim}:requested`, 'System', { season, claim, animal, day });
  return claim;
}
const claimOf = (log, season, claim) => { const c = claims(log, season).find(x => x.id === claim); need(c, 'No such claim'); return c; };
export function adopter(log, season, claim, yes) {
  const c = claimOf(log, season, claim); if (c.status !== CLAIM.WAITING) return null;
  return add(log, 'claim.adopter', `${claim}:adopter`, 'Adopter (simulated)', { season, claim, yes, reference: yes ? 'AD-' + digest(claim).slice(-6).toUpperCase() : undefined });
}
export function silent(log, season, claim) { const c = claimOf(log, season, claim); return c.status === CLAIM.WAITING ? add(log, 'claim.silent', `${claim}:silent`, 'System', { season, claim }) : null; }
export function question(log, season, claim) {
  const c = claimOf(log, season, claim); need(![CLAIM.REJECTED].includes(c.status), 'This claim is closed');
  return add(log, 'claim.questioned', `${claim}:questioned`, 'Supporter', { season, claim });
}
// Only a person can settle a flagged, disputed or unanswered claim.
export function decide(log, season, claim, approve, note) {
  const c = claimOf(log, season, claim); need([CLAIM.REVIEW, CLAIM.DISPUTED].includes(c.status), 'Nothing to review here'); need((note || '').trim(), 'Add a reason');
  return add(log, 'claim.decided', `${claim}:decided:${c.history.length}`, 'Reviewer', { season, claim, approve, note: note.trim() });
}

export function bill(log, season, animals, payer = 'supporter') {
  const p = log.find(e => e.key === `${season}:${payer === 'sponsor' ? 'sponsor' : 'pledge'}`); need(p, 'No agreed pledge');
  const tx = `TX-${payer === 'sponsor' ? 'B' : 'S'}-${digest(season + payer).slice(-8).toUpperCase()}`;
  const mine = claims(log, season).filter(c => animals.includes(c.animal));
  mine.filter(c => OPEN.includes(c.status)).forEach(c => add(log, 'claim.closed', `${c.id}:closed`, 'System', { season, claim: c.id }));
  const ok = mine.filter(c => c.status === CLAIM.CONFIRMED).map(c => c.id), d = p.data, rate = d.pledge ?? d.rate, cap = d.cap ?? d.budget;
  const a = allocate(ok.length, rate, cap, d.terms);
  return add(log, 'bill.created', `${tx}:bill`, 'System', { tx, season, payer: payer === 'sponsor' ? d.name : d.supporter, kind: payer, claims: ok, confirmed: ok.length, pledge: rate, cap, ...a, perClaim: shares(a.rescuers, ok), terms: d.terms });
}
const txOf = (log, id) => { const t = transactions(log).find(x => x.id === id); need(t, 'No such transaction'); return t; };
export function pay(log, id, { method, succeed = true, reason = 'Bank declined (simulated)' }) {
  const t = txOf(log, id); if (t.collected || t.payment === 'Cancelled') return null; // never charge twice
  need(t.capped > 0, 'Nothing to pay');
  return succeed ? add(log, 'payment.succeeded', `${id}:paid`, 'Payment provider (simulated)', { tx: id, season: t.season, method, amount: t.capped, reference: 'SIM-' + digest(id + 'paid').slice(-8).toUpperCase(), notice: NOTICE })
    : add(log, 'payment.failed', `${id}:try${t.attempts + 1}`, 'Payment provider (simulated)', { tx: id, season: t.season, method, reason });
}
export const cancel = (log, id) => { const t = txOf(log, id); return t.collected ? null : add(log, 'payment.cancelled', `${id}:cancel`, 'Supporter', { tx: id, season: t.season }); };
// A paid homecoming later found false. Rebuild the bill without it and return the difference.
export function reverse(log, id, claim, note) {
  const t = txOf(log, id); need(t.collected, 'Only a paid bill can be refunded'); need((note || '').trim(), 'Add a reason'); if (!t.claims.includes(claim)) return null;
  const left = t.claims.filter(c => c !== claim), a = allocate(left.length, t.pledge, t.cap, t.terms), amount = t.kept - a.capped;
  // The provider keeps its original fee. If the smaller bill cannot cover it, PetFinder.my absorbs the gap, never the rescuers.
  const absorbed = t.terms.feeSen - a.fee;
  return add(log, 'refund.recorded', `${id}:refund:${claim}`, 'Reviewer', { tx: id, season: t.season, claim, note: note.trim(), amount, claims: left, now: { confirmed: left.length, kept: a.capped, fee: a.fee, net: a.net, rescuers: a.rescuers, platform: a.platform, absorbed, perClaim: shares(a.rescuers, left) }, notice: NOTICE });
}

export function totals(log) {
  const z = { pledged: 0, collected: 0, refunded: 0, fees: 0, rescuers: 0, platform: 0, paidOut: 0 };
  for (const t of transactions(log)) { z.pledged += t.capped; if (!t.collected) continue; z.collected += t.collected; z.refunded += t.refunded; z.fees += t.fee + (t.absorbed || 0); z.rescuers += t.rescuers; z.platform += t.platform - (t.absorbed || 0); }
  return z; // paidOut stays 0: no payout has ever been made
}
