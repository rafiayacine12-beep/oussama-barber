'use strict';
/* Test d'intégration Partners ↔ Google Apps Script (staging). Voir README.md.
   Modes : (défaut) simulation locale avec le vrai Code.gs dans un vm · --real : Apps Script de staging réels · --restore : restaure l'état de départ · --forget : oublie le fichier de restauration. */
const Module = require('module'), vm = require('vm'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const ARGS = process.argv.slice(2), has = f => ARGS.includes(f), val = f => { const a = ARGS.find(x => x.startsWith(f + '=')); return a ? a.split('=')[1] : ''; };
const MODE = has('--real') ? 'real' : 'sim';
const SIM_ONLY = ['--inject-fail', '--kill-after', '--inject-restore-fail'];
if (MODE === 'real' && ARGS.some(a => SIM_ONLY.some(s => a.startsWith(s)))) { console.error('Options d\'injection de panne : simulation uniquement.'); process.exit(3); }
const RESTORE_FILE = process.env.BJ_RESTORE_FILE || (MODE === 'real' ? path.join(os.homedir(), '.barber-staging-restore.json') : path.join(os.tmpdir(), 'bj-sim-restore.json'));
const SIM_STATE = process.env.BJ_SIM_STATE || path.join(os.tmpdir(), 'bj-sim-' + process.pid + '.json');
const SECRETS = [];
const mask = x => { let t = typeof x === 'string' ? x : JSON.stringify(x); SECRETS.forEach(v => { if (v) t = t.split(v).join('«masqué»'); }); return t; };
const _log = console.log, _err = console.error; console.log = (...a) => _log(...a.map(mask)); console.error = (...a) => _err(...a.map(mask));

/* ---------- Blob simulé EN MÉMOIRE : aucun accès au vrai stockage Vercel ---------- */
const orig = Module._load; let store = {}, nb = 0; const names = new Set();
Module._load = function (req, ...a) {
  if (req === '@vercel/blob') return {
    put: async (name, body) => { if (names.has(name) && !/bk-/.test(name)) throw new Error('This blob already exists'); names.add(name); const url = 'https://blob.test/' + name + '-' + (++nb); store[url] = body; return { url }; },
    list: async ({ prefix }) => ({ blobs: Object.keys(store).filter(u => u.includes(prefix)).map(u => ({ pathname: u.replace('https://blob.test/', '').replace(/-\d+$/, ''), url: u })) }),
    del: async () => {} };
  if (req === 'web-push') throw new Error('no');
  return orig.call(this, req, ...a);
};

/* ---------- Apps Script : réel (--real) ou vrai Code.gs dans un vm (sim) ---------- */
const STAGE = { urls: [], keys: {}, u: {} };
if (has('--real') || has('--restore') && MODE === 'real') { /* (restore réel passe aussi par --real) */ }
function loadSecrets() {
  const f = process.env.BJ_STAGING_ENV || path.join(os.homedir(), '.barber-staging.env');
  if (!fs.existsSync(f)) { console.error('Fichier de secrets introuvable. Voir hub/tests/staging/README.md'); process.exit(3); }
  if ((fs.statSync(f).mode & 0o077) !== 0) { console.error('Permissions trop larges sur le fichier de secrets : chmod 600'); process.exit(3); }
  const env = {}; fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach(l => { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); });
  if (env.STAGING_CONFIRM !== 'YES-TEST-SALONS') { console.error('STAGING_CONFIRM=YES-TEST-SALONS requis (confirme que ce sont des salons de TEST).'); process.exit(3); }
  for (const k of ['A', 'F1', 'F2']) {
    const u = env['STAGING_' + k + '_URL'], key = env['STAGING_' + k + '_KEY'];
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u || '') || !key) { console.error('STAGING_' + k + '_URL / _KEY manquant ou invalide'); process.exit(3); }
    STAGE.u[k] = u; STAGE.keys[k] = key; STAGE.urls.push(u); SECRETS.push(u, key, u.split('/s/')[1].split('/')[0]);
  }
  if (new Set(STAGE.urls).size !== 3 || new Set(Object.values(STAGE.keys)).size !== 3) { console.error('Les 3 salons de test doivent avoir des URLs ET des clés différentes.'); process.exit(3); }
}
const CODE = fs.readFileSync(path.join(__dirname, '../../../backend/Code.gs'), 'utf8') + '\n;this.__doPost = doPost;';
const SIMDB = fs.existsSync(SIM_STATE) ? JSON.parse(fs.readFileSync(SIM_STATE, 'utf8')) : {};
const persist = () => fs.writeFileSync(SIM_STATE, JSON.stringify(SIMDB));
function newScript(url, nomSalon) { // instance Apps Script indépendante ; ses propriétés survivent au processus (SIM_STATE) pour tester kill/restore
  const props = SIMDB[url] = SIMDB[url] || { masterkey: crypto.randomBytes(16).toString('hex'), trial: JSON.stringify({ end: '2030-06-30', contact: '212600000000' }), config: JSON.stringify({ salon: { nom: nomSalon } }) }; persist();
  const cache = {}, sheets = {};
  const mkSheet = () => { let rows = []; return { appendRow: r => rows.push(r), setFrozenRows() {}, getRange: () => ({ setFontWeight() {}, setValues: v => { rows[0] = v[0]; }, clearContent() {} }), getDataRange: () => ({ getValues: () => rows.length ? rows : [[]] }), getLastColumn: () => (rows[0] || []).length, getLastRow: () => rows.length }; };
  const ctx = { console, Date, JSON, Math, String, Number, Array, Object, RegExp, parseInt, isNaN, Error,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); persist(); } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Session: { getScriptTimeZone: () => 'Africa/Casablanca', getEffectiveUser: () => ({ getEmail: () => 'x@y.z' }) },
    Utilities: { formatDate: (d, tz, f) => { const p = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d); return f === 'yyyy-MM-dd' ? p.slice(0, 10) : f === 'HH:mm' ? p.slice(11, 16) : p.slice(0, 16); }, getUuid: () => crypto.randomUUID() },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ t, setMimeType() { return this; }, getContent() { return t; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = mkSheet()) }) },
    MailApp: { sendEmail() {}, getRemainingDailyQuota: () => 0 }, UrlFetchApp: { fetch: () => ({ getContentText: () => '{}' }) } };
  ctx.this = ctx; vm.createContext(ctx); vm.runInContext(CODE.replace('this.__doPost', 'globalThis.__doPost'), ctx);
  return { post: b => JSON.parse(ctx.__doPost({ postData: { contents: JSON.stringify(b) } }).getContent()), key: props.masterkey };
}
const SCRIPTS = {};

