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
const CODE = fs.readFileSync(require('path').join(__dirname, '../../backend/Code.gs'), 'utf8') + '\n;this.__doPost = doPost; this.__doGet = doGet;';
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
  ctx.this = ctx; vm.createContext(ctx); vm.runInContext(CODE.replace('this.__doPost', 'globalThis.__doPost').replace('this.__doGet', 'globalThis.__doGet'), ctx); return { post: b => JSON.parse(ctx.__doPost({ postData: { contents: JSON.stringify(b) } }).getContent()), get: p => JSON.parse(ctx.__doGet({ parameter: p }).getContent()), props };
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

// Réseau : GitHub (fichiers du site) + API Vercel simulés ; Google = vrai Code.gs exécuté
const REPO = require('path').join(__dirname, '../..'), baseFetch = global.fetch, DEPLOYS = [];
global.fetch = async (url, o) => {
  const u = String(url);
  if (u.startsWith('https://raw.githubusercontent.com/')) { const f = u.split('/main/')[1].split('?')[0]; try { const buf = fs.readFileSync(require('path').join(REPO, f)); return { ok: true, arrayBuffer: async () => buf }; } catch (e) { return { ok: false }; } }
  if (u.startsWith('https://api.vercel.com/')) {
    const js = (code, j) => ({ ok: code < 300, status: code, json: async () => j });
    if (u.includes('/v2/user')) return js(200, { user: { username: 'tester' } });
    if (u.includes('/v2/teams')) return js(200, { teams: [] });
    if (u.includes('/v13/deployments')) { DEPLOYS.push(JSON.parse(o.body)); return js(200, { id: 'dpl_1' }); }
    if (/\/domains\//.test(u) && (o && o.method) === 'GET') return js(404, {});
    return js(200, { name: 'x' });
  }
  return baseFetch(url, o);
};
(async () => {
  await call({ op: 'setup', pin: '1234' });
  console.log('— Test de bout en bout : inscription -> Hub -> deploy -> Sheet -> site');
  let r = await O({ op: 'savesettings', token: 'tok_test' }); ok('token Vercel (simulé) enregistré', r.ok, r);
  const tel = '0677889900';
  r = await call(intakeB({ salon: 'Salon Atlas', owner: 'Hamid', tel, ville: 'Rabat', addr: '12 Rue Atlas',
    services: [{ n: 'Coupe homme', p: 45, d: 30 }, { n: 'Barbe', p: 25, d: 20 }, { n: 'Coupe + barbe', p: 60, d: 45 }], team: ['Hamid', 'Reda'], repos: { Reda: 'lundi' },
    hours: [1, 2, 3, 4, 5, 6, 7].map(i => ({ on: i < 7, a: '10:00', b: '22:00' })), instagram: '@salonatlas', couleur: '#0A8F5B', creneau: 30, langue: 'fr' }));
  ok('formulaire d\'inscription accepté', r.ok, r);
  let cl = (await O({ op: 'list' })).clients.find(x => x.nom === 'Salon Atlas'); ok('fiche client créée avec intake', cl && cl.intake && cl.intake.services.length === 3, cl && cl.intake);
  // L'opérateur relie le Google Script (Code.gs réel, masterkey = clé du Hub) puis déploie le site
  const full = (await O({ op: 'list' })).clients.find(x => x.id === cl.id);
  SCRIPTS['https://script.test/Atlas'] = newScript(full.master_key); const S = SCRIPTS['https://script.test/Atlas'];
  await O({ op: 'save', data: { id: cl.id, api_url: 'https://script.test/Atlas' } });
  ok('avant deploy : le Sheet a encore les services du modèle', S.get({ action: 'config' }).services[0].nom.fr !== 'Coupe homme');
  r = await O({ op: 'deploysite', id: cl.id }); ok('deploy du site OK', r.ok, r);
  ok('config.js du site contient les services du formulaire', DEPLOYS.length && JSON.stringify(DEPLOYS[0]).length > 0 && Buffer.from(DEPLOYS[0].files.find(f => f.file === 'config.js').data, 'base64').toString().includes('Coupe + barbe'));
  cl = (await O({ op: 'list' })).clients.find(x => x.id === cl.id); ok('seed enregistré : statut ok', cl.seed && cl.seed.status === 'ok', cl.seed);
  const cfgSheet = S.get({ action: 'config' });
  ok('le site (via Sheet) affiche les 3 services du formulaire', cfgSheet.services.map(s => s.nom.fr).join('|') === 'Coupe homme|Barbe|Coupe + barbe', cfgSheet.services.map(s => s.nom));
  ok('prix et durées corrects', cfgSheet.services[0].prix === 45 && cfgSheet.services[1].duree === 20, cfgSheet.services);
  ok('équipe Hamid + Reda, repos de Reda = lundi', cfgSheet.coiffeurs.map(x => x.nom).join() === 'Hamid,Reda' && cfgSheet.coiffeurs[1].repos[0] === 'lundi', cfgSheet.coiffeurs);
  ok('horaires 10:00-22:00, dimanche fermé', cfgSheet.salon.horaires.lundi[0] === '10:00' && cfgSheet.salon.horaires.lundi[1] === '22:00' && cfgSheet.salon.horaires.dimanche === null, cfgSheet.salon.horaires);
  ok('nom, adresse, couleur, instagram', cfgSheet.salon.nom === 'Salon Atlas' && cfgSheet.salon.adresse === '12 Rue Atlas' && cfgSheet.salon.couleur === '#0A8F5B' && cfgSheet.salon.instagram === 'salonatlas', cfgSheet.salon);
  // le patron modifie un prix, puis on redéploie : sa modification doit survivre
  const cfg = JSON.parse(S.props.config); cfg.services[0].prix = 55; S.props.config = JSON.stringify(cfg);
  r = await O({ op: 'deploysite', id: cl.id }); cl = (await O({ op: 'list' })).clients.find(x => x.id === cl.id);
  ok('redéploiement : seed ignoré car modifié par le patron', cl.seed.status === 'edited', cl.seed);
  ok('prix du patron conservé (55)', S.get({ action: 'config' }).services[0].prix === 55);
  // ancien Code.gs sans l'op seed
  const old = newScript(full.master_key); const orig = old.post; old.post = b => (b.action === 'master' && b.op === 'seed') ? { ok: false, error: 'op' } : orig(b);
  SCRIPTS['https://script.test/Atlas'] = old; r = await O({ op: 'deploysite', id: cl.id }); cl = (await O({ op: 'list' })).clients.find(x => x.id === cl.id);
  ok('ancien script : deploy OK et statut old_script (pas de plantage)', r.ok && cl.seed.status === 'old_script', [r, cl.seed]);
  console.log(pass + ' OK, ' + fail + ' FAIL'); process.exit(fail ? 1 : 0);
})();
