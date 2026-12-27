import test from 'node:test'; import assert from 'node:assert/strict'; import * as L from '../web/ledger.js';
const S = 's1', pets = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const start = (pledge = 500, cap = 3000) => { const l = []; L.agree(l, { season: S, supporter: 'demo', animals: pets, pledge, cap }); return l; };
const confirm = (l, a, flags) => { const c = L.report(l, { season: S, animal: a, day: 3, flags }); L.adopter(l, S, c, true); return c; };
const st = (l, c) => L.claims(l, S).find(x => x.id === c).status;
const balanced = l => { const z = L.totals(l); assert.equal(z.collected - z.refunded, z.fees + z.rescuers + z.platform); };
test('worked example: 3 x RM5, RM30 cap, RM1 fee', () => assert.deepEqual(L.allocate(3, 500, 3000), { gross: 1500, capped: 1500, fee: 100, net: 1400, rescuers: 1190, platform: 210 }));
test('allocation always balances and is never negative', () => {
  for (let n = 0; n <= 48; n++) for (const p of [1, 33, 100, 500, 1000]) for (const c of [0, 50, 99, 1000, 3000]) { const a = L.allocate(n, p, c); assert.equal(a.rescuers + a.platform, a.net); assert.equal(a.net + a.fee, a.capped); assert.ok(a.capped <= c && Math.min(...Object.values(a)) >= 0); }
  assert.throws(() => L.allocate(-1, 500, 3000)); assert.throws(() => L.allocate(1.5, 500, 3000)); assert.throws(() => L.allocate(1, NaN, 3000));
});
test('per-animal shares add back to the total', () => { for (const t of [0, 1, 7, 1190]) assert.equal(Object.values(L.shares(t, ['x', 'y', 'z'])).reduce((a, b) => a + b, 0), t); });
test('time alone never confirms: silence goes to a person', () => {
  const l = start(), c = L.report(l, { season: S, animal: 'a', day: 2 }); assert.equal(st(l, c), 'Awaiting confirmation');
  L.silent(l, S, c); assert.equal(st(l, c), 'Under review'); assert.throws(() => L.decide(l, S, c, true, ' ')); L.decide(l, S, c, true, 'Called the adopter'); assert.equal(st(l, c), 'Confirmed');
});
test('adopter says no, supporter questions, or a flag: none is billed without review', () => {
  const l = start(), a = L.report(l, { season: S, animal: 'a', day: 2 }); L.adopter(l, S, a, false); const b = confirm(l, 'b'); L.question(l, S, b); const c = confirm(l, 'c', ['Same details as another listing']); confirm(l, 'd');
  assert.deepEqual([st(l, a), st(l, b), st(l, c)], ['Disputed', 'Disputed', 'Under review']); const t = L.bill(l, S, pets).data; assert.equal(t.confirmed, 1); assert.equal(st(l, a), 'Rejected');
});
test('duplicate reports, bills and payments happen once', () => {
  const l = start(); confirm(l, 'a'); confirm(l, 'a'); const n = l.length; const x = L.bill(l, S, pets), y = L.bill(l, S, pets); assert.equal(x, y); assert.equal(x.data.confirmed, 1);
  L.pay(l, x.data.tx, { method: 'FPX' }); assert.equal(L.pay(l, x.data.tx, { method: 'FPX' }), null); assert.equal(L.totals(l).collected, 500); assert.equal(l.length, n + 2); assert.throws(() => L.report(l, { season: S, animal: 'b', day: 9 }));
});
test('failed payment collects nothing and can be retried or cancelled', () => {
  const l = start(); confirm(l, 'a'); const id = L.bill(l, S, pets).data.tx; L.pay(l, id, { method: 'FPX', succeed: false }); assert.equal(L.totals(l).collected, 0); L.pay(l, id, { method: 'FPX', succeed: false }); assert.equal(L.transactions(l)[0].attempts, 2);
  L.pay(l, id, { method: 'FPX' }); assert.equal(L.transactions(l)[0].payment, 'Paid'); assert.equal(L.cancel(l, id), null); balanced(l);
  const m = start(); confirm(m, 'a'); const i2 = L.bill(m, S, pets).data.tx; L.cancel(m, i2); assert.equal(L.pay(m, i2, { method: 'FPX' }), null); assert.equal(L.totals(m).collected, 0);
});
test('refunds respect the cap, balance, and happen once per animal', () => {
  const l = start(500, 1000), ids = ['a', 'b', 'c'].map(a => confirm(l, a)), id = L.bill(l, S, pets).data.tx; assert.throws(() => L.reverse(l, id, ids[0], 'x')); L.pay(l, id, { method: 'FPX' });
  L.reverse(l, id, ids[0], 'False'); assert.equal(L.totals(l).refunded, 0); balanced(l); // 2 x RM5 still reaches the RM10 cap
  L.reverse(l, id, ids[1], 'False'); assert.equal(L.totals(l).refunded, 500); assert.equal(L.reverse(l, id, ids[1], 'False'), null); balanced(l);
  L.reverse(l, id, ids[2], 'False'); const t = L.transactions(l)[0]; assert.equal(t.payment, 'Refunded'); assert.equal(t.rescuers, 0); assert.equal(L.totals(l).platform, -100); balanced(l);
});
test('no confirmed homecomings: nothing to pay', () => { const l = start(), id = L.bill(l, S, pets).data.tx; assert.equal(L.transactions(l)[0].capped, 0); assert.throws(() => L.pay(l, id, { method: 'FPX' })); });
test('changing or deleting history is detected', () => {
  const l = start(); confirm(l, 'a'); L.bill(l, S, pets); assert.ok(L.verify(l).ok); const e = structuredClone(l); e[3].data.yes = false; assert.equal(L.verify(e).at, 4); const g = structuredClone(l); g.splice(2, 1); assert.equal(L.verify(g).ok, false);
});
test('sponsor pays only for confirmed animals, within budget', () => {
  const l = start(); L.sponsorAgree(l, { season: S, name: 'Brand', rate: 1000, budget: 2500, animals: 8 }); ['a', 'b', 'c'].forEach(a => confirm(l, a)); L.report(l, { season: S, animal: 'd', day: 4 });
  const t = L.bill(l, S, pets, 'sponsor').data; assert.equal(t.confirmed, 3); assert.equal(t.capped, 2500); assert.notEqual(t.tx, L.bill(l, S, pets).data.tx);
});
test('payouts are always reported as zero', () => { const l = start(); confirm(l, 'a'); L.pay(l, L.bill(l, S, pets).data.tx, { method: 'FPX' }); assert.equal(L.totals(l).paidOut, 0); assert.ok(L.transactions(l).every(t => t.simulated)); });