/* ---------- réseau : liste blanche stricte + journal des appels (hôtes uniquement, jamais de secrets) ---------- */
const realFetch = global.fetch, NET = { ok: {}, blocked: {} };
const hostOf = u => { try { return new URL(u).hostname; } catch (e) { return '?'; } };
function slotOf(url) { return Object.keys(STAGE.u).find(k => STAGE.u[k] === url) || Object.keys(SCRIPTS).find(k => SCRIPTS[k].url === url) || '?'; }
global.fetch = async (url, o) => {
  if (store[url]) return { ok: true, arrayBuffer: async () => store[url] };                                   // Blob simulé
  const sim = Object.values(SCRIPTS).find(s => s.url === url);
  if (MODE === 'sim' && sim) { const b = JSON.parse(o.body); const k = slotOf(url) + ':' + b.op; NET.ok[k] = (NET.ok[k] || 0) + 1; return { ok: true, json: async () => sim.post(b) }; }
  if (MODE === 'real' && STAGE.urls.includes(url)) { const b = JSON.parse(o.body); const k = slotOf(url) + ':' + b.op; NET.ok[k] = (NET.ok[k] || 0) + 1; return realFetch(url, o); } // SEULEMENT les 3 URLs de staging
  const h = hostOf(url); NET.blocked[h] = (NET.blocked[h] || 0) + 1; return { ok: false, json: async () => ({}) }; // tout le reste (production, GitHub, Vercel API, sites) : refusé
};
process.env.BLOB_READ_WRITE_TOKEN = 'tok';   // jamais le vrai jeton
let OFF = 0; const rn = Date.now; Date.now = () => rn() + OFF;
const h = require(path.join(__dirname, '../../api/hub.js'));
let ipn = 0, pass = 0, fail = 0;
const call = async (b, ip) => { let out; const res = { setHeader() {}, end: x => out = JSON.parse(x), statusCode: 200 }; await h({ method: 'POST', body: b, headers: { 'x-forwarded-for': ip || ('9.9.9.' + (++ipn % 200)) }, query: {} }, res); return out; };
const O = b => call(Object.assign({ pin: '1234' }, b), '7.7.7.7');
const ok = (name, c, extra) => {
  if (c) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗ FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); }
  const k = Number(val('--kill-after')); if (k && pass + fail >= k) process.kill(process.pid, 'SIGKILL');      // simulation d'un crash brutal
  const f = Number(val('--inject-fail')); if (f && pass + fail >= f) throw new Error('panne injectée (test de restauration)');
};
const hours = [1, 2, 3, 4, 5, 6, 7].map(i => ({ on: i < 7, a: '09:00', b: '20:00' }));
let phn = 0; const intakeB = o => Object.assign({ op: 'intake', salon: 'Salon ' + (++phn), owner: 'Owner', tel: '0611' + String(100000 + phn * 7).slice(-6), ville: 'Rabat', addr: 'Rue ' + phn, services: [{ n: 'Coupe', p: 50, d: 30 }], team: [], hours }, o);

