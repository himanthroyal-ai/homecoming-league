import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as E from '../web/engine.js';
const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const model = read('../web/model.json');
test('browser model matches Python on 200 synthetic animals', () => {
  const { x, p } = read('./parity.json'); let worst = 0;
  x.forEach((r, i) => E.predict(model, r).forEach((v, k) => worst = Math.max(worst, Math.abs(v - p[i][k]))));
  assert.ok(worst < 1e-4, `max diff ${worst}`);
});
test('count distribution', () => {
  const d = E.countDistribution([.5, .5]); assert.deepEqual(d, [.25, .5, .25]);
  const f = E.forecast([.2, .7, .4], 5, 10);
  assert.ok(Math.abs(f.homecomings - 1.3) < 1e-9); assert.ok(f.billHigh <= 10 && f.bill <= 6.5);
});
test('empty squad costs nothing', () => assert.equal(E.forecast([], 5, 30).bill, 0));
test('bill never passes the cap', () => assert.equal(E.billFor(8, 5, 30), 30));
test('conditional odds are probabilities and match the marks', () => {
  const p = [.03, .2, .27, .22, .28];
  assert.ok(Math.abs(E.homeIn30(p, 0) - .5) < 1e-9);
  for (const w of [1, 7, 30, 60, 90, 5000]) { const q = E.homeIn30(p, w); assert.ok(q >= 0 && q <= 1, `${w}:${q}`); }
  assert.ok(Math.abs(E.survival(p, 30) - .5) < 1e-9);
});
test('home day respects the recorded range', () => {
  const r = E.rng(1);
  for (let i = 0; i < 500; i++) { const a = E.homeDay(1, r), b = E.homeDay(2, r); assert.ok(a >= 1 && a <= 7 && b >= 8 && b <= 30); }
  assert.equal(E.homeDay(4, r), null);
});
const ECON = { users: 1000, join: .016, paid: .8, refund: .02, pledge: 5, cap: 30, meanProb: .46, squad: 8, fee: 1, hosting: 25, perLeague: 22, reviewShare: .25, reviewMin: 10, supportMin: 3, wage: 20, payoutFee: 1 };
test('economics: every ringgit is accounted for', () => {
  for (const x of [ECON, { ...ECON, sponsor: 10 }, { ...ECON, fee: 50 }, { ...ECON, refund: 1 }, { ...ECON, users: 0 }]) { const e = E.economics(x); assert.ok(Math.abs(e.collected + e.sponsored - e.fees - e.refunds - e.rescuers - e.running - e.platform) < 1e-9); assert.ok(e.rescuers >= 0 && e.collected <= e.pledged); }
});
test('break-even is the first user count that covers costs', () => {
  const u = E.breakEvenUsers(ECON), at = n => E.economics({ ...ECON, users: n, leagues: Math.max(1, Math.ceil(n / 5000)) }).platform; assert.ok(at(u) >= 0 && at(u - 100) < 0); assert.equal(E.breakEvenUsers({ ...ECON, fee: 50 }), Infinity);
});
test('sponsor quote: a larger league gives a relatively tighter range', () => {
  const w = n => { const f = E.forecast(new Array(n).fill(.46), 10, 1e9); return (f.high - f.low) / f.homecomings; }; assert.ok(w(48) < w(8) / 2);
});
test('three leagues of 48 replay animals, no identifying fields', () => {
  const s = read('../web/season.json'); assert.deepEqual(s.leagues.map(l => l.length), [48, 48, 48]);
  for (const p of s.leagues.flat()) assert.deepEqual(Object.keys(p), ['x', 'speed']);
});
