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

const vm = require('vm'), fs = require('fs');
const CODE = fs.readFileSync(require('path').join(__dirname, '../../backend/Code.gs'), 'utf8') + '\n;this.__doPost = doPost;';
function newScript(masterkey) {  // une instance Apps Script indépendante = un salon réel (vrai Code.gs, services Google simulés)
  const props = { masterkey }, cache = {}, sheets = {};
  const mkSheet = (name) => { let rows = []; const sh = { appendRow: r => rows.push(r), setFrozenRows() {}, getRange: () => ({ setFontWeight() {}, setValues: v => { rows[0] = v[0]; }, clearContent() {} }),
    getDataRange: () => ({ getValues: () => rows.length ? rows : [[]] }), getLastColumn: () => (rows[0] || []).length, getLastRow: () => rows.length }; return sh; };
  const ctx = { console, Date, JSON, Math, String, Number, Array, Object, RegExp, parseInt, isNaN, Error,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Session: { getScriptTimeZone: () => 'Africa/Casablanca', getEffectiveUser: () => ({ getEmail: () => 'x@y.z' }) },
    Utilities: { formatDate: (d, tz, f) => { const p = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d); return f === 'yyyy-MM-dd' ? p.slice(0, 10) : f === 'HH:mm' ? p.slice(11, 16) : p.slice(0, 16); }, getUuid: () => require('crypto').randomUUID() },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ t, setMimeType() { return this; }, getContent() { return t; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = mkSheet(n)) }) },
    MailApp: { sendEmail() {}, getRemainingDailyQuota: () => 0 }, UrlFetchApp: { fetch: () => ({ getContentText: () => '{}' }) } };
  ctx.this = ctx; vm.createContext(ctx); vm.runInContext(CODE.replace('this.__doPost', 'globalThis.__doPost'), ctx); return { post: b => JSON.parse(ctx.__doPost({ postData: { contents: JSON.stringify(b) } }).getContent()), props };
}
const SCRIPTS = {};   // url -> instance
const CALLS = [];
global.fetch = async (url, o) => {
  if (store[url]) return { ok: true, arrayBuffer: async () => store[url] };
  if (String(url).startsWith('https://script.test/')) { const S = SCRIPTS[url]; if (!S) return { ok: false, json: async () => ({}) }; const b = JSON.parse(o.body); CALLS.push(b.op); return { ok: true, json: async () => S.post(b) }; }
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
const hours = [1,2,3,4,5,6,7].map(i => ({ on: i < 7, a: '09:00', b: '20:00' }));
let phn = 0; const intakeB = (o) => Object.assign({ op: 'intake', salon: 'Salon ' + (++phn), owner: 'Owner', tel: '0611' + String(100000 + phn * 7).slice(-6), ville: 'Rabat', addr: 'Rue ' + phn, services: [{ n: 'Coupe', p: 50, d: 30 }], team: [], hours }, o);
const pdata = (tel, pin) => call({ op: 'p_data', tel, pin });
const pgen = (tel, pin, nonce) => call({ op: 'p_gen', tel, pin, nonce });
async function mkSalon(nom, tel, pin, opts) { // client existant payé + site
  const r = await O({ op: 'save', data: { nom, telephone: tel, admin_pin: pin, api_url: 'https://script.test/' + nom, site_url: opts && opts.nosite ? '' : 'https://' + nom + '.vercel.app', prix_dh: 500 } });
  const id = r.client.id; if (!(opts && opts.unpaid)) { await O({ op: 'remote', id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'init-' + id }); } else await O({ op: 'remote', id, rop: 'ping' });
  return id;
}
async function qualify(clientId, newTok, tel, opts) { // inscrit un nouveau client avec le token, le fait payer et activer
  const r = await call(intakeB({ ref: newTok, tel }));
  return r;
}

async function mkReal(nom, tel, pin, o) { // salon réel : crée la fiche Hub, déploie son Code.gs (masterkey = clé du Hub), l'active
  const r = await O({ op: 'save', data: { nom, telephone: tel, admin_pin: pin, api_url: 'https://script.test/' + nom, site_url: o && o.nosite ? '' : 'https://' + nom + '.vercel.app', prix_dh: 500 } });
  const c = r.client; const full = (await O({ op: 'list' })).clients.find(x => x.id === c.id); const key = full.master_key;
  SCRIPTS['https://script.test/' + nom] = newScript(key); return { id: c.id, key, S: SCRIPTS['https://script.test/' + nom] };
}
(async () => {
  await call({ op: 'setup', pin: '1234' });
  console.log('— Intégration réelle (vrai backend/Code.gs exécuté, Hub réel, Blob simulé)');
  const A = await mkReal('RealA', '0600000101', '101010');
  let r = await O({ op: 'remote', id: A.id, rop: 'ping' }); ok('Hub ↔ Code.gs réel : ping', r.ok !== false && !r.error, r);
  r = await O({ op: 'remote', id: A.id, rop: 'settrial', days: 10 }); r = await O({ op: 'list' }); let ca = r.clients.find(x => x.id === A.id);
  ok('statut "essai" lu depuis le vrai Code.gs', ca.statut === 'essai', ca.statut);
  PINMAP['101010'] = (await O({ op: 'pa_act', act: 'pin_issue', client_id: A.id })).issued.pin;
  r = await call({ op: 'p_login', tel: '0600000101', pin: '101010' }); ok('salon en essai non éligible', r.error === 'noteligible', r);
  await O({ op: 'remote', id: A.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'real-a' });
  ca = (await O({ op: 'list' })).clients.find(x => x.id === A.id); ok('"paid" → vrai Code.gs → statut paye', ca.statut === 'paye', ca.statut);
  r = await call({ op: 'p_login', tel: '0600000101', pin: '101010' }); ok('payé + site actif = éligible (code provisoire → changement exigé)', r.ok && r.me.eligible && r.must_change, r);
  r = await call({ op: 'p_pin_change', tel: '0600000101', pin: PINMAP['101010'], new_pin: '48205937' }); PINMAP['101010'] = '48205937'; ok('code personnel choisi', r.ok, r);
  console.log('— Parcours complet : lien → inscription → éligibilité → paiement complet → activation → commission');
  const T = (await pgen('0600000101', '101010', 'r1')).token; ok('lien généré (éligibilité vérifiée en direct auprès du vrai Code.gs)', !!T);
  r = await call({ op: 'p_check', token: T }); ok('visite du lien', r.valid, r);
  r = await call(intakeB({ ref: T, tel: '0655100001' })); ok('inscription du filleul', r.ok && r.ref === 'ok', r);
  const F = (await O({ op: 'list' })).clients.find(x => x.telephone === '0655100001');
  SCRIPTS['https://script.test/RealF'] = newScript(F.master_key);
  await O({ op: 'save', data: { id: F.id, api_url: 'https://script.test/RealF' } });
  await O({ op: 'remote', id: F.id, rop: 'settrial', days: 14 });
  let d = await pdata('0600000101', '101010'); ok('inscription seule = 0 DH', d.wallet.available === 0 && d.stats.qualified === 0, d.wallet);
  await O({ op: 'remote', id: F.id, rop: 'paid', montant: 200, ptype: 'setup', pid: 'f-1' });
  d = await pdata('0600000101', '101010'); ok('paiement partiel (200/500) = 0 DH', d.wallet.available === 0, d.wallet);
  await O({ op: 'remote', id: F.id, rop: 'paid', montant: 300, ptype: 'setup', pid: 'f-2' });
  d = await pdata('0600000101', '101010'); ok('payé en entier mais site pas encore activé = 0 DH', d.wallet.available === 0, d.wallet);
  await O({ op: 'save', data: { id: F.id, site_url: 'https://realf.vercel.app' } });
  d = await pdata('0600000101', '101010'); ok('paiement complet + activation du site = 100 DH', d.wallet.available === 100 && d.stats.qualified === 1, d.wallet);
  r = await O({ op: 'checkall' }); d = await pdata('0600000101', '101010'); ok('sweep/checkall rejoué : pas de 2e commission', d.wallet.available === 100, d.wallet);
  console.log('— Salon payé mais BLOQUÉ côté Code.gs');
  await O({ op: 'remote', id: A.id, rop: 'block' }); await O({ op: 'checkall' });
  const info = A.S.post({ action: 'master', key: A.key, op: 'info' }); ok('Code.gs réel : paid=true ET blocked=true', info.paid === true && info.blocked === true, info);
  OFF += 5000; r = await pgen('0600000101', '101010', 'r2'); ok('salon payé mais bloqué : génération refusée', !r.ok && r.error === 'noteligible', r);
  d = await pdata('0600000101', '101010'); ok('parrainage déjà qualifié conservé malgré le blocage', d.wallet.available === 100, d.wallet);
  await O({ op: 'remote', id: A.id, rop: 'unblock' }); OFF += 5000; r = await pgen('0600000101', '101010', 'r3'); ok('après déblocage : génération de nouveau possible', r.ok, r);
  console.log('— Abonnement expiré côté Code.gs : références enregistrées avant restent valides');
  const T2 = r.token; await call(intakeB({ ref: T2, tel: '0655100002' }));
  await O({ op: 'remote', id: A.id, rop: 'settrial', end: '2020-01-01' }); await O({ op: 'checkall' });
  ca = (await O({ op: 'list' })).clients.find(x => x.id === A.id); ok('expire lu depuis Code.gs', ca.statut === 'expire', ca.statut);
  OFF += 5000; r = await pgen('0600000101', '101010', 'r4'); ok('expiré : plus de nouveau lien', r.error === 'noteligible', r);
  const F2 = (await O({ op: 'list' })).clients.find(x => x.telephone === '0655100002'); SCRIPTS['https://script.test/RealF2'] = newScript(F2.master_key);
  await O({ op: 'save', data: { id: F2.id, api_url: 'https://script.test/RealF2', site_url: 'https://realf2.vercel.app' } });
  await O({ op: 'remote', id: F2.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'f2-1' }); d = await pdata('0600000101', '101010');
  ok('filleul inscrit avant expiration qualifie encore : 200 DH', d.wallet.available === 200, d.wallet);
  console.log('— Remboursement lié au paiement réel');
  const ov = await O({ op: 'pa_overview' }); const rf = ov.refs.find(x => x.client_id === F.id); const pay = rf.pays.find(p => p.montant === 300);
  r = await O({ op: 'pa_act', act: 'refund', id: rf.id, pay_id: pay.id, amount: 300, reference: 'REAL-RMB-1', reason: 'annulation' }); ok('remboursement 300 DH lié au paiement f-2 → commission annulée', r.ok && r.stats.reversals === 1, r);
  r = await O({ op: 'pa_act', act: 'refund', id: rf.id, pay_id: pay.id, amount: 300, reference: 'REAL-RMB-1' }); ok('rejeu = pas de double reversal', r.ok && r.stats.reversals === 1, r);
  d = await pdata('0600000101', '101010'); ok('solde 100 DH après reversal', d.wallet.available === 100, d.wallet);
  console.log('— Mauvaise clé / salon injoignable');
  SCRIPTS['https://script.test/RealA'].props.masterkey = 'autre'; r = await O({ op: 'remote', id: A.id, rop: 'ping' }); ok('clé refusée par le vrai Code.gs → erreur propre', r.error || r.ok === false, r);
  console.log(`\n${pass} OK, ${fail} FAIL`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