/* ---------- état de départ & restauration ---------- */
const direct = (c, b) => MODE === 'real'
  ? realFetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action: 'master', key: c.key }, b)), redirect: 'follow' }).then(r => r.json())
  : Promise.resolve().then(() => { if (RESTORING && has('--inject-restore-fail')) throw new Error('panne réseau injectée'); return SCRIPTS[c.slot].post(Object.assign({ action: 'master', key: c.key }, b)); });
let RESTORING = false;
function stage(slot) { // {slot,url,key}
  if (MODE === 'real') return { slot, url: STAGE.u[slot], key: STAGE.keys[slot] };
  const url = 'https://script.test/' + slot, s = SCRIPTS[slot] = newScript(url, 'TEST Sim ' + slot); s.url = url; s.slot = slot; SECRETS.push(s.key); return { slot, url, key: s.key };
}
const same = (a, b) => String(a == null ? '' : a) === String(b == null ? '' : b);
async function restoreSlot(c, o) { // remet le salon de test dans son état de départ puis VÉRIFIE
  for (let t = 1; t <= 3; t++) {
    try {
      const r = await direct(c, o.contact !== undefined && o.contact !== null ? { op: 'settrial', end: o.end, contact: o.contact } : { op: 'settrial', end: o.end });
      const i = await direct(c, { op: 'info' });
      if (r && r.ok && i && i.ok && !i.paid && !i.blocked && i.trial && i.trial.end === o.end && same(i.trial.contact, o.contact)) return true;
    } catch (e) {}
    await new Promise(r => setTimeout(r, 400 * t));
  }
  return false;
}
function manualHelp(slot, o) {
  console.log('  ✗ ' + slot + ' : restauration NON confirmée. À remettre À LA MAIN dans l\'éditeur Apps Script du salon de TEST ' + slot + ' :');
  console.log('      Paramètres du projet → Propriétés du script → "trial" = ' + JSON.stringify({ end: o.end, paid: false, blocked: false, contact: o.contact || '' }));
}
async function restoreAll(orig, c) {
  RESTORING = true; let allOk = true;
  for (const slot of Object.keys(orig)) { const good = await restoreSlot(c[slot], orig[slot]); if (good) console.log('  ✓ restauration ' + slot + ' vérifiée (essai jusqu\'au ' + orig[slot].end + ', ni payé ni bloqué)'); else { allOk = false; manualHelp(slot, orig[slot]); } }
  RESTORING = false;
  if (allOk) { try { fs.unlinkSync(RESTORE_FILE); } catch (e) {} console.log('  Fichier de restauration supprimé.'); }
  else console.log('  Le fichier de restauration est CONSERVÉ (' + RESTORE_FILE + ') : relancez `node run-staging.js ' + (MODE === 'real' ? '--real ' : '') + '--restore` quand le réseau est revenu.');
  return allOk;
}
function netSummary() {
  console.log('— Réseau (journal) : appels autorisés vers les salons de test : ' + (Object.keys(NET.ok).sort().map(k => k + '×' + NET.ok[k]).join(', ') || 'aucun'));
  console.log('  appels refusés par la liste blanche (hôtes) : ' + (Object.keys(NET.blocked).map(k => k + '×' + NET.blocked[k]).join(', ') || 'aucun'));
}

