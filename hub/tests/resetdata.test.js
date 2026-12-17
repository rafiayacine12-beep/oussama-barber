const Module = require('module'); const orig = Module._load;
let store = {}; let n = 0; const names = new Set();
Module._load = function (req, ...a) {
  if (req === '@vercel/blob') return {
    put: async (name, body) => { if (names.has(name)) throw new Error('This blob already exists'); await new Promise(r => setTimeout(r, Math.random() * 15)); if (names.has(name)) throw new Error('This blob already exists'); names.add(name); const url = 'https://blob.test/' + name + '-' + (++n); store[url] = body; return { url }; },
    list: async ({ prefix }) => ({ blobs: Object.keys(store).filter(u => u.includes(prefix)).map(u => ({ pathname: u.replace('https://blob.test/', '').replace(/-\d+$/, ''), url: u })) }),
    del: async () => {} };
  if (req === 'web-push') throw new Error('no');
  return orig.call(this, req, ...a);
};
const APPS = {};
global.fetch = async (url, o) => {
  if (store[url]) return { ok: true, arrayBuffer: async () => store[url] };
  if (String(url).startsWith('https://script.test/')) { const A = APPS[url] = APPS[url] || { paid: false, trial: { expired: false, days: 5, end: '2030-01-01' } }; const b = JSON.parse(o.body);
    if (b.op === 'paid') A.paid = true; if (b.op === 'info') return { ok: true, json: async () => ({ ok: true, salon: 'x', trial: A.paid ? null : A.trial, paid: A.paid, blocked: false, stats: {}, team: [], v: 15 }) };
    if (b.action === 'admin' && b.op === 'login') { const w = global.ADM && global.ADM[url]; return { ok: true, json: async () => (w && String(b.pin) === w ? { ok: true, role: 'owner', barber: '' } : w && String(b.pin) === (global.ADMB || {})[url] ? { ok: true, role: 'barber', barber: 'x' } : { ok: false, error: 'pin' }) }; }
    return { ok: true, json: async () => ({ ok: true }) }; }
  return { ok: false };
};
process.env.BLOB_READ_WRITE_TOKEN = 'tok';
let OFF = 0; const rn = Date.now; Date.now = () => rn() + OFF;
const h = require(require('path').join(__dirname, '../api/hub.js'));
let ipn = 0;
const PINMAP = {};
const call = async (b, ip) => { if (b && String(b.op).startsWith('p_') && PINMAP[b.pin] && b.op !== 'p_pin_change') b = Object.assign({}, b, { pin: PINMAP[b.pin] }); let out; const res = { setHeader() {}, end: x => out = JSON.parse(x), statusCode: 200 }; await h({ method: 'POST', body: b, headers: { 'x-forwarded-for': ip || ('9.9.9.' + (++ipn % 200)) }, query: {} }, res); return out; };
const O = (b) => call(Object.assign({ pin: '1234' }, b), '7.7.7.7');
let pass = 0, fail = 0; const ok = (name, c, extra) => { if (c) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗ FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); } };
(async () => {
  console.log('resetdata');
  await call({ op: 'setup', pin: '1234' });
  await O({ op: 'teamsave', nom: 'Khddam', npin: '5678' });
  await O({ op: 'save', data: { nom: 'Salon A', ville: 'Rabat', telephone: '0611223344' } });
  await O({ op: 'save', data: { nom: 'Salon B', ville: 'Salé', telephone: '0622334455' } });
  let l = await O({ op: 'list' }); ok('2 clients avant', l.clients.length === 2, l.clients.length);
  const id = l.clients[0].id; await O({ op: 'addpay', client_id: id, montant: 500 });
  ok('refus sans confirmation', (await O({ op: 'resetdata' })).ok === false);
  ok('refus pour l\'équipe', (await call({ pin: '5678', op: 'resetdata', confirm: 'ZERO' }, '7.7.7.8')).error === 'forbidden');
  l = await O({ op: 'list' }); ok('rien effacé après refus', l.clients.length === 2 && l.paiements.length === 1);
  const r = await O({ op: 'resetdata', confirm: 'ZERO' });
  ok('reset ok + compteurs', r.ok && r.reset.clients === 2 && r.reset.pays === 1, r);
  l = await O({ op: 'list' }); ok('0 client, 0 paiement', l.clients.length === 0 && l.paiements.length === 0);
  ok('code admin conservé', (await O({ op: 'login' })).ok === true);
  ok('équipe conservée', (await call({ pin: '5678', op: 'login' }, '7.7.7.9')).ok === true);
  ok('copie de sécurité écrite', Object.keys(store).some(u => /hub\/pre-reset-/.test(u)));
  const n = await call({ op: 'intake', salon: 'Salon Z', owner: 'O', tel: '0611999888', ville: 'Rabat', addr: 'Rue 1', services: [{ n: 'Coupe', p: 50, d: 30 }], team: [], hours: [1,2,3,4,5,6,7].map(i => ({ on: i < 7, a: '09:00', b: '20:00' })) }, '8.8.8.8'); ok('le formulaire marche après reset', n.ok === true, n);
  l = await O({ op: 'list' }); ok('nouveau client reçu', l.clients.length === 1);
  console.log(pass + ' OK, ' + fail + ' FAIL'); process.exit(fail ? 1 : 0);
})();
