import * as E from './engine.js';
import * as L from './ledger.js';
const SIZE = 8, KEY = 'homecoming-v3';
const $ = s => document.querySelector(s), main = $('#main');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sen = v => (v < 0 ? '-' : '') + 'RM' + (Math.abs(v) / 100).toFixed(2);
const rm = v => 'RM' + (Number.isInteger(v) ? v : v.toFixed(2));
const pct = v => Math.round(v * 100) + '%';
const NAMES = 'Milo Luna Kopi Teh Bola Coco Simba Oyen Momo Kiki Tiger Ginger Biscuit Pepper Mochi Lucky Bella Toby Ollie Nala Rusty Comel Manis Bulat Tompok Puteh Kicap Tauhu Pandan Kaya Cendol Laksa Satay Bubu Zola Ziggy Hazel Juno Poppy Archie Sesame Maple Olive Waffle Noodle Peanut Bambi Scout'.split(' ');
let M, words, metrics, leagues, base, tab = 'squad', view = { type: '0', sort: 'mix' };
const fresh = () => ({ squad: [], pledge: 5, cap: 30, added: [], log: [], season: null, round: 0, sponsor: null, started: false, day: 0, seed: Math.floor(Math.random() * 1e9) });
let S = fresh();
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && Array.isArray(o.squad) && Array.isArray(o.added) && Array.isArray(o.log) && o.log.every(e => e && e.type && e.data)) S = { ...S, ...o, added: o.added.filter(a => a && a.name && a.x?.length === 20 && a.x.every(Number.isFinite)) }; } catch { /* start clean */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: play without saving */ } };
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); };

function pets() {
  const add = S.added.map((a, i) => ({ id: 'a' + i, name: a.name, x: a.x, waited: a.waited, speed: a.speed, added: true }));
  return [...add, ...base].map(p => { const d = E.predict(M, p.x), prob = E.homeIn30(d, p.waited || 0); return { ...p, d, prob, pts: E.points(prob) }; });
}
const FUR = { 1: '#3b3a40', 2: '#8a5a35', 3: '#d99a3d', 4: '#e6c566', 5: '#ecdcbc', 6: '#8d96a3', 7: '#f7f7f4' };
function avatar(x) {
  const cat = x[0] === 2, c = FUR[x[3]] || '#999', c2 = FUR[x[4]] || c, long = x[6] === 3;
  const ears = cat ? `<path d="M52 42 56 14 76 30ZM108 42 104 14 84 30Z" fill="${c}"/>` : `<path d="M54 30q-20 4-14 36 12 4 18-14ZM106 30q20 4 14 36-12 4-18-14Z" fill="${c2}"/>`;
  return `<svg viewBox="14 0 160 96" aria-hidden="true"><rect x="14" width="160" height="96" fill="${cat ? '#9cc9d9' : '#a9d3b0'}"/><g stroke="#17263f" stroke-width="${long ? 3 : 1.5}" ${long ? 'stroke-dasharray="5 2"' : ''}>${ears}<ellipse cx="80" cy="54" rx="32" ry="29" fill="${c}"/></g><ellipse cx="80" cy="66" rx="15" ry="11" fill="${c2 === c ? '#fff8' : c2}" stroke="#17263f" stroke-width=".7"/><g fill="#17263f" stroke="#fff" stroke-width="1"><circle cx="67" cy="50" r="4"/><circle cx="93" cy="50" r="4"/><path d="M75 60h10l-5 6Z"/></g></svg>`;
}
const age = m => m < 1 ? 'under 1 month' : m < 12 ? `${m} month${m > 1 ? 's' : ''}` : `${Math.floor(m / 12)} yr${m >= 24 ? 's' : ''}`;
const about = p => `${age(p.x[1])}, ${esc(words.states[p.x[13]] || 'Malaysia')}`;
const loadLeague = () => { const k = S.round % leagues.length; base = leagues[k].map((p, i) => ({ id: `l${k}p${i}`, name: NAMES[(i + 17 * k) % NAMES.length], ...p })); };
const chosen = all => S.squad.map(id => all.find(p => p.id === id)).filter(Boolean);

function forecastPanel(sq) {
  const f = E.forecast(sq.map(p => p.prob), S.pledge, S.cap), top = Math.max(...f.dist);
  if (!sq.length) return '<p class="mut">Pick an animal to see your forecast.</p>';
  return `<p class="mut small">Expected bill this season</p><div class="big">${rm(+f.bill.toFixed(2))}</div>
  <p class="small">Likely between ${rm(f.billLow)} and ${rm(f.billHigh)}. Never more than ${rm(S.cap)}.</p>
  <div class="dist" role="img" aria-label="Likely homecomings: ${f.low} to ${f.high}">${f.dist.map((v, i) => `<div class="${i >= f.low && i <= f.high ? 'in' : ''}" style="height:${v / top * 100}%" title="${i} homecomings: ${pct(v)}"></div>`).join('')}</div>
  <div class="axis">${f.dist.map((_, i) => `<span>${i}</span>`).join('')}</div><p class="small mut">Animals going home within 30 days</p>`;
}

