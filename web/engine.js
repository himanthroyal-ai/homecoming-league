// Pure logic: model inference, forecasts, scoring and billing. No DOM, no network.
export function predict(model, x) {
  const raw = new Array(model.classes).fill(0);
  model.trees.forEach(([nodes, leaves], t) => {
    let i = nodes.length ? 0 : -1;
    while (i >= 0) { const [f, thr, l, r] = nodes[i]; i = x[f] <= thr ? l : r; }
    raw[t % model.classes] += leaves[-i - 1];
  });
  const m = Math.max(...raw), e = raw.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0);
  return e.map(v => v / s);
}

// Survival at the day marks the training labels can actually see.
const MARKS = [0, 7, 30, 90];
export function survival(p, day) {
  const s = [1 - p[0], 1 - p[0] - p[1], p[3] + p[4], p[4]].map(v => Math.max(v, 1e-6));
  if (day >= 90) return s[3];
  const k = MARKS.findIndex(m => m > day) - 1;
  const w = (day - MARKS[k]) / (MARKS[k + 1] - MARKS[k]);
  return Math.exp((1 - w) * Math.log(s[k]) + w * Math.log(s[k + 1]));
}

// P(home within 30 days | already waited `waited` days). Labels stop at day 90, so waits
// past 60 days reuse the day 60-90 rate.
export function homeIn30(p, waited = 0) {
  if (!waited) return p[0] + p[1] + p[2];
  const w = Math.min(waited, 60);
  return 1 - survival(p, w + 30) / survival(p, w);
}

export const points = prob => Math.round(10 / Math.min(1, Math.max(prob, 0.05)));

export function countDistribution(probs) {
  let f = [1];
  for (const q of probs) {
    const g = new Array(f.length + 1).fill(0);
    f.forEach((v, i) => { g[i] += v * (1 - q); g[i + 1] += v * q; });
    f = g;
  }
  return f;
}

export const billFor = (homecomings, pledge, cap) => Math.min(homecomings * pledge, cap);

export function forecast(probs, pledge, cap) {
  const dist = countDistribution(probs);
  const quantile = q => { let c = 0; for (let i = 0; i < dist.length; i++) { c += dist[i]; if (c >= q - 1e-12) return i; } return dist.length - 1; };
  const mean = f => dist.reduce((a, v, i) => a + v * f(i), 0);
  return {
    dist, homecomings: mean(i => i), low: quantile(.05), high: quantile(.95),
    bill: mean(i => billFor(i, pledge, cap)),
    billLow: billFor(quantile(.05), pledge, cap), billHigh: billFor(quantile(.95), pledge, cap),
  };
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// The dataset records adoption as a day range; the exact day inside it is drawn at random.
export function homeDay(speed, rand) {
  if (speed === 0) return 1;
  if (speed > 2) return null;
  const [a, b] = speed === 1 ? [1, 7] : [8, 30];
  return a + Math.floor(rand() * (b - a + 1));
}

export const drawSpeed = (p, rand) => { let u = rand(), k = 0; while (k < 4 && (u -= p[k]) > 0) k++; return k; };

// Excess-adoption score for one rescuer (same formula as ml/train.py `fraud`).
export function excess(probs, claimed) {
  const e = probs.reduce((a, b) => a + b, 0), v = probs.reduce((a, q) => a + q * (1 - q), 0);
  return v > 0 ? (claimed - e) / Math.sqrt(v) : 0;
}

// A season runs 30 days, then 7 more for adopters to answer the last reports.
export const HOLD = 7, SEASON = 30, LAST = SEASON + HOLD;

// Monthly money, stage by stage. Running costs come out of PetFinder.my's share, never out of the rescuers' share.
export function economics({ users, join, paid, refund, pledge, cap, meanProb, squad, fee, hosting, sponsor = 0, leagues = 1, perLeague, reviewShare, reviewMin, supportMin, wage, payoutFee, rescuerShare = .85 }) {
  const supporters = users * join, payers = supporters * paid, bill = forecast(new Array(squad).fill(meanProb), pledge, cap).bill, claims = leagues * perLeague;
  const pledged = supporters * bill, collected = payers * bill, fees = payers * Math.min(fee, bill), refunds = Math.min(collected * refund, collected - fees), sponsored = sponsor * claims;
  const pool = collected - fees - refunds + sponsored, rescuers = pool * rescuerShare, share = pool - rescuers;
  const costs = { hosting, review: claims * reviewShare * reviewMin / 60 * wage, support: supporters * supportMin / 60 * wage, payouts: claims / 3 * payoutFee }; // each rescuer paid once a quarter
  const running = Object.values(costs).reduce((x, y) => x + y, 0);
  return { supporters, payers, bill, claims, pledged, collected, fees, refunds, sponsored, pool, rescuers, share, costs, running, platform: share - running };
}
// Smallest number of users at which PetFinder.my's share covers running costs, one league per `perLeagueUsers` users.
export function breakEvenUsers(a, perLeagueUsers = 5000) {
  for (let u = 100; u <= 1e6; u += 100) if (economics({ ...a, users: u, leagues: Math.max(1, Math.ceil(u / perLeagueUsers)) }).platform >= 0) return u;
  return Infinity;
}