/* ---------- Pas d'aide au démarrage : modes --restore / --forget ---------- */
if (has('--forget')) { try { fs.unlinkSync(RESTORE_FILE); console.log('Fichier de restauration supprimé (sans restauration).'); } catch (e) { console.log('Aucun fichier de restauration.'); } process.exit(0); }
if (MODE === 'real') loadSecrets();

(async () => {
  if (has('--restore')) {
    if (!fs.existsSync(RESTORE_FILE)) { console.log('Rien à restaurer.'); process.exit(0); }
    const R = JSON.parse(fs.readFileSync(RESTORE_FILE, 'utf8')); const c = {}; for (const s of Object.keys(R.slots)) c[s] = stage(s);
    const good = await restoreAll(R.slots, c); process.exit(good ? 0 : 5);
  }
  if (fs.existsSync(RESTORE_FILE)) { console.error('Un fichier de restauration existe déjà (' + RESTORE_FILE + ') : un test précédent n\'a pas été nettoyé. Lancez d\'abord --restore (ou --forget si vous avez remis les salons à la main).'); process.exit(6); }
  console.log('Mode : ' + (MODE === 'real' ? 'GOOGLE APPS SCRIPT RÉEL (staging)' : 'simulation locale (vrai Code.gs dans un vm)'));

  /* 1) contrôles de sécurité sur les 3 salons — AUCUNE modification à ce stade (lectures `info` uniquement) */
  const C = {}, ORIG = {};
  for (const slot of ['A', 'F1', 'F2']) {
    C[slot] = stage(slot); let i; try { i = await direct(C[slot], { op: 'info' }); } catch (e) { i = null; }
    const stop = m => { console.error('ARRÊT (rien n\'a été modifié) : ' + slot + ' — ' + m); process.exit(4); };
    if (!i || !i.ok) stop('ne répond pas ou clé refusée');
    if (!/test|staging/i.test(String(i.salon || ''))) stop('le nom du salon ne contient pas TEST/STAGING (config.salon.nom) : refus de toucher un salon qui n\'est pas clairement un salon de test');
    if (((i.stats || {}).total || 0) > 10 || ((i.stats || {}).orders || 0) > 5) stop('contient des réservations/commandes (' + ((i.stats || {}).total || 0) + '/' + ((i.stats || {}).orders || 0) + ') : ressemble à un vrai salon');
    if (i.paid || i.blocked || !i.trial || !/^\d{4}-\d{2}-\d{2}$/.test(String(i.trial.end || ''))) stop('état de départ exigé : période d\'essai datée, ni payé ni bloqué (sinon la restauration ne serait pas exacte)');
    ORIG[slot] = { end: i.trial.end, contact: i.trial.contact === undefined ? '' : i.trial.contact };
  }
  /* 2) l'état de départ est écrit sur disque AVANT toute modification (fichier 0600, sans URL ni clé) */
  fs.writeFileSync(RESTORE_FILE, JSON.stringify({ created: new Date().toISOString(), mode: MODE, slots: ORIG }), { mode: 0o600 }); fs.chmodSync(RESTORE_FILE, 0o600);
  let done = false;
  const bail = async (why, code) => { if (done) return; done = true; console.log('\n— Interruption (' + why + ') : restauration'); const g = await restoreAll(ORIG, C); netSummary(); process.exit(g ? code : 5); };
  process.on('SIGINT', () => bail('Ctrl-C', 130)); process.on('SIGTERM', () => bail('SIGTERM', 143));

  let crashed = false;
  try { await scenario(C); } catch (e) { crashed = true; fail++; console.log('  ✗ FAIL exception : ' + (e && e.message)); }
  if (!done) { done = true; console.log('— Restauration des salons de test'); const g = await restoreAll(ORIG, C); netSummary(); console.log(`\n${pass} OK, ${fail} FAIL${crashed ? ' (exception)' : ''}`); process.exit(!g ? 5 : fail ? 1 : 0); }
})().catch(e => { console.error('CRASH', e && e.message); process.exit(2); });