function squadView() {
  const all = pets(), sq = chosen(all);
  let show = all.filter(p => view.type === '0' || p.x[0] === +view.type);
  if (view.sort === 'long') show.sort((a, b) => a.prob - b.prob);
  if (view.sort === 'fast') show.sort((a, b) => b.prob - a.prob);
  main.innerHTML = `<h2>Pick ${SIZE} animals. Give when they go home.</h2>
  <p>You pledge a small amount for each confirmed homecoming. If nobody goes home, you pay nothing. Animals likely to wait longer score more points.</p>
  <div class="cols"><section>
    <div class="bar"><label>Show<select id="type"><option value="0">Dogs and cats</option><option value="1">Dogs</option><option value="2">Cats</option></select></label>
    <label>Order<select id="sort"><option value="mix">Mixed</option><option value="long">Longest wait first</option><option value="fast">Quickest home first</option></select></label></div>
    <div class="grid">${show.map(p => { const on = S.squad.includes(p.id); return `<button class="pet" data-id="${p.id}" aria-pressed="${on}" ${S.started ? 'disabled' : ''}>${avatar(p.x)}<span class="pts">${p.pts} pts</span><b>${esc(p.name)}</b><span class="small mut">${about(p)}</span><span class="small">${pct(p.prob)} chance of home in 30 days</span>${S.started ? '' : `<span class="pick small">${on ? 'In your squad' : 'Add to squad'}</span>`}</button>`; }).join('')}</div>
  </section><aside class="side"><div class="panel"><h3>Your squad: ${sq.length} of ${SIZE}</h3>
    ${sq.length ? `<p class="small">${sq.map(p => esc(p.name)).join(', ')}</p>` : ''}
    <div class="two" style="grid-template-columns:1fr 1fr;margin-bottom:12px"><label>Per homecoming<select id="pledge" ${S.started ? 'disabled' : ''}>${[1, 2, 5, 10].map(v => `<option value="${v}">${rm(v)}</option>`).join('')}</select></label>
    <label>Season cap<select id="cap" ${S.started ? 'disabled' : ''}>${[10, 20, 30, 50].map(v => `<option value="${v}">${rm(v)}</option>`).join('')}</select></label></div>
    ${forecastPanel(sq)}
    <div class="actions">${S.started ? '<button class="btn" id="go">See season</button>' : `<button class="btn" id="start" ${sq.length === SIZE ? '' : 'disabled'}>Start season</button><button class="btn alt" id="auto">Pick for me</button>${sq.length ? '<button class="btn alt" id="clear">Clear</button>' : ''}`}</div>
  </div></aside></div>`;
  $('#type').value = view.type; $('#sort').value = view.sort; $('#pledge').value = S.pledge; $('#cap').value = S.cap;
  $('#type').onchange = e => { view.type = e.target.value; render(); }; $('#sort').onchange = e => { view.sort = e.target.value; render(); };
  $('#pledge').onchange = e => { S.pledge = +e.target.value; S.cap = Math.max(S.cap, S.pledge); render(); };
  $('#cap').onchange = e => { S.cap = +e.target.value; render(); };
  main.querySelectorAll('.pet').forEach(b => b.onclick = () => {
    const id = b.dataset.id, i = S.squad.indexOf(id);
    if (i >= 0) S.squad.splice(i, 1); else if (S.squad.length >= SIZE) return toast(`Your squad is full. Remove one first.`); else S.squad.push(id);
    render(); document.querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true });
  });
  if (S.started) $('#go').onclick = () => go('season'); else {
    $('#start').onclick = () => terms(sq);
    $('#auto').onclick = () => { // half long shots, half likely homecomings
      const o = [...all].sort((a, b) => a.prob - b.prob), h = o.length >> 1, r = Math.random;
      const take = (l, n) => l.map(p => [r(), p]).sort((a, b) => a[0] - b[0]).slice(0, n).map(v => v[1].id);
      S.squad = [...take(o.slice(0, h), SIZE / 2), ...take(o.slice(h), SIZE / 2)]; render();
    };
    if (sq.length) $('#clear').onclick = () => { S.squad = []; render(); };
  }
}

function terms(sq) {
  const d = $('#dlg'), a = L.allocate(1, S.pledge * 100, S.cap * 100), z = L.allocate(3, S.pledge * 100, S.cap * 100);
  d.innerHTML = `<h2>Your pledge</h2><ul class="plain"><li>${rm(S.pledge)} for each of your ${SIZE} animals confirmed home within ${E.SEASON} days</li><li>Never more than ${rm(S.cap)} this season</li><li>Nothing for a homecoming that is rejected or still unclear at the end</li><li>One bill at the end of the season</li></ul>
  <p class="small">Example: 3 homecomings cost ${sen(z.capped)}. After a ${sen(z.fee)} payment fee, ${sen(z.rescuers)} goes to rescuers and ${sen(z.platform)} to PetFinder.my. This 85/15 split is a proposal, not an agreement.</p><p class="sim">${L.NOTICE}</p>
  <div class="actions"><button class="btn" id="agree">Agree and start</button><button class="btn alt" id="no">Back</button></div>`;
  d.showModal(); $('#no').onclick = () => d.close();
  $('#agree').onclick = () => {
    d.close(); S.season = 'S' + S.seed.toString(36).toUpperCase() + '-' + (S.round + 1); S.started = true; S.day = 0;
    L.agree(S.log, { season: S.season, supporter: 'demo-supporter', animals: [...S.squad], pledge: S.pledge * 100, cap: S.cap * 100 });
    if (S.sponsor) L.sponsorAgree(S.log, { season: S.season, name: S.sponsor.name, rate: S.sponsor.rate * 100, budget: S.sponsor.budget * 100, animals: pets().length });
    go('season');
  };
}

// The demo script: who goes home and when, and how each adopter answers. Past records decide the homecomings;
// the exact day, the replies and one false report per season are made up.
function story(all) {
  const sq = chosen(all), rand = E.rng(S.seed + 99), m = new Map();
  all.forEach((p, i) => { const r = E.rng(S.seed + i * 7919), day = E.homeDay(p.speed, r), reply = r(); m.set(p.id, { day, real: !!day, answer: day ? (reply < .8 ? 'yes' : 'silent') : null, after: 1 + Math.floor(r() * 6) }); });
  const no = sq.filter(p => !m.get(p.id).real); if (no.length) m.set(no[Math.floor(rand() * no.length)].id, { day: 5 + Math.floor(rand() * 18), real: false, answer: 'no', after: 3 });
  return m;
}
const twin = (p, all) => p.added && all.some(q => q !== p && q.x.join() === p.x.join());
function advance(to) {
  S.day = to; const all = pets(), st = story(all), who = S.sponsor ? all : chosen(all);
  for (const p of who) {
    const t = st.get(p.id); if (!t.day || t.day > to) continue;
    const c = L.report(S.log, { season: S.season, animal: p.id, day: t.day, flags: twin(p, all) ? ['Same details as another listing'] : [] });
    if (t.answer !== 'silent' && t.day + t.after <= to) L.adopter(S.log, S.season, c, t.answer === 'yes');
    if (t.answer === 'silent' && t.day + E.HOLD <= to) L.silent(S.log, S.season, c);
  }
}
const mine = () => L.claims(S.log, S.season).sort((a, b) => S.squad.includes(b.animal) - S.squad.includes(a.animal) || a.day - b.day);
const open = () => S.started ? mine().filter(c => [L.CLAIM.REVIEW, L.CLAIM.DISPUTED].includes(c.status)) : [];
const txs = () => L.transactions(S.log), myTx = () => txs().find(t => t.season === S.season && t.kind === 'supporter');
const TONE = { Confirmed: 'ok', Rejected: 'bad', Disputed: 'bad', 'Under review': 'bad', Paid: 'ok', Failed: 'bad' };
const simulated = s => ['Paid', 'Refunded', 'Partly refunded', 'Failed', 'Cancelled'].includes(s) ? s + ' (simulated)' : s;
const tag = s => `<span class="tag ${TONE[s] || ''}">${esc(simulated(s))}</span>`;
const row = (a, b) => `<div class="row"><span>${a}</span><b>${b}</b></div>`;
const maths = t => row(`Confirmed homecomings`, t.confirmed) + row(`× ${sen(t.pledge)} each`, sen(t.confirmed * t.pledge)) + row(`After the ${sen(t.cap)} cap`, sen(t.kept)) + row('Payment fee', '-' + sen(t.fee)) + row('To share out', sen(t.net)) + row(`Rescuers, ${pct(t.terms.rescuerShare)}`, sen(t.rescuers)) + row(`PetFinder.my, ${pct(1 - t.terms.rescuerShare)}`, sen(t.platform));

