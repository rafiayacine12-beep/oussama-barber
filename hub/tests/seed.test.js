const Module = require('module');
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
  ctx.this = ctx; vm.createContext(ctx); vm.runInContext(CODE.replace('this.__doPost', 'globalThis.__doPost').replace('this.__doGet', 'globalThis.__doGet'), ctx); return { get: p => JSON.parse(ctx.__doGet({ parameter: p }).getContent()), post: b => JSON.parse(ctx.__doPost({ postData: { contents: JSON.stringify(b) } }).getContent()), props };
}

let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗ FAIL', n, x !== undefined ? JSON.stringify(x) : ''); } };
const S = newScript('MK'), M = b => S.post(Object.assign({ action: 'master', key: 'MK' }, b));
const payload = { services: [{ prix: 40, duree: 30, nom: { fr: 'Coupe', da: 'Coupe', ar: 'Coupe' }, desc: { fr: '', da: '', ar: '' } }, { prix: 25, duree: 20, nom: { fr: 'Barbe', da: 'Barbe', ar: 'Barbe' }, desc: {} }],
  coiffeurs: [{ nom: 'Karim', de: '09:00', a: '20:00', repos: ['dimanche'] }, { nom: 'Sami', de: '09:00', a: '20:00', repos: [] }], galerie: ['https://img.test/1.jpg', 'http://bad/2.jpg'],
  salon: { nom: 'Salon Z', ville: 'Rabat', adresse: 'Rue 1', tel: '0611223344', horaires: { lundi: ['09:00', '20:00'], dimanche: null }, couleur: '#112233', maps: 'https://maps.test/x', instagram: '@salonz', facebook: '' } };
console.log('seed');
ok('ping v15', M({ op: 'ping' }).v === 15);
let r = M(Object.assign({ op: 'seed' }, payload)); ok('seed ok', r.ok && r.seeded, r);
let c = S.get({ action: 'config' });
ok('services du formulaire', c.services.length === 2 && c.services[0].nom.fr === 'Coupe' && c.services[0].prix === 40, c.services);
ok('équipe du formulaire + repos', c.coiffeurs.map(x => x.nom).join() === 'Karim,Sami' && c.coiffeurs[0].repos[0] === 'dimanche', c.coiffeurs);
ok('galerie : seulement https', c.galerie.length === 1 && c.galerie[0] === 'https://img.test/1.jpg', c.galerie);
ok('salon : nom/adresse/horaires/couleur/instagram', c.salon.nom === 'Salon Z' && c.salon.adresse === 'Rue 1' && c.salon.horaires.lundi[0] === '09:00' && c.salon.horaires.dimanche === null && c.salon.couleur === '#112233' && c.salon.instagram === 'salonz', c.salon);
r = M(Object.assign({ op: 'seed' }, payload, { services: [{ prix: 99, duree: 30, nom: { fr: 'Autre', da: 'Autre', ar: 'Autre' } }] }));
ok('re-seed (rien modifié) autorisé', r.ok && r.seeded, r); ok('…et mis à jour', S.get({ action: 'config' }).services[0].nom.fr === 'Autre');
// le patron modifie depuis l'admin -> le seed ne doit plus écraser
const cfg = JSON.parse(S.props.config); cfg.services[0].prix = 77; S.props.config = JSON.stringify(cfg);
r = M(Object.assign({ op: 'seed' }, payload)); ok('modifié par le patron -> skipped', r.ok && r.skipped === 'edited', r);
ok('modifs du patron conservées', S.get({ action: 'config' }).services[0].prix === 77);
ok('mauvaise clé refusée', S.post({ action: 'master', key: 'bad', op: 'seed' }).ok === false);
console.log(pass + ' OK, ' + fail + ' FAIL'); process.exit(fail ? 1 : 0);