/* ---------- scénario ---------- */
async function scenario(C) {
  await call({ op: 'setup', pin: '1234' });
  const A = C.A, F1 = C.F1, F2 = C.F2;
  const r0 = await O({ op: 'save', data: { nom: 'TEST Partner A', telephone: '0600000101', admin_pin: '101010', api_url: A.url, master_key: A.key, site_url: '', prix_dh: 500 } }); A.id = r0.client.id;
  console.log('— Salon parrain : essai → payé');
  await O({ op: 'remote', id: A.id, rop: 'settrial', days: 10 });
  let ca = (await O({ op: 'list' })).clients.find(x => x.id === A.id); ok('statut "essai" lu depuis Apps Script', ca.statut === 'essai', ca.statut);
  const prov = (await O({ op: 'pa_act', act: 'pin_issue', client_id: A.id })).issued.pin; SECRETS.push(prov);
  let r = await call({ op: 'p_login', tel: '0600000101', pin: prov }); ok('salon en essai : accès Partners refusé', r.error === 'noteligible', r);
  await O({ op: 'save', data: { id: A.id, site_url: 'https://test-partner-a.invalid' } });
  await O({ op: 'remote', id: A.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'st-a' });
  ca = (await O({ op: 'list' })).clients.find(x => x.id === A.id); ok('"paid" → Apps Script → statut paye', ca.statut === 'paye', ca.statut);
  r = await call({ op: 'p_login', tel: '0600000101', pin: prov }); ok('éligible, code provisoire → changement exigé', r.ok && r.must_change, r);
  const PIN = '48205937'; SECRETS.push(PIN);
  r = await call({ op: 'p_pin_change', tel: '0600000101', pin: prov, new_pin: PIN }); ok('code personnel choisi', r.ok, r);
  r = await call({ op: 'p_login', tel: '0600000101', pin: '101010' }); ok('code admin du salon refusé pour Partners', r.error === 'auth', r);
  console.log('— Lien, inscription, éligibilité');
  const T = (await call({ op: 'p_gen', tel: '0600000101', pin: PIN, nonce: 's1' })).token; ok('lien unique généré (éligibilité vérifiée en direct)', !!T);
  r = await call({ op: 'p_check', token: T }); ok('visite du lien', r.valid === true, r);
  r = await call(intakeB({ ref: T, tel: '0655100001' })); ok('inscription du filleul rattachée', r.ok && r.ref === 'ok', r);
  const f1 = (await O({ op: 'list' })).clients.find(x => x.telephone === '0655100001');
  await O({ op: 'save', data: { id: f1.id, nom: 'TEST Filleul 1', api_url: F1.url, master_key: F1.key } });   // la fiche créée par le formulaire est reliée au salon de test F1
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
  console.log('— Remboursement partiel');
  const ov = await O({ op: 'pa_overview' }); const rf = ov.refs.find(x => x.client_id === f1.id); const pay = rf.pays.find(p => p.montant === 300);
  r = await O({ op: 'pa_act', act: 'refund', id: rf.id, pay_id: pay.id, amount: 300, reference: 'STG-RMB-1', reason: 'test' }); ok('refund 300 DH → net 200 < 500 → commission annulée', r.ok && r.stats.reversals === 1, r);
  r = await O({ op: 'pa_act', act: 'refund', id: rf.id, pay_id: pay.id, amount: 300, reference: 'STG-RMB-1' }); ok('rejeu : aucun 2e reversal', r.ok && r.stats.reversals === 1, r);
  d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('solde = 100 DH (F2 seule)', d.wallet.available === 100, d.wallet);
  console.log('— Retrait');
  r = await call({ op: 'p_wd', tel: '0600000101', pin: PIN, amount: 100, method: 'cash', details: { beneficiaire: 'Test', ville: 'Rabat' }, nonce: 'w1' }); ok('demande de retrait 100 DH', r.ok && r.wallet.available === 0 && r.wallet.pendingWd === 100, r.wallet || r);
  const wd = (await O({ op: 'pa_overview' })).wds[0]; await O({ op: 'pa_act', act: 'wd', do: 'process', id: wd.id }); await O({ op: 'pa_act', act: 'wd', do: 'paid', id: wd.id, confirm: true, reference: 'STG-PAY-1' });
  d = await call({ op: 'p_data', tel: '0600000101', pin: PIN }); ok('retrait payé : retiré 100 DH, solde 0', d.wallet.withdrawn === 100 && d.wallet.available === 0, d.wallet);
}