function seasonView() {
  const all = pets(), sq = chosen(all);
  if (!S.started) { main.innerHTML = '<h2>No season running</h2><p>Pick a squad of 8 first.</p><button class="btn" id="b">Pick a squad</button>'; $('#b').onclick = () => go('squad'); return; }
  const by = new Map(mine().map(c => [c.animal, c])), news = sq.filter(p => by.has(p.id)).sort((a, b) => by.get(b.id).day - by.get(a.id).day), sure = news.filter(p => by.get(p.id).status === 'Confirmed');
  const over = S.day >= E.LAST, t = myTx(), so = L.allocate(sure.length, S.pledge * 100, S.cap * 100), todo = open(), st = story(all);
  const wins = l => l.filter(p => { const o = st.get(p.id); return o.real && o.answer === 'yes' && o.day + o.after <= S.day; }).reduce((a, p) => a + p.pts, 0);
  const pups = base.map(b => all.find(p => p.id === b.id)).sort((a, b) => a.x[1] - b.x[1]).slice(0, SIZE), r = E.rng(S.seed), rand = all.map(p => [r(), p]).sort((a, b) => a[0] - b[0]).slice(0, SIZE).map(v => v[1]);
  const table = [['You', sure.reduce((a, p) => a + p.pts, 0)], ['Youngest 8', wins(pups)], ['Random 8', wins(rand)]].sort((a, b) => b[1] - a[1]);
  const checkout = !t ? '' : !t.capped ? '<p>Nobody was confirmed home, so you pay nothing.</p>' : t.collected ? `<p>${tag(t.payment)} <span class="small">Reference ${esc(t.reference)}</span></p>` : t.payment === 'Cancelled' ? `<p>${tag('Cancelled')} Nothing was collected.</p>`
    : `${t.payment === 'Failed' ? `<p class="err small" role="alert">Payment failed: ${esc(t.reason)}. Nothing was collected. Try again.</p>` : ''}<label>Pretend to pay with<select id="method"><option>FPX online banking</option><option>DuitNow QR</option><option>Card</option></select></label><div class="actions"><button class="btn" id="pay">Simulate payment</button><button class="btn alt" id="fail">Simulate a failure</button><button class="btn alt" id="cancel">Cancel</button></div>`;
  const done = t && (t.collected || !t.capped || t.payment === 'Cancelled');
  main.innerHTML = `<h2>${t ? `Season over: ${t.confirmed} of ${sq.length} confirmed home` : over ? 'Season over: settle the last claims' : S.day > E.SEASON ? 'Last replies' : `Day ${S.day} of ${E.SEASON}: ${news.length} reported home`}</h2>
  <p class="small mut">Real past outcomes decide who goes home. The exact day, the adopters' replies and one false report per season are made up.</p>
  <div class="cols"><section class="panel"><h3>Reported homecomings</h3><p class="small">A homecoming counts when the adopter confirms it. If they do not answer in ${E.HOLD} days, or something looks wrong, a person reviews it.</p>
    ${news.length ? `<ul class="feed">${news.map(p => { const c = by.get(p.id); return `<li>${avatar(p.x)}<span><b>${esc(p.name)}</b> ${tag(c.status)}<br><span class="small mut">Day ${c.day}. ${esc(c.evidence.at(-1))}${c.status === 'Confirmed' ? `. +${p.pts} pts` : ''}</span></span>${!t && !['Rejected', 'Disputed'].includes(c.status) ? `<button class="btn alt ask" data-id="${esc(c.id)}" aria-label="Question ${esc(p.name)}'s homecoming">Question</button>` : '<span></span>'}</li>`; }).join('')}</ul>` : '<p class="mut">None yet.</p>'}
    ${t && news.length < sq.length ? `<h3 style="margin-top:16px">Still waiting</h3><p>${sq.filter(p => !by.has(p.id)).map(p => esc(p.name)).join(', ')}</p>` : ''}</section>
  <aside class="side"><div class="panel"><p class="mut small">${t ? 'Your bill' : 'Confirmed so far'}</p><div class="big">${sen(t ? t.kept : so.capped)}</div>
    ${t ? maths(t) : `<p class="small">${sure.length} × ${rm(S.pledge)}${so.gross > so.capped ? `, held at your ${rm(S.cap)} cap` : ''}</p>`}
    <p class="sim">${L.NOTICE}</p>
    ${todo.length && !t ? `<p class="small">${todo.length} claim${todo.length > 1 ? 's' : ''} need${todo.length > 1 ? '' : 's'} review. Unsettled claims are not billed.</p><button class="btn alt" id="rev">Review claims</button>` : ''}
    ${t ? checkout : over ? '<div class="actions"><button class="btn" id="bill">Create my bill</button></div>' : '<div class="actions"><button class="btn" id="next">Next week</button><button class="btn alt" id="end">Skip to end</button></div>'}
    ${done ? '<div class="actions"><button class="btn" id="again">New season</button><button class="btn alt" id="share">Share result</button><button class="btn alt" id="led">Open ledger</button></div>' : ''}</div>
  <div class="panel"><h3>Points</h3>${table.map(([n, v]) => row(n, v)).join('')}</div></aside></div>`;
  const on = (id, f) => { const e = $(id); if (e) e.onclick = f; }, WEEKS = [7, 14, 21, 30, E.LAST], id = t && t.id;
  on('#next', () => { advance(WEEKS.find(d => d > S.day)); render(); }); on('#end', () => { WEEKS.filter(d => d > S.day).forEach(advance); render(); });
  main.querySelectorAll('.ask').forEach(b => b.onclick = () => { L.question(S.log, S.season, b.dataset.id); render(); toast('Sent for review. You will not be billed unless it is confirmed'); });
  on('#rev', () => go('review')); on('#led', () => go('ledger'));
  on('#bill', () => { L.bill(S.log, S.season, S.squad); if (S.sponsor) { const b = L.bill(S.log, S.season, all.map(p => p.id), 'sponsor').data; if (b.capped) L.pay(S.log, b.tx, { method: 'Invoice' }); } render(); });
  on('#pay', () => { L.pay(S.log, id, { method: $('#method').value }); render(); toast('Simulated. No money moved'); }); on('#fail', () => { L.pay(S.log, id, { method: $('#method').value, succeed: false }); render(); }); on('#cancel', () => { L.cancel(S.log, id); render(); });
  on('#share', async () => { const text = `${t.confirmed} of my ${SIZE} rescue animals went home this season in Homecoming League (demo).`; try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Result copied'); } } catch { toast(text); } });
  on('#again', () => { S = { ...fresh(), log: S.log, added: S.added, pledge: S.pledge, cap: S.cap, sponsor: S.sponsor, round: S.round + 1 }; loadLeague(); go('squad'); });
}

const nameOf = id => { const m = /^l(\d+)p(\d+)$/.exec(id); return m ? NAMES[(+m[2] + 17 * +m[1]) % NAMES.length] : S.added[+id.slice(1)]?.name || id; };
const WHY = { yes: ['Called the adopter', 'Saw adoption papers', 'Saw a photo in the new home'], no: ['Adopter denies it', 'Could not verify', 'Duplicate listing'] };
function reviewView() {
  const list = open(), closed = S.season ? mine().filter(c => c.history.some(e => e.type === 'claim.decided')) : [];
  main.innerHTML = `<h2>Review desk</h2><p>For PetFinder.my staff. Claims arrive here when an adopter does not answer, says no, or something looks wrong. Nothing here is billed until a person confirms it.</p>
  ${list.length ? `<div class="two">${list.map(c => `<section class="panel"><h3>${esc(nameOf(c.animal))} ${tag(c.status)}</h3><p class="small mut">Reported home on day ${c.day}</p><p class="small"><b>What we know</b></p><ul class="plain small">${c.evidence.map(e => `<li>${esc(e)}</li>`).join('')}${c.flags.map(e => `<li class="err">${esc(e)}</li>`).join('')}</ul>
    <label>Reason<select class="why"><option value="">Choose a reason</option><optgroup label="To confirm">${WHY.yes.map(w => `<option data-ok="1">${w}</option>`).join('')}</optgroup><optgroup label="To reject">${WHY.no.map(w => `<option data-ok="0">${w}</option>`).join('')}</optgroup></select></label><p class="err small" role="alert"></p>
    <div class="actions"><button class="btn dec" data-id="${esc(c.id)}" data-ok="1">Confirm</button><button class="btn alt dec" data-id="${esc(c.id)}" data-ok="0">Reject</button></div></section>`).join('')}</div>` : `<p class="panel">${S.started ? 'Nothing to review right now.' : 'Start a season to see claims.'}</p>`}
  ${closed.length ? `<section class="panel"><h3>Decided</h3>${closed.map(c => row(esc(nameOf(c.animal)) + `<br><span class="small mut">${esc(c.evidence.at(-1))}</span>`, tag(c.status))).join('')}</section>` : ''}
  <p class="small mut">The forecast is not shown here on purpose. A low chance of adoption is not evidence that an adoption did not happen.</p>`;
  main.querySelectorAll('.dec').forEach(b => b.onclick = () => {
    const box = b.closest('section'), o = box.querySelector('.why').selectedOptions[0], ok = b.dataset.ok;
    if (!o.dataset.ok || o.dataset.ok !== ok) { box.querySelector('[role=alert]').textContent = ok === '1' ? 'Choose a reason to confirm.' : 'Choose a reason to reject.'; return; }
    L.decide(S.log, S.season, b.dataset.id, ok === '1', o.textContent); render(); toast(ok === '1' ? 'Confirmed' : 'Rejected. Not billed');
  });
}

const LABEL = { 'pledge.agreed': 'Pledge agreed', 'sponsor.agreed': 'Sponsorship agreed', 'claim.reported': 'Homecoming reported', 'claim.requested': 'Adopter asked to confirm', 'claim.adopter': 'Adopter replied', 'claim.silent': 'No reply in 7 days', 'claim.questioned': 'Supporter questioned it', 'claim.decided': 'Reviewer decided', 'claim.closed': 'Closed, not billed', 'bill.created': 'Bill created', 'payment.failed': 'Payment failed', 'payment.succeeded': 'Payment simulated', 'payment.cancelled': 'Payment cancelled', 'refund.recorded': 'Refund simulated' };
const download = (name, type, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
const cell = v => { v = String(v ?? ''); if (/^[=+@\t\r-]/.test(v) && isNaN(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }; // stops spreadsheet formulas in names
const csv = rows => rows.map(r => r.map(cell).join(',')).join('\n');
function ledgerView() {
  const v = L.verify(S.log), z = L.totals(S.log), list = txs().reverse(), when = t => new Date(t).toLocaleString();
  main.innerHTML = `<h2>Ledger</h2><p>Every pledge, claim, bill, payment and refund. Records are added, never edited.</p><p class="sim">${L.NOTICE}</p>
  <div class="two"><section class="panel"><h3>All seasons</h3>${row('Billed', sen(z.pledged))}${row('Collected (simulated)', sen(z.collected))}${row('Refunded', sen(z.refunded))}${row('Payment fees', sen(z.fees))}${row('Owed to rescuers', sen(z.rescuers))}${row('Owed to PetFinder.my', sen(z.platform))}${row('Actually paid out', sen(z.paidOut))}</section>
  <section class="panel"><h3>Has anything been changed?</h3><p id="chk">${v.ok ? `No. All ${v.events} records are intact.` : `<span class="err">Yes. Record ${v.at} does not match.</span>`}</p><p class="small mut">Each record is locked to the one before it. This demo keeps records in your browser. A live version must keep them on a server with a secret key.</p>
    <div class="actions"><button class="btn alt" id="tam" ${S.log.length > 1 ? '' : 'disabled'}>Test it on a copy</button><button class="btn alt" id="csv" ${list.length ? '' : 'disabled'}>Download CSV</button><button class="btn alt" id="json" ${S.log.length ? '' : 'disabled'}>Download full history</button></div></section></div>
  ${list.length ? list.map(t => `<section class="panel"><h3>${esc(t.id)} ${tag(t.payment)}</h3><p class="small mut">${t.kind === 'sponsor' ? `Sponsor: ${esc(t.payer)}` : 'Supporter: you'}. Season ${esc(t.season)}. ${esc(when(t.created))}${t.reference ? `. Reference ${esc(t.reference)}` : ''}</p><div class="two"><div>${maths(t)}${t.refunded ? row('Refunded', sen(t.refunded)) : ''}${t.absorbed ? row('Fee absorbed by PetFinder.my', sen(t.absorbed)) : ''}</div>
    <div>${t.claims.length ? `<p class="small"><b>Share for each rescuer</b></p>${t.claims.map(c => row(`Rescuer of ${esc(nameOf(c.split(':')[1]))}`, sen(t.perClaim[c]))).join('')}` : '<p class="small">No confirmed homecomings on this bill.</p>'}
    ${t.collected && t.claims.length ? `<details><summary>Refund a false homecoming</summary><label>Animal<select class="rf">${t.claims.map(c => `<option value="${esc(c)}">${esc(nameOf(c.split(':')[1]))}</option>`).join('')}</select></label><div class="actions"><button class="btn alt rfb" data-id="${esc(t.id)}">Simulate refund</button></div></details>` : ''}</div></div>
    <details><summary>History</summary><div class="scroll"><table><tr><th>What happened</th><th>By</th><th>When</th><th>Code</th></tr>${[...S.log.filter(e => e.data.season === t.season && !e.data.tx && (t.kind === 'sponsor' ? e.type !== 'pledge.agreed' : e.type !== 'sponsor.agreed' && (!e.data.claim || L.claims(S.log, t.season).find(c => c.id === e.data.claim && S.log.find(x => x.key === t.season + ':pledge').data.animals.includes(c.animal))))), ...t.history].map(e => `<tr><td>${LABEL[e.type]}${e.data.claim ? `: ${esc(nameOf(e.data.claim.split(':')[1]))}` : ''}</td><td>${esc(e.actor)}</td><td>${esc(when(e.at))}</td><td class="mono">${esc(e.hash.slice(0, 8))}</td></tr>`).join('')}</table></div></details></section>`).join('') : '<p class="panel">No bills yet. Finish a season to see one.</p>'}`;
  $('#tam').onclick = () => { const c = structuredClone(S.log), i = c.length >> 1; c[i].data = { ...c[i].data, day: 99 }; const x = L.verify(c); $('#chk').innerHTML = `We changed record ${i + 1} on a copy. The check found it at record ${x.at}. Your real records are untouched.`; };
  $('#json').onclick = () => download('homecoming-history.json', 'application/json', JSON.stringify({ notice: L.NOTICE, events: S.log }, null, 1));
  $('#csv').onclick = () => download('homecoming-ledger.csv', 'text/csv', csv([['Notice', L.NOTICE], ['Transaction', 'Payer', 'Season', 'Created', 'Confirmed', 'Per homecoming', 'Gross', 'Cap', 'Capped', 'Fee', 'Net', 'Rescuers', 'PetFinder.my', 'Refunded', 'Payment', 'Reference'], ...list.map(t => [t.id, t.payer, t.season, t.created, t.confirmed, ...[t.pledge, t.confirmed * t.pledge, t.cap, t.kept, t.fee, t.net, t.rescuers, t.platform, t.refunded].map(x => (x / 100).toFixed(2)), simulated(t.payment), t.reference])]));
  main.querySelectorAll('.rfb').forEach(b => b.onclick = () => { const e = L.reverse(S.log, b.dataset.id, b.closest('details').querySelector('.rf').value, 'Homecoming found to be false'); render(); toast(e && e.data.amount ? `Refund of ${sen(e.data.amount)} simulated` : 'Removed. Your cap still applies, so the bill is unchanged'); });
}

const YES = [[1, 'Yes'], [2, 'No'], [3, 'Not sure']];
const FIELDS = [
  ['name', 'Name', 'text'], ['Type', 'Animal', [[1, 'Dog'], [2, 'Cat']]], ['Age', 'Age in months', 0, 255, 3], ['Breed1', 'Breed', 'breed'],
  ['Gender', 'Sex', [[1, 'Male'], [2, 'Female']]], ['Color1', 'Main colour', 'color'], ['Color2', 'Second colour', 'color2'],
  ['MaturitySize', 'Adult size', [[2, 'Medium'], [1, 'Small'], [3, 'Large'], [4, 'Extra large']]], ['FurLength', 'Fur', [[1, 'Short'], [2, 'Medium'], [3, 'Long']]],
  ['Vaccinated', 'Vaccinated', YES], ['Dewormed', 'Dewormed', YES], ['Sterilized', 'Sterilised', YES], ['Health', 'Health', [[1, 'Healthy'], [2, 'Minor injury'], [3, 'Serious injury']]],
  ['Fee', 'Adoption fee (RM)', 0, 3000, 0], ['State', 'State', 'state'], ['PhotoAmt', 'Photos', 0, 30, 1], ['desc_len', 'Description length (characters)', 0, 6000, 80], ['waited', 'Days already waiting', 0, 3650, 0]];
let draft = null;
function listView() {
  const opts = a => a.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
  const ctl = ([k, l, a, max, def]) => `<label>${l}${a === 'text' ? `<input name="${k}" maxlength="24" required>` : typeof a === 'number' ? `<input name="${k}" type="number" min="${a}" max="${max}" step="1" value="${def}" required>` : `<select name="${k}">${a === 'breed' ? '' : opts(a === 'color' ? Object.entries(words.colors) : a === 'color2' ? [[0, 'None'], ...Object.entries(words.colors)] : a === 'state' ? Object.entries(words.states) : a)}</select>`}</label>`;
  main.innerHTML = `<h2>List an animal</h2><p>For rescuers. See the chance of a home within 30 days, then add the animal to the league.</p>
  <div class="cols"><form class="panel" id="f"><div class="form">${FIELDS.map(ctl).join('')}</div><p class="err small" id="err" role="alert"></p><div class="actions"><button class="btn">Add to league</button></div></form><aside class="side"><div class="panel" id="out" aria-live="polite"></div></aside></div>`;
  const f = $('#f'), breeds = () => { const t = +f.Type.value; f.Breed1.innerHTML = opts([[t === 1 ? 307 : 266, t === 1 ? 'Mixed breed' : 'Domestic short hair'], ...words.breeds.filter(b => b[1] === t && b[0] !== 307 && b[0] !== 266).map(b => [b[0], b[2]])]); };
  breeds(); f.State.value = '41326';
  if (draft) { for (const k in draft) if (f[k]) f[k].value = draft[k]; breeds(); f.Breed1.value = draft.Breed1; }
  const vec = o => M.features.map(k => k === 'Quantity' ? 1 : k === 'has_name' ? 1 : +(o[k] ?? 0));
  const upd = () => {
    const o = draft = Object.fromEntries(new FormData(f)), bad = FIELDS.filter(a => typeof a[2] === 'number' && !f[a[0]].checkValidity());
    if (bad.length) { $('#out').innerHTML = `<p class="err">Check: ${bad.map(b => b[1].toLowerCase()).join(', ')}.</p>`; return; }
    const chance = q => E.homeIn30(E.predict(M, vec(q)), +o.waited), now = chance(o);
    const ideas = [+o.PhotoAmt < 5 && ['5 photos', { PhotoAmt: 5 }], +o.desc_len < 400 && ['a 400-character description', { desc_len: 400 }], +o.Fee > 0 && ['no adoption fee', { Fee: 0 }]].filter(Boolean).map(([t, c]) => [t, chance({ ...o, ...c })]).filter(v => v[1] - now >= .01).sort((a, b) => b[1] - a[1]);
    $('#out').innerHTML = `<p class="mut small">Chance of a home in 30 days</p><div class="big">${pct(now)}</div><p>Worth ${E.points(now)} points in the league.</p>${ideas.length ? `<h3>Similar listings with…</h3>${ideas.map(([t, v]) => `<div class="row"><span>${t}</span><b>${pct(v)}</b></div>`).join('')}<p class="small mut">Patterns in past listings, not a promise.</p>` : ''}${+o.waited > 60 ? '<p class="small mut">Records stop at 90 days, so this is a rough guess for long waits.</p>' : ''}`;
  };
  f.oninput = e => { if (e.target.name === 'Type') breeds(); upd(); }; upd();
  f.onsubmit = e => {
    e.preventDefault(); const o = Object.fromEntries(new FormData(f)), name = o.name.trim();
    if (!name) { $('#err').textContent = 'Enter a name.'; return f.name.focus?.(); }
    if (S.started) { $('#err').textContent = 'Finish the current season before adding an animal.'; return; }
    if (S.added.length >= 20) { $('#err').textContent = 'This demo holds 20 added animals.'; return; }
    const x = vec(o); if (S.added.some(a => a.name.toLowerCase() === name.toLowerCase() && a.x.join() === x.join())) { $('#err').textContent = 'This animal is already in the league.'; return; }
    const p = E.homeIn30(E.predict(M, x), +o.waited), r = Math.random;
    S.added.push({ name, x, waited: +o.waited, speed: r() < p ? 2 : 4 }); draft = null; toast(`${name} joined the league`); go('squad');
  };
}

let quote = { name: '', rate: 10, budget: 300 };
function sponsorView() {
  if (S.sponsor && !quote.name) quote = { ...S.sponsor };
  const probs = pets().map(p => p.prob), lg = metrics.league, n = probs.length;
  main.innerHTML = `<h2>Sponsor a whole league</h2><p>For brands. Give a fixed amount for each confirmed homecoming, up to a budget you set. You see the likely cost first and get a report at the end. No real brand has signed up.</p>
  <div class="two"><form class="panel" id="sf"><label>Brand name<input name="name" maxlength="30" required value="${esc(quote.name)}"></label><div class="form" style="margin-top:12px"><label>Per homecoming (RM)<input type="number" name="rate" min="1" max="1000" step="1" required value="${quote.rate}"></label><label>Budget (RM)<input type="number" name="budget" min="1" max="1000000" step="1" required value="${quote.budget}"></label></div>
    <p class="err small" id="serr" role="alert">${S.started ? 'You can change sponsorship after this season.' : ''}</p><div class="actions"><button class="btn" ${S.started ? 'disabled' : ''}>${S.sponsor ? 'Update sponsorship' : 'Sponsor this league'} (simulated)</button>${S.sponsor && !S.started ? '<button type="button" class="btn alt" id="stop">Remove</button>' : ''}</div></form>
  <section class="panel"><div id="so" aria-live="polite"></div><p class="small mut">Tested on held-out leagues of ${lg.size}: ${lg.expected.toFixed(1)} homecomings forecast, ${lg.actual.toFixed(1)} actual. The real count fell in this range ${pct(lg.coverage)} of the time.</p></section></div>`;
  const rep = txs().filter(t => t.kind === 'sponsor').at(-1);
  if (rep) { main.insertAdjacentHTML('beforeend', `<section class="panel"><h3>Latest report for ${esc(rep.payer)}</h3><p class="sim">${L.NOTICE}</p>${row('Animals in the league', S.log.find(e => e.key === rep.season + ':sponsor').data.animals)}${row('Confirmed homecomings', rep.confirmed)}${row('Contribution', sen(rep.kept))}${row('Budget', sen(rep.cap))}${row('Cost per confirmed homecoming', rep.confirmed ? sen(Math.round(rep.kept / rep.confirmed)) : 'None')}${row('To rescuers', sen(rep.rescuers))}${row('To PetFinder.my', sen(rep.platform))}<div class="actions"><button class="btn alt" id="srep">Download report</button></div></section>`); $('#srep').onclick = () => download('sponsor-report.csv', 'text/csv', csv([['Notice', L.NOTICE], ['Sponsor', rep.payer], ['Season', rep.season], ['Confirmed homecomings', rep.confirmed], ['Contribution (RM)', rep.kept / 100], ['Budget (RM)', rep.cap / 100], [], ['Animal', 'Adopter or reviewer evidence'], ...L.claims(S.log, rep.season).filter(c => rep.claims.includes(c.id)).map(c => [nameOf(c.animal), c.evidence.at(-1)])])); }
  const f = $('#sf'), calc = () => {
    const rate = +f.rate.value, budget = +f.budget.value; if (!f.rate.checkValidity() || !f.budget.checkValidity()) { $('#so').innerHTML = '<p class="err">Enter whole amounts of at least RM1.</p>'; return; }
    quote = { name: f.name.value, rate, budget }; const q = E.forecast(probs, rate, budget);
    $('#so').innerHTML = `<p class="mut small">Likely cost this season</p><div class="big">${rm(Math.round(q.bill))}</div><p class="small">Between ${rm(q.billLow)} and ${rm(q.billHigh)}. Never more than ${rm(budget)}.</p><p>${q.low} to ${q.high} of ${n} animals are likely to go home within 30 days.</p>${rate * q.high > budget ? `<p class="small">Your budget may run out. ${rm(rate * q.high)} would cover the likely range.</p>` : ''}`;
  };
  f.oninput = calc; calc(); const stop = $('#stop'); if (stop) stop.onclick = () => { S.sponsor = null; render(); };
  f.onsubmit = e => { e.preventDefault(); const name = quote.name.trim(); if (!name) { $('#serr').textContent = 'Enter a brand name.'; return; } S.sponsor = { ...quote, name }; render(); toast(`${name} is sponsoring this league`); };
}

const CASES = { Cautious: { join: .5, paid: 60, refund: 5, sponsor: 0 }, Base: { join: 1.6, paid: 80, refund: 2, sponsor: 0 }, Hopeful: { join: 5, paid: 90, refund: 1, sponsor: 10 } };
const econ = { users: 1000, pledge: 5, cap: 30, fee: 1, hosting: 25, reviewShare: 25, reviewMin: 10, supportMin: 3, wage: 20, payoutFee: 1, ...CASES.Base };
function numbersView() {
  const sq = metrics.squad, fr = metrics.fraud, pt = metrics.points, money = v => (Math.round(v) < 0 ? '-' : '') + 'RM' + Math.abs(Math.round(v)).toLocaleString();
  const args = c => { const o = { ...econ, ...c }; return { ...o, join: o.join / 100, paid: o.paid / 100, refund: o.refund / 100, reviewShare: o.reviewShare / 100, meanProb: sq.expected / SIZE, squad: SIZE, perLeague: metrics.league.expected }; };
  const run = c => E.economics(args(c));
  const inp = (k, l, max, step) => `<label>${l}<input type="number" name="${k}" min="0" max="${max}" step="${step}" value="${econ[k]}"></label>`;
  main.innerHTML = `<h2>What it raises and how well it works</h2><div class="two">
  <section class="panel"><h3>Monthly funds</h3><form id="e" class="form">${inp('users', 'Active users', 1e6, 1)}${inp('join', 'Join a season (%)', 100, .1)}${inp('paid', 'Bills actually paid (%)', 100, 1)}${inp('refund', 'Refunded (%)', 100, 1)}${inp('pledge', 'Pledge (RM)', 100, 1)}${inp('cap', 'Cap (RM)', 1000, 1)}${inp('sponsor', 'Sponsor, per homecoming (RM)', 1000, 1)}${inp('fee', 'Payment fee (RM)', 20, .1)}${inp('hosting', 'Hosting and records (RM)', 1e5, 1)}${inp('reviewShare', 'Claims needing review (%)', 100, 1)}${inp('reviewMin', 'Minutes per review', 240, 1)}${inp('supportMin', 'Help per supporter (minutes)', 240, 1)}${inp('wage', 'Staff cost per hour (RM)', 500, 1)}${inp('payoutFee', 'Fee per payout (RM)', 20, .1)}</form><div id="eo" style="margin-top:12px" aria-live="polite"></div></section>
  <div><section class="panel"><h3>Three scenarios</h3><div class="scroll"><table id="sc"></table></div><p class="small mut" style="margin-top:8px">Nothing here is real income. The join, payment, refund and staff figures are assumptions. The base join rate borrows a reported benchmark for nonprofit websites (1.6% of visitors give, M+R Benchmarks 2026), which does not prove people would join this. The homecoming rate comes from the model.</p></section>
  <section class="panel"><h3>What matters most</h3><p class="small">Monthly money to rescuers if one assumption is halved or doubled.</p><div class="scroll"><table id="se"></table></div></section></div>
  <section class="panel"><h3>Tested on ${metrics.n_test.toLocaleString()} animals from ${metrics.rescuers_test} unseen rescuers</h3>
    <div class="row"><span>Homecomings in a squad of 8, forecast</span><b>${sq.expected.toFixed(2)}</b></div><div class="row"><span>Homecomings in a squad of 8, actual</span><b>${sq.actual.toFixed(2)}</b></div><div class="row"><span>Typical miss per squad</span><b>${sq.mae.toFixed(1)}</b></div>
    <div class="row"><span>Actual count inside the likely range</span><b>${pct(sq.coverage)}</b></div><div class="row"><span>Ranking score (AUC, 0.5 is chance)</span><b>${metrics.auc.toFixed(2)}</b></div>
    <p class="small mut" style="margin-top:8px">One animal's result is hard to predict. The likely range is wide, about ${Math.round(sq.width)} homecomings from low to high, and the forecast runs slightly high.</p></section>
  <section class="panel"><h3>Average points per pick</h3><div class="scroll"><table><tr><th>Picks</th><th>Same points for all</th><th>League points</th></tr>${[['favourites', 'Quickest to go home'], ['long_shots', 'Longest to wait'], ['young', 'Up to 2 months old'], ['older', 'Over 1 year old'], ['dogs', 'Dogs'], ['cats', 'Cats']].map(([k, n]) => `<tr><td>${n}</td><td>${pt[k].flat.toFixed(1)}</td><td>${pt[k].model.toFixed(1)}</td></tr>`).join('')}</table></div><p class="small mut" style="margin-top:8px">Without league points, picks that wait longest score ${pct(1 - pt.long_shots.flat / pt.favourites.flat)} less than the quickest. With them, ${pct(1 - pt.long_shots.model / pt.favourites.model)} less. Cats keep a small edge over dogs.</p></section>
  <section class="panel"><h3>False homecoming check</h3><p class="small">Try it: a rescuer has 12 animals, each with a 50% chance of a home in 30 days.</p><label>Claimed homecomings: <b id="cn">6</b><input type="range" id="claim" min="0" max="12" value="6"></label><p id="co" aria-live="polite"></p>
    <p class="small mut">Tested by adding made-up claims to real records. It caught ${pct(fr.recall_100)} of rescuers who faked every homecoming and ${pct(fr.recall_50)} who faked half, and wrongly flagged ${pct(fr.false_alarm)} of honest ones. If 1 in 20 rescuers cheated on everything, only ${pct(fr.precision_if_5pct_fake_all)} of flags would be real cheats. So a flag only asks a person to look. It never punishes a rescuer.</p></section></div>`;
  const calc = () => {
    const r = run({}), be = E.breakEvenUsers(args({}));
    $('#eo').innerHTML = row('Pledged', money(r.pledged)) + row('Collected from supporters', money(r.collected)) + row('From a sponsor', money(r.sponsored)) + row('Payment fees', money(-r.fees)) + row('Refunds', money(-r.refunds)) + `<div class="row"><span>To rescuers, 85%</span><b class="big">${money(r.rescuers)}</b></div>` + row('PetFinder.my share, 15%', money(r.share)) + row('Hosting and records', money(-r.costs.hosting)) + row('Reviewing claims', money(-r.costs.review)) + row('Helping supporters', money(-r.costs.support)) + row('Sending payouts', money(-r.costs.payouts)) + row('Left for PetFinder.my', money(r.platform)) + row('Users needed to cover running costs', isFinite(be) ? be.toLocaleString() : 'Never, at these figures');
    const c = Object.entries(CASES).map(([n, v]) => [n, v, run(v), E.breakEvenUsers(args(v))]), line = (l, f) => `<tr><td>${l}</td>${c.map(x => `<td>${f(x[2], x[1], x[3])}</td>`).join('')}</tr>`;
    $('#sc').innerHTML = `<tr><th>Per ${econ.users.toLocaleString()} users a month</th>${c.map(x => `<th>${x[0]}</th>`).join('')}</tr>` + line('Join', (r, v) => v.join + '%') + line('Bills paid', (r, v) => v.paid + '%') + line('Refunded', (r, v) => v.refund + '%') + line('Sponsor, per homecoming', (r, v) => v.sponsor ? rm(v.sponsor) : 'None') + line('Pledged by supporters', r => money(r.pledged)) + line('Collected, with sponsor', r => money(r.collected + r.sponsored)) + line('Fees and refunds', r => money(r.fees + r.refunds)) + line('To rescuers', r => money(r.rescuers)) + line('PetFinder.my share', r => money(r.share)) + line('Running costs', r => money(r.running)) + line('Left for PetFinder.my', r => money(r.platform)) + line('Users to cover costs', (r, v, b) => isFinite(b) ? b.toLocaleString() : 'Never');
    $('#se').innerHTML = `<tr><th>Assumption</th><th>Halved</th><th>Doubled</th></tr>` + [['join', 'Join rate', 100], ['paid', 'Bills paid', 100], ['pledge', 'Pledge, same cap', 1e9], ['fee', 'Payment fee', 1e9], ['refund', 'Refunds', 100]].map(([k, l, m]) => `<tr><td>${l}</td>${[.5, 2].map(f => `<td>${money(run({ [k]: Math.min(m, econ[k] * f) }).rescuers)}</td>`).join('')}</tr>`).join('');
  };
  $('#e').oninput = e => { const i = e.target; if (i.value !== '' && i.checkValidity()) { econ[i.name] = +i.value; calc(); } }; $('#e').onsubmit = e => e.preventDefault(); calc();
  const chk = () => { const n = +$('#claim').value, z = E.excess(new Array(12).fill(.5), n); $('#cn').textContent = n; $('#co').textContent = z > fr.threshold ? 'Held for review: far more than expected.' : 'Within the normal range.'; }; $('#claim').oninput = chk; chk();
}

function render() { save(); draw(); }
function draw() { document.querySelectorAll('nav button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); const n = open().length; $('nav [data-tab=review]').innerHTML = 'Review' + (n ? `<span class="badge">${n}</span>` : ''); ({ squad: squadView, season: seasonView, review: reviewView, ledger: ledgerView, list: listView, sponsor: sponsorView, numbers: numbersView })[tab](); }
function go(t) { tab = t; if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t); render(); scrollTo(0, 0); main.focus({ preventScroll: true }); }
document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.tab));
// Another tab changed the game: take its records so the two never bill separately.
window.addEventListener('storage', e => { if (e.key !== KEY || !e.newValue || !leagues) return; try { S = { ...fresh(), ...JSON.parse(e.newValue) }; } catch { return; } $('#dlg').close(); loadLeague(); draw(); });
try {
  const get = f => fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  let season; [M, words, metrics, season] = await Promise.all(['model.json', 'labels.json', 'metrics.json', 'season.json'].map(get));
  leagues = season.leagues; loadLeague();
  const ids = new Set([...base.map(p => p.id), ...S.added.map((_, i) => 'a' + i)]); S.squad = S.squad.filter(i => ids.has(i));
  if (S.started && (S.squad.length !== SIZE || !S.season)) S.started = false;
  const h = location.hash.slice(1); tab = ['squad', 'season', 'review', 'ledger', 'list', 'sponsor', 'numbers'].includes(h) ? h : 'squad'; render();
} catch (e) { main.innerHTML = '<h2>The league could not load</h2><p>Check your connection and reload the page.</p>'; console.error(e); }
