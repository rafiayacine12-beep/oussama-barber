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

const vm = require('vm'), fs = require('fs'), path = require('path'), os = require('os');
const MODE = process.argv.includes('--real') ? 'real' : 'sim';
const SECRETS = [];
const STAGE = { urls: [], keys: {}, u: {} };
if (MODE === 'real') {
  // Secrets : fichier LOCAL hors Git, jamais affichés. Chemin par défaut ~/.barber-staging.env (chmod 600) ou BJ_STAGING_ENV.
  const f = process.env.BJ_STAGING_ENV || path.join(os.homedir(), '.barber-staging.env');
  if (!fs.existsSync(f)) { console.error('Fichier de secrets introuvable. Voir hub/tests/staging/README.md'); process.exit(3); }
  if ((fs.statSync(f).mode & 0o077) !== 0) { console.error('Permissions trop larges sur le fichier de secrets : chmod 600'); process.exit(3); }
  const env = {}; fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach(l => { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); });
  if (env.STAGING_CONFIRM !== 'YES-TEST-SALONS') { console.error('STAGING_CONFIRM=YES-TEST-SALONS requis (confirme que ce sont des salons de TEST).'); process.exit(3); }
  for (const k of ['A', 'F1', 'F2']) { const u = env['STAGING_' + k + '_URL'], key = env['STAGING_' + k + '_KEY']; if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u || '') || !key) { console.error('STAGING_' + k + '_URL / _KEY manquant ou invalide'); process.exit(3); } STAGE.u[k] = u; STAGE.keys[k] = key; STAGE.urls.push(u); SECRETS.push(u, key, u.split('/s/')[1].split('/')[0]); }
}
const CODE = fs.readFileSync(require('path').join(__dirname, '../../../backend/Code.gs'), 'utf8') + '\n;this.__doPost = doPost;';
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
const SCRIPTS = {};   // url -> instance (mode sim uniquement)
const CALLS = [];
const realFetch = global.fetch;
// toutes les valeurs sensibles : masquées dans TOUTE sortie console
const mask = x => { let t = typeof x === 'string' ? x : JSON.stringify(x); SECRETS.forEach(v => { if (v) t = t.split(v).join('«masqué»'); }); return t; };
const _log = console.log, _err = console.error; console.log = (...a) => _log(...a.map(mask)); console.error = (...a) => _err(...a.map(mask));
global.fetch = async (url, o) => {
  if (store[url]) return { ok: true, arrayBuffer: async () => store[url] };           // Blob simulé (aucune donnée Vercel de production touchée)
  if (SCRIPTS[url]) { const b = JSON.parse(o.body); return { ok: true, json: async () => SCRIPTS[url].post(b) }; }
  if (MODE === 'real' && STAGE.urls.includes(url)) return realFetch(url, o);          // vrai Apps Script de staging, et SEULEMENT ceux-là
  return { ok: false, json: async () => ({}) };
};
process.env.BLOB_READ_WRITE_TOKEN = 'tok';
let OFF = 0; const rn = Date.now; Date.now = () => rn() + OFF;
const h = require(require('path').join(__dirname, '../../api/hub.js'));
let ipn = 0;
const call = async (b, ip) => { let out; const res = { setHeader() {}, end: x => out = JSON.parse(x), statusCode: 200 }; await h({ method: 'POST', body: b, headers: { 'x-forwarded-for': ip || ('9.9.9.' + (++ipn % 200)) }, query: {} }, res); return out; };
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


const mkdirP = 0;
async function givePin(id, tel, adminPin, want) { const r = await O({ op: 'pa_act', act: 'pin_issue', client_id: id }); const prov = r.issued.pin; SECRETS.push(prov); return prov; }
async function mkSalonStage(slot, nom, tel, pin) { // fiche Hub pointant vers le Apps Script (réel ou simulé) de la case slot
  const url = MODE === 'real' ? STAGE.u[slot] : 'https://script.test/' + nom, key = MODE === 'real' ? STAGE.keys[slot] : require('crypto').randomBytes(16).toString('hex');
  if (MODE !== 'real') { SCRIPTS[url] = newScript(key); SECRETS.push(key); }
  const r = await O({ op: 'save', data: { nom, telephone: tel, admin_pin: pin, api_url: url, master_key: key, site_url: '', prix_dh: 500 } }); return { id: r.client.id, url, key };
}
const snap = {};   // état initial de chaque salon de test (pour le nettoyage)
const direct = (c, b) => MODE === 'real' ? realFetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action: 'master', key: c.key }, b)), redirect: 'follow' }).then(r => r.json()) : Promise.resolve(SCRIPTS[c.url].post(Object.assign({ action: 'master', key: c.key }, b)));
function stageScript(slot, nom) { const url = MODE === 'real' ? STAGE.u[slot] : 'https://script.test/' + nom, key = MODE === 'real' ? STAGE.keys[slot] : require('crypto').randomBytes(16).toString('hex'); if (MODE !== 'real') { SCRIPTS[url] = newScript(key); SECRETS.push(key); } return { url, key }; }
async function remember(slot, c) { const info = await direct(c, { op: 'info' }); if (!info || !info.ok) { console.error('ARRÊT : ' + slot + ' ne répond pas / clé refusée'); process.exit(4); } snap[slot] = { c, info };
  if (MODE === 'real' && !/test|staging/i.test(String(info.salon || ''))) { console.error('ARRÊT : le salon ' + slot + ' ne contient pas TEST/STAGING dans son nom (config.salon.nom). Refus de toucher un salon qui n est pas clairement un salon de test.'); process.exit(4); } }
async function cleanup() { // remet chaque salon de test dans son état de départ via l'API maître ; ne supprime aucune réservation (le test n'en crée pas)
  for (const [slot, s] of Object.entries(snap)) { try { const i = s.info || {}; if (i.paid) await direct(s.c, { op: 'paid' }); else { await direct(s.c, { op: 'settrial', end: (i.trial && i.trial.end) || '2099-12-31' }); if (i.blocked) await direct(s.c, { op: 'block' }); } console.log('  nettoyage ' + slot + ' : état initial restauré'); } catch (e) { console.log('  nettoyage ' + slot + ' : ÉCHEC — à remettre à la main'); } }
}
(async () => {
  console.log('Mode : ' + (MODE === 'real' ? 'GOOGLE APPS SCRIPT RÉEL (staging)' : 'simulation locale (vrai Code.gs dans vm)'));
  await call({ op: 'setup', pin: '1234' });
  try {
  const A = await mkSalonStage('A', 'A', '0600000101', '101010'); await remember('A', Object.assign({}, A));
  const F1 = stageScript('F1', 'F1'); await remember('F1', F1);
  const F2 = stageScript('F2', 'F2'); await remember('F2', F2);
  console.log('— Salon parrain : essai → payé');
  await O({ op: 'remote', id: A.id, rop: 'settrial', days: 10 }); let r = await O({ op: 'remote', id: A.id, rop: 'info' });
  let ca = (await O({ op: 'list' })).clients.find(x => x.id === A.id); ok('statut "essai" lu depuis Apps Script', ca.statut === 'essai', ca.statut);
  const prov = await givePin(A.id, '0600000101', '101010');
  r = await call({ op: 'p_login', tel: '0600000101', pin: prov }); ok('salon en essai : accès Partners refusé', r.error === 'noteligible', r);
  await O({ op: 'save', data: { id: A.id, site_url: 'https://test-partner-a.invalid' } });
  await O({ op: 'remote', id: A.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'st-a' });
  ca = (await O({ op: 'list' })).clients.find(x => x.id === A.id); ok('"paid" → Apps Script → statut paye', ca.statut === 'paye', ca.statut);
  r = await call({ op: 'p_login', tel: '0600000101', pin: prov }); ok('éligible, code provisoire → changement exigé', r.ok && r.must_change, r);
  const PIN = '48205937'; SECRETS.push(PIN);
  r = await call({ op: 'p_pin_change', tel: '0600000101', pin: prov, new_pin: PIN }); ok('code personnel choisi', r.ok, r);
  console.log('— Lien, inscription, éligibilité');
  const T = (await call({ op: 'p_gen', tel: '0600000101', pin: PIN, nonce: 's1' })).token; ok('lien unique généré (éligibilité vérifiée en direct)', !!T);
  r = await call({ op: 'p_check', token: T }); ok('visite du lien', r.valid === true, r);
  r = await call(intakeB({ ref: T, tel: '0655100001' })); ok('inscription du filleul rattachée', r.ok && r.ref === 'ok', r);
  const f1 = (await O({ op: 'list' })).clients.find(x => x.telephone === '0655100001');
  // le formulaire a créé une NOUVELLE fiche : on la relie au salon de test F1 (api_url/clé) — la fiche créée par test plus haut est une fiche Hub manuelle équivalente
  await O({ op: 'save', data: { id: f1.id, nom: 'TEST Filleul 1', api_url: F1.url, master_key: F1.key } });
  await O({ op: 'remote', id: f1.id, rop: 'settrial', days: 14 });
  let d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('inscription seule = 0 DH', d.wallet.available === 0, d.wallet);
  console.log('— Paiement en plusieurs fois + activation');
  await O({ op: 'remote', id: f1.id, rop: 'paid', montant: 200, ptype: 'setup', pid: 'st-f1a' }); d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('1re tranche (200/500) = 0 DH', d.wallet.available === 0, d.wallet);
  await O({ op: 'remote', id: f1.id, rop: 'paid', montant: 300, ptype: 'setup', pid: 'st-f1b' }); d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('payé en entier, site non activé = 0 DH', d.wallet.available === 0, d.wallet);
  await O({ op: 'save', data: { id: f1.id, site_url: 'https://test-filleul-1.invalid' } }); d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('paiement complet + site activé = 100 DH', d.wallet.available === 100 && d.stats.qualified === 1, d.wallet);
  await O({ op: 'checkall' }); d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('checkall rejoué : pas de 2e commission', d.wallet.available === 100, d.wallet);
  console.log('— Blocage côté Apps Script');
  await O({ op: 'remote', id: A.id, rop: 'block' }); await O({ op: 'checkall' }); OFF += 5000;
  r = await call({ op: 'p_gen', tel: '0600000101', pin: PIN, nonce: 's2' }); ok('payé mais bloqué : génération refusée', r.error === 'noteligible', r);
  await O({ op: 'remote', id: A.id, rop: 'unblock' }); OFF += 5000; r = await call({ op: 'p_gen', tel: '0600000101', pin: PIN, nonce: 's3' }); ok('débloqué : génération possible', r.ok, r);
  console.log('— Filleul 2 inscrit avant expiration du parrain');
  const T2 = r.token; await call(intakeB({ ref: T2, tel: '0655100002' })); const f2 = (await O({ op: 'list' })).clients.find(x => x.telephone === '0655100002');
  await O({ op: 'save', data: { id: f2.id, nom: 'TEST Filleul 2', api_url: F2.url, master_key: F2.key } });
  await O({ op: 'remote', id: A.id, rop: 'settrial', end: '2020-01-01' }); await O({ op: 'checkall' }); OFF += 5000;
  r = await call({ op: 'p_gen', tel: '0600000101', pin: PIN, nonce: 's4' }); ok('parrain expiré : plus de nouveau lien', r.error === 'noteligible', r);
  await O({ op: 'save', data: { id: f2.id, site_url: 'https://test-filleul-2.invalid' } }); await O({ op: 'remote', id: f2.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'st-f2' });
  d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('parrainage enregistré avant expiration : commission conservée (200 DH)', d.wallet.available === 200, d.wallet);
  console.log('— Remboursement partiel puis complet');
  const ov = await O({ op: 'pa_overview' }); const rf = ov.refs.find(x => x.client_id === f1.id); const pay = rf.pays.find(p => p.montant === 300);
  r = await O({ op: 'pa_act', act: 'refund', id: rf.id, pay_id: pay.id, amount: 300, reference: 'STG-RMB-1', reason: 'test' }); ok('refund 300 DH → net 200 < 500 → commission annulée', r.ok && r.stats.reversals === 1, r);
  r = await O({ op: 'pa_act', act: 'refund', id: rf.id, pay_id: pay.id, amount: 300, reference: 'STG-RMB-1' }); ok('rejeu : aucun 2e reversal', r.ok && r.stats.reversals === 1, r);
  d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('solde = 100 DH', d.wallet.available === 100, d.wallet);
  console.log('— Retrait');
  r = await call({ op: 'p_wd', tel: '0600000101', pin: PIN, amount: 100, method: 'cash', details: { beneficiaire: 'Test', ville: 'Rabat' }, nonce: 'w1' }); ok('demande de retrait 100 DH', r.ok && r.wallet.available === 0 && r.wallet.pendingWd === 100, r.wallet || r);
  const wd = (await O({ op: 'pa_overview' })).wds[0]; await O({ op: 'pa_act', act: 'wd', do: 'process', id: wd.id }); r = await O({ op: 'pa_act', act: 'wd', do: 'paid', id: wd.id, confirm: true, reference: 'STG-PAY-1' });
  d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('retrait payé : retiré 100 DH, solde 0', d.wallet.withdrawn === 100 && d.wallet.available === 0, d.wallet);
  } finally { console.log('— Nettoyage'); await cleanup(); }
  console.log(`\n${pass} OK, ${fail} FAIL`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e && e.message); process.exit(2); });
