// Barber Hub — API (Vercel Function). Data: Vercel Blob (crypté AES-256-GCM). Bla Apps Script, bla Google Sheet.
const crypto = require('crypto');
const { put, list, del } = require('@vercel/blob');
let webpush = null; try { webpush = require('web-push'); } catch (e) {}

const LEGACY = 'hub/state.bin';
const PREFIX = 'hub/s-';
const SRC = 'https://raw.githubusercontent.com/rafiayacine12-beep/oussama-barber/main/';
const SITE_FILES = ['index.html', 'admin.html', 'sw.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'vendor/qrcode.js','intro3d.js', 'intro.mp4', 'intro-poster.jpg', 'affiche.html', 'affiche-bg.jpg', 'api/ics.js'];
const TEXT = /\.(html|js|webmanifest)$/;
let P = null; // BARBER JUNIOR PARTNERS (lib/partners.js), branché après la définition des helpers

/* ---------- storage ---------- */
const key = () => crypto.createHash('sha256').update('barber-hub:' + (process.env.BLOB_READ_WRITE_TOKEN || '')).digest();
function enc(o) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv); const d = Buffer.concat([c.update(JSON.stringify(o), 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]); }
function dec(b) { const x = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); x.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([x.update(b.subarray(28)), x.final()]).toString('utf8')); }
const fresh = () => ({ pin: null, clients: [], pays: [], settings: {}, fails: { n: 0, until: 0 } });
// Kol sauvegarde = fichier jdid b smiya fridda (bla cache stale). L-9raya katakhod l-ajdad.
async function load() {
  const r = await list({ prefix: PREFIX });
  const latest = r.blobs.slice().sort((x, y) => (x.pathname < y.pathname ? 1 : -1))[0];
  let url = latest && latest.url, seq = latest ? parseInt(latest.pathname.slice(PREFIX.length), 10) || 0 : 0;
  let st;
  if (!url) { const l = await list({ prefix: LEGACY }); const o = l.blobs.find(x => x.pathname === LEGACY); if (!o) st = fresh(); else url = o.url + '?v=' + Date.now(); }
  if (!st) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('storage ' + res.status);
    st = dec(Buffer.from(await res.arrayBuffer()));
  }
  Object.defineProperty(st, '_seq', { value: seq, writable: true, enumerable: false }); // non sérialisé
  return st;
}
async function save(st) {
  // Verrou optimiste : le nom = séquence suivante. Deux écritures concurrentes sur le même état => la 2e échoue (conflict) et est rejouée.
  const next = Math.max((st._seq || 0) + 1, 1), name = PREFIX + String(next).padStart(15, '0') + '.bin';
  try { await put(name, enc(st), { access: 'public', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/octet-stream' }); }
  catch (e) { if (/exist/i.test(String((e && e.message) || e))) { const c = new Error('conflict'); c.conflict = true; throw c; } throw e; }
  st._seq = next;
  try {
    const r = await list({ prefix: PREFIX });
    const old = r.blobs.slice().sort((x, y) => (x.pathname < y.pathname ? 1 : -1)).slice(5).map(x => x.url);
    if (old.length) await del(old);
  } catch (e) {}
}

/* ---------- helpers ---------- */
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
const now = () => new Date().toLocaleString('sv-SE', { timeZone: 'Africa/Casablanca' }).slice(0, 16);
const id8 = () => crypto.randomBytes(4).toString('hex').toUpperCase();
const newKey = () => crypto.randomBytes(16).toString('hex');
const newPin = () => String(crypto.randomInt(100000, 1000000));
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s));
const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
function setPin(st, pin) { const salt = crypto.randomBytes(16).toString('hex'); st.pin = { salt, hash: hashPin(pin, salt) }; }
function okPin(st, pin) { if (!st.pin) return false; const a = Buffer.from(hashPin(pin, st.pin.salt), 'hex'), b = Buffer.from(st.pin.hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); }

function pub(c) {
  return { id: c.id, nom: c.nom, ville: c.ville || '', telephone: c.telephone || '', api_url: c.api_url || '', site_url: c.site_url || '', admin_pin: c.admin_pin || '', master_key: c.master_key,
    prix_dh: c.prix_dh || 0, abo_dh: c.abo_dh || 0, statut: c.statut || 'nouveau', trial_end: c.trial_end || '', cree_le: c.cree_le, note: c.note || '', site_slug: c.site_slug || '', source: c.source || '', intake: c.intake || null, info: c.info || null, info_at: c.info_at || '', suivi: c.suivi || [] };
}
function listOut(st) {
  const an = {}; (st.archive || []).forEach(a => { an[a.client.id] = a.client.nom; });
  let pr = {}; try { pr = P.parrainage(st); } catch (e) { pr = {}; }
  return { ok: true, parrainage: pr, clients: st.clients.map(pub), paiements: st.pays.slice().sort((a, b) => a.date < b.date ? 1 : -1), today: today(), anames: an, archived: (st.archive || []).length };
}
/* ---------- cycle de vie d'un barber : retrait / archive / restauration / suppression définitive ----------
   Retirer & Archiver = juste détacher du Hub (la fiche est gardée dans st.archive, site + Google Sheet jamais touchés).
   Supprimer définitivement = séparé, owner only, seulement depuis l'archive, avec confirmation du nom. */
const REASONS = { client: 'Client requested removal', inactive: 'Inactive barber', duplicate: 'Duplicate account', closed: 'Business closed', suspended: 'Temporary suspension', other: 'Other' };
const whoIs = role => role === 'owner' ? 'Admin (propriétaire)' : 'Équipe';
function logH(st, e) { st.history = st.history || []; st.history.unshift(Object.assign({ id: id8(), at: now() }, e)); st.history = st.history.slice(0, 2000); }
const statLbl = c => 'Actif · ' + (c.statut || 'nouveau');
/* ---------- assistant de suppression définitive : 3 nettoyages externes obligatoires (confirmés à la main) ---------- */
const WSTEPS = ['site', 'sheet', 'vercel'];
const hostOf = u => { try { return new URL(u).host; } catch (e) { return ''; } };
function wizInfo(st, a) {
  const c = a.client, host = hostOf(c.site_url), slug = c.site_slug || (/\.vercel\.app$/.test(host) ? host.replace(/\.vercel\.app$/, '') : '');
  const others = st.clients.concat((st.archive || []).map(x => x.client)).filter(x => x.id !== c.id);
  return { host, slug, reliable: !!c.site_slug, team: st.settings.vercel_team_name || '', hasToken: !!st.settings.vercel_token,
    shared: others.filter(x => (slug && x.site_slug === slug) || (host && hostOf(x.site_url) === host)).map(x => x.nom),
    sharedSheet: others.filter(x => c.api_url && x.api_url === c.api_url).map(x => x.nom), sheet_url: (a.wiz && a.wiz.sheet_url) || '' };
}
async function wizProbe(st, a, what) { // indicatif seulement : la case cochée par l'admin reste obligatoire
  const c = a.client, i = wizInfo(st, a);
  try {
    if (what === 'site') {
      if (!c.site_url) return { state: 'unknown', detail: 'Pas d\'URL de site' };
      const r = await fetch(c.site_url, { redirect: 'follow', signal: AbortSignal.timeout(8000) });
      return r.status >= 400 ? { state: 'ok', detail: 'Le site ne répond plus (HTTP ' + r.status + ')' } : { state: 'alive', detail: 'Le site répond encore (HTTP ' + r.status + ')' };
    }
    if (what === 'sheet') {
      if (!c.api_url) return { state: 'unknown', detail: 'Pas d\'URL Apps Script enregistrée' };
      const r = await fetch(c.api_url + (c.api_url.includes('?') ? '&' : '?') + 'action=config', { redirect: 'follow', signal: AbortSignal.timeout(10000) });
      let j = null; try { j = await r.json(); } catch (e) {}
      return j && j.ok !== false && (j.salon || j.ok) ? { state: 'alive', detail: 'L\'Apps Script du salon répond encore : le Sheet existe probablement toujours' } : { state: 'ok', detail: 'L\'Apps Script du salon ne répond plus' };
    }
    if (what === 'vercel') {
      if (!st.settings.vercel_token) return { state: 'unknown', detail: 'Pas de token Vercel dans Réglages : vérification impossible' };
      if (!i.slug) return { state: 'unknown', detail: 'Nom du projet inconnu' };
      const r = await vercel(st, 'GET', '/v9/projects/' + encodeURIComponent(i.slug));
      return r.code === 404 ? { state: 'ok', detail: 'Projet "' + i.slug + '" introuvable sur Vercel (supprimé)' } : r.code === 200 ? { state: 'alive', detail: 'Le projet "' + i.slug + '" existe encore sur Vercel' } : { state: 'unknown', detail: 'Vercel a répondu ' + r.code };
    }
  } catch (e) { return what === 'vercel' ? { state: 'unknown', detail: 'Vérification impossible' } : { state: 'ok', detail: 'Injoignable (' + String(e.name || 'erreur') + ')' }; }
  return { state: 'unknown', detail: '' };
}
function lifeOut(st) {
  return { ok: true, archive: (st.archive || []).map(a => Object.assign(pub(a.client), { meta: a.meta, wiz: a.wiz || null, npay: st.pays.filter(p => p.client_id === a.client.id).length })), history: st.history || [], reasons: REASONS };
}
const find = (st, id) => st.clients.find(c => c.id === String(id));
const E = (error, detail) => ({ ok: false, error, detail });

/* ---------- salon (master) ---------- */
async function salon(c, body) {
  if (!c.api_url || !c.master_key) return E('noconfig');
  try {
    const r = await fetch(c.api_url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({}, body, { action: 'master', key: c.master_key })), redirect: 'follow', signal: AbortSignal.timeout(25000) });
    return await r.json();
  } catch (e) { return E('net'); }
}
function statutFrom(i) { if (!i || !i.ok) return ''; if (i.paid) return 'paye'; if (i.blocked) return 'bloque'; if (!i.trial) return 'libre'; return i.trial.expired ? 'expire' : 'essai'; }
function applyInfo(c, i) {
  c.info_at = now();
  if (i && i.ok) { c.info = { salon: i.salon, trial: i.trial, paid: i.paid, blocked: i.blocked, stats: i.stats, team: i.team, v: i.v }; c.statut = statutFrom(i); c.trial_end = (i.trial && i.trial.end) || ''; }
  else c.info = { error: (i && i.error) || 'net' };
}

/* ---------- Vercel ---------- */
async function vercel(st, method, path, body, extra) {
  const t = st.settings.vercel_token, team = st.settings.vercel_team, q = (extra || []).slice();
  if (team) q.push('teamId=' + encodeURIComponent(team));
  const r = await fetch('https://api.vercel.com' + path + (q.length ? '?' + q.join('&') : ''), { method, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { code: r.status, json: j };
}
const safe = s => String(s || '').replace(/[\\"'<>&`$\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
const waDigits = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '212' + d.slice(1); return d; };
function cleanName(c) {
  return String(c.nom || 'salon').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '') || 'salon';
}
function slugOf(c) {
  const base = String(c.nom || 'salon').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '') || 'salon';
  return base + '-' + c.id.toLowerCase().slice(0, 4);
}
// Données du formulaire d'inscription (services, équipe, horaires, logo, photos) -> config du site
function intakeCfg(c) {
  const k = c.intake, o = {}; if (!k) return o;
  if (k.adresse) o.adresse = safe(k.adresse);
  if (k.services && k.services.length) o.services = k.services.map(x => { const n = safe(x.n); return { prix: Number(x.p) || 0, duree: Number(x.d) || 30, nom: { fr: n, da: n, ar: n }, desc: { fr: '', da: '', ar: '' } }; });
  if (k.equipe && k.equipe.length) o.coiffeurs = k.equipe.map(safe).filter(Boolean);
  if (k.horaires) o.horaires = k.horaires;
  if (k.logo_url) o.logo = k.logo_url;
  if (k.reseaux && k.reseaux.instagram) o.instagram = k.reseaux.instagram;
  if (k.reseaux && k.reseaux.facebook) o.facebook = k.reseaux.facebook;
  if (k.maps) o.mapsUrl = k.maps;
  if (k.avis) o.avisGoogle = k.avis;
  if (k.couleur) o.couleur = k.couleur;
  if (k.langue) o.langueParDefaut = k.langue;
  if (k.creneau) o.creneau = k.creneau;
  if (k.repos && Object.keys(k.repos).length) o.reposCoiffeurs = k.repos;
  if (k.photos && k.photos.length) o.galerie = k.photos;
  return o;
}
function configJs(c, wa) {
  const nom = safe(c.nom), ville = safe(c.ville);
  return 'window.SITE_CONFIG = ' + JSON.stringify(Object.assign({ salon: nom, ville, adresse: ville, mapsUrl: 'https://maps.google.com/?q=' + encodeURIComponent((nom + ' ' + ville).trim()),
    whatsapp: wa, telAffiche: c.telephone || '', apiUrl: c.api_url || '', coiffeurs: ['Coiffeur'], promos: [], galerie: [] }, intakeCfg(c)), null, 2) + ';\n';
}
function brand(t, c, wa, host, slug) {
  const nom = safe(c.nom), ville = safe(c.ville);
  return t.split('Barber Junior, Tabriquet Salé').join(nom + (ville ? ', ' + ville : '')).split('Tabriquet, Salé').join(ville || 'Adresse').split('Tabriquet Salé').join(ville)
    .split('Barber Junior').join(nom).split('212655778899').join(wa || '212600000000').split('barber-junior.vercel.app').join(host).split('@barber-junior').join('@' + slug);
}
// Hub -> Sheet du salon : services, équipe, horaires, photos du formulaire (le site lit le Sheet, pas config.js). Sans effet si le patron a déjà modifié.
function seedPayload(c) {
  const k = c.intake || {}, hr = k.horaires || {}, opens = Object.values(hr).filter(Boolean);
  const de = opens.length ? opens.map(x => x[0]).sort()[0] : '11:00', a = opens.length ? opens.map(x => x[1]).sort().slice(-1)[0] : '21:00';
  const ig = k.reseaux && k.reseaux.instagram, fb = k.reseaux && k.reseaux.facebook;
  return { services: (k.services || []).map(x => { const n = safe(x.n); return { prix: Number(x.p) || 0, duree: Number(x.d) || 30, nom: { fr: n, da: n, ar: n }, desc: { fr: '', da: '', ar: '' } }; }),
    coiffeurs: (k.equipe || []).map(n => ({ nom: safe(n), de, a, repos: (k.repos && k.repos[n]) || [] })),
    galerie: (k.photos || []).filter(u => /^https:\/\//.test(u)),
    salon: { nom: safe(c.nom), ville: safe(c.ville), adresse: safe(k.adresse), tel: c.telephone || '', horaires: hr, couleur: k.couleur || '', maps: k.maps || '', instagram: ig || '', facebook: fb || '' } };
}
async function seedSalon(c) {
  if (!c.intake || !c.api_url || !c.master_key) return;
  const r = await salon(c, Object.assign({ op: 'seed' }, seedPayload(c)));
  c.seed = { at: now(), status: r && r.ok ? (r.skipped || 'ok') : ((r && r.error) === 'op' ? 'old_script' : 'error') };
}
async function deploySite(st, c) {
  if (!st.settings.vercel_token) return E('novercel');
  const slug = c.site_slug || slugOf(c), want = cleanName(c), wa = waDigits(c.telephone);
  let prev = ''; try { if (c.site_slug && c.site_url) prev = new URL(c.site_url).host; } catch (e) {}
  const host = prev || (want + '.vercel.app');
  const res = await Promise.all(SITE_FILES.map(f => fetch(SRC + f + '?t=' + Date.now())));
  const files = [];
  for (let i = 0; i < SITE_FILES.length; i++) {
    if (!res[i].ok) return E('src', SITE_FILES[i]);
    const buf = Buffer.from(await res[i].arrayBuffer());
    const data = TEXT.test(SITE_FILES[i]) ? Buffer.from(brand(buf.toString('utf8'), c, wa, host, slug), 'utf8').toString('base64') : buf.toString('base64');
    files.push({ file: SITE_FILES[i], data, encoding: 'base64' });
  }
  files.push({ file: 'config.js', data: Buffer.from(configJs(c, wa), 'utf8').toString('base64'), encoding: 'base64' });
  const d = await vercel(st, 'POST', '/v13/deployments', { name: slug, files, target: 'production', projectSettings: { framework: null } }, ['forceNew=1', 'skipAutoDetectionConfirmation=1']);
  if (d.code >= 300) return E('vercel', (d.json.error && d.json.error.message) || 'HTTP ' + d.code);
  await vercel(st, 'PATCH', '/v9/projects/' + encodeURIComponent(slug), { ssoProtection: null });
  // Domain nqi: smiya.vercel.app (ila mkhdouda, smiya-2, smiya-3…)
  let final = '';
  const cands = [prev, want + '.vercel.app', want + '-2.vercel.app', want + '-3.vercel.app', want + '-4.vercel.app'].filter(Boolean);
  for (const dom of cands) {
    const have = await vercel(st, 'GET', '/v9/projects/' + encodeURIComponent(slug) + '/domains/' + encodeURIComponent(dom));
    if (have.code === 200) { final = dom; break; }
    const add = await vercel(st, 'POST', '/v10/projects/' + encodeURIComponent(slug) + '/domains', { name: dom });
    if (add.code < 300) { final = dom; break; }
  }
  if (!final) {
    final = slug + '.vercel.app';
    try {
      const p = (await vercel(st, 'GET', '/v9/projects/' + encodeURIComponent(slug))).json;
      const al = ((p.targets && p.targets.production && p.targets.production.alias) || []).filter(a => /\.vercel\.app$/.test(a) && !a.includes('-git-'));
      if (al.length) final = al.includes(final) ? final : al[0];
    } catch (e) {}
  }
  c.site_slug = slug; c.site_url = 'https://' + final;
  try { await seedSalon(c); } catch (e) {}
  return { ok: true };
}

/* ---------- team / backup / push ---------- */
const TEAM_OPS = ['login', 'list', 'check', 'checkall', 'remote', 'addlog', 'dellog', 'pushkey', 'pushsub', 'pushunsub'];
const LOG_TYPES = ['appel', 'wa', 'visite', 'note', 'promesse'];
function teamPin(st, pin) { return (st.team || []).find(t => { const a = Buffer.from(hashPin(pin, t.salt), 'hex'), b = Buffer.from(t.hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); }); }
function strip(out) { // l-khddam (team) ma ychouf la code dyal salon la clé master
  const f = c => { if (!c) return c; const o = Object.assign({}, c); delete o.admin_pin; delete o.master_key; return o; };
  if (out && out.parrainage) delete out.parrainage; // l'équipe ne voit pas le parrainage
  if (out && out.clients) out.clients = out.clients.map(f);
  if (out && out.client) out.client = f(out.client);
  return out;
}
async function dailyBackup(st) {
  st.meta = st.meta || {}; const d = today(); if (st.meta.bk === d) return;
  try {
    await put('hub/bk-' + d + '.bin', enc(st), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/octet-stream' });
    const r = await list({ prefix: 'hub/bk-' });
    const old = r.blobs.slice().sort((x, y) => (x.pathname < y.pathname ? 1 : -1)).slice(14).map(x => x.url); if (old.length) await del(old);
    st.meta.bk = d; await save(st);
  } catch (e) {}
}
function vapid(st) {
  st.settings = st.settings || {};
  if (!st.settings.vapid) { const k = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }); const pr = k.privateKey.export({ format: 'jwk' }), pu = k.publicKey.export({ format: 'jwk' });
    const b64 = x => x; const pubRaw = Buffer.concat([Buffer.from([4]), Buffer.from(pu.x, 'base64url'), Buffer.from(pu.y, 'base64url')]).toString('base64url');
    st.settings.vapid = { pub: pubRaw, priv: pr.d }; return true; }
  return false;
}
async function notify(st, title, body, tag, url) {
  if (!webpush || !(st.push || []).length || !st.settings || !st.settings.vapid) return 0;
  webpush.setVapidDetails('mailto:hub@barber.app', st.settings.vapid.pub, st.settings.vapid.priv);
  let n = 0, dead = [];
  await Promise.all(st.push.map(async s => { try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title, body, tag: tag || 'hub', url: url || '/' }), { TTL: 3600 }); n++; } catch (e) { if (e && (e.statusCode === 404 || e.statusCode === 410)) dead.push(s.endpoint); } }));
  if (dead.length) st.push = st.push.filter(s => !dead.includes(s.endpoint));
  return n;
}
async function runCron() {
  const st = await load(); if (!st.pin) return { ok: true, skipped: true };
  st.meta = st.meta || {}; if (st.meta.cron === today()) return { ok: true, skipped: 'already' };
  st.meta.cron = today();
  const cs = st.clients.filter(c => c.api_url && c.master_key);
  const rs = await Promise.all(cs.map(c => salon(c, { op: 'info' })));
  cs.forEach((c, k) => applyInfo(c, rs[k]));
  let sent = 0;
  for (const c of st.clients) {
    const dl = c.info && c.info.trial && typeof c.info.trial.days === 'number' ? c.info.trial.days : null;
    if (c.statut === 'essai' && dl !== null && dl <= 1 && c.n_trial !== today()) { c.n_trial = today(); sent += await notify(st, '⏳ ' + c.nom, dl <= 0 ? "L-essai kaysali lyoum — kellmo" : "L-essai kaysali ghedda — kellmo", 'trial-' + c.id); }
    if ((c.statut === 'bloque' || c.statut === 'expire') && c.n_blk !== c.statut) { c.n_blk = c.statut; sent += await notify(st, '🔒 ' + c.nom, c.statut === 'expire' ? "L-essai tsala w s-site tbloka" : 'Tbloka', 'blk-' + c.id); }
  }
  try { await P.sweep(st); } catch (e) {}
  await save(st); await dailyBackup(st);
  return { ok: true, checked: cs.length, sent };
}

/* ---------- formulaire public d'inscription : un seul lien (/inscription), chaque envoi = un client "nouveau" ---------- */
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const DKEY = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const isHM = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v));
function imgKind(buf) {
  if (buf.length > 12 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return ['jpg', 'image/jpeg'];
  if (buf.length > 12 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return ['png', 'image/png'];
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return ['webp', 'image/webp'];
  return null;
}
async function intakeImg(data, path) {
  const s = String(data || ''), i = s.indexOf(';base64,');
  if (!s.startsWith('data:image/') || i < 0 || i > 30) return '';
  const buf = Buffer.from(s.slice(i + 8), 'base64');
  if (!buf.length || buf.length > 900 * 1024) return '';
  const k = imgKind(buf); if (!k) return '';
  const r = await put(path + '.' + k[0], buf, { access: 'public', addRandomSuffix: true, contentType: k[1] });
  return r.url;
}
async function intake(st, b) {
  if (b.website) return { ok: true }; // honeypot : un robot croit que c'est passé
  const h = Date.now() - 3600000, ip = String(b._ip || '');
  st.intake_log = (st.intake_log || []).filter(x => x.t > h);
  if (st.intake_log.length >= 60 || (ip && st.intake_log.filter(x => x.ip === ip).length >= 15)) return E('busy');
  if ((st.clients || []).filter(c => c.source === 'form' && c.statut === 'nouveau').length >= 300) return E('busy');

  const nom = clip(b.salon, 60), owner = clip(b.owner, 60), tel = clip(b.tel, 25), ville = clip(b.ville, 40), adresse = clip(b.addr, 120);
  if (!nom) return E('invalid', 'salon'); if (!owner) return E('invalid', 'owner');
  const pd = waDigits(tel); if (pd.length < 9) return E('invalid', 'tel');
  if (!ville) return E('invalid', 'ville'); if (!adresse) return E('invalid', 'addr');
  const services = (Array.isArray(b.services) ? b.services : []).slice(0, 30).map(x => ({ n: clip(x && x.n, 50), p: Math.min(10000, Math.max(0, Number(x && x.p) || 0)), d: Math.min(480, Math.max(0, Math.round(Number(x && x.d) || 0))) })).filter(x => x.n);
  if (!services.length) return E('invalid', 'services');
  const equipe = (Array.isArray(b.team) ? b.team : []).slice(0, 15).map(x => clip(x, 40)).filter(Boolean);
  const hin = Array.isArray(b.hours) ? b.hours : [], horaires = {};
  DKEY.forEach((k, i) => { const x = hin[i] || {}; horaires[k] = x.on && isHM(x.a) && isHM(x.b) ? [x.a, x.b] : null; });
  const logo_choice = b.logo === 'non' ? 'non' : 'oui';
  const rin = (b.repos && typeof b.repos === 'object') ? b.repos : {}, repos = {};
  equipe.forEach(n => { const d = String(rin[n] || '').toLowerCase(); if (DKEY.includes(d)) repos[n] = [d]; });
  const httpsUrl = v => { v = clip(v, 300); return /^https:\/\/[^\s]+$/.test(v) ? v : ''; };
  const handle = (v, host) => { v = clip(v, 120).replace(/^@/, ''); const m = new RegExp(host + '/@?([A-Za-z0-9._-]+)', 'i').exec(v); if (m) v = m[1]; return /^[A-Za-z0-9._-]{1,60}$/.test(v) ? v : ''; };
  const fbIn = clip(b.facebook, 200), facebook = /^https:\/\/[^\s]+$/.test(fbIn) ? fbIn : (handle(fbIn, 'facebook\\.com') ? 'https://facebook.com/' + handle(fbIn, 'facebook\\.com') : '');
  const reseaux = { instagram: handle(b.instagram, 'instagram\\.com'), facebook, tiktok: handle(b.tiktok, 'tiktok\\.com') };
  const maps = httpsUrl(b.maps), avis = httpsUrl(b.avis);
  const couleur = /^#[0-9a-fA-F]{6}$/.test(String(b.couleur || '')) ? String(b.couleur) : '';
  const langue = ['da', 'fr', 'ar'].includes(b.langue) ? b.langue : 'da';
  const creneau = [15, 20, 30, 45, 60].includes(Number(b.creneau)) ? Number(b.creneau) : 30;

  let c = (st.clients || []).find(x => x.source === 'form' && x.statut === 'nouveau' && waDigits(x.telephone) === pd), isNew = false;
  const phoneTaken = !c && (st.clients || []).concat((st.archive || []).map(a => a.client)).some(x => waDigits(x.telephone) === pd);
  if (!c) { c = { id: id8(), master_key: newKey(), admin_pin: newPin(), prix_dh: 500, abo_dh: 0, statut: 'nouveau', cree_le: today(), source: 'form' }; isNew = true; }
  const prev = c.intake || {};
  let logo_url = prev.logo_url || '', photos = prev.photos || [];
  if (b.logoImg) { const u = await intakeImg(b.logoImg, 'intake/' + c.id + '/logo'); if (u) logo_url = u; }
  const ph = Array.isArray(b.photos) ? b.photos.slice(0, 6) : [];
  if (ph.length) { const us = []; for (let i = 0; i < ph.length; i++) { const u = await intakeImg(ph[i], 'intake/' + c.id + '/photo-' + (i + 1)); if (u) us.push(u); } if (us.length) photos = us; }
  Object.assign(c, { nom, ville, telephone: tel });
  c.intake = { owner, adresse, services, equipe, repos, horaires, reseaux, maps, avis, couleur, langue, creneau, logo_choice, logo_url, photos, at: now(), n: (prev.n || 0) + 1 };
  if (isNew) st.clients.push(c);
  st.intake_log.push({ t: Date.now(), ip });
  let refRes = { status: '' };
  if (b.ref) { try { refRes = P.claim(st, b.ref, c, { isNew, phoneTaken, ip }); } catch (e) { refRes = { status: 'invalid' }; } }
  let ai = { kind: '' };
  try { ai = P.afterIntake(st, b, c, refRes, { isNew, phoneTaken, ip }) || ai; } catch (e) {}
  await save(st);
  try { await notify(st, '🆕 Formulaire jdid', nom + ' · ' + ville + (refRes.status === 'ok' ? ' · parrainé' : ''), 'new-' + c.id); } catch (e) {}
  if (refRes.status === 'ok' && refRes.flags && refRes.flags.length) { try { await notify(st, '⚠️ Parrainage à vérifier', nom + ' · ' + refRes.flags.join(', '), 'flag-' + c.id); } catch (e) {} }
  if (ai.kind) { try { await notify(st, ai.request ? '📩 Demande de parrainage à valider' : '⚠️ Lien de parrainage non attribué', nom + (ai.partner_nom ? ' · ' + ai.partner_nom : '') + (refRes.status && refRes.status !== 'ok' ? ' · ' + refRes.status : ''), 'miss-' + c.id); } catch (e) {} }
  return { ok: true, ref: refRes.status || '' };
}

/* ---------- ops ---------- */
const SWEEP_OPS = ['list', 'save', 'remote', 'deploysite', 'addpay', 'delpay', 'checkall', 'check'];
async function handle(b) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return E('nostore');
  const retry = true; // toutes les ops sont idempotentes ou protégées (pid, nonce) : on rejoue sur l'état le plus récent
  for (let i = 0; ; i++) {
    try { return await handleOnce(b); }
    catch (e) {
      if (!(e && e.conflict)) throw e;
      if (!retry || i >= 10) return E('busy', 'conflict');
      await new Promise(r => setTimeout(r, 40 + Math.random() * 120 * (i + 1)));
    }
  }
}
async function handleOnce(b) {
  const st = await load();
  if (b.op === 'intake') return intake(st, b); // public : formulaire d'inscription (pas de code)
  if (typeof b.op === 'string' && b.op.slice(0, 2) === 'p_') { // BARBER JUNIOR PARTNERS : public / partenaire (téléphone + code admin du salon)
    const r = await P.handlePartner(st, b); if (r.dirty) await save(st); return r.out;
  }
  if (b.op === 'status') return { ok: true, setup: !st.pin };
  if (b.op === 'setup') {
    if (st.pin) return E('exists');
    const p = String(b.pin || ''); if (p.length < 4) return E('pinshort');
    setPin(st, p); await save(st); return { ok: true };
  }
  if (!st.pin) return E('nopin');
  if (st.fails.until && Date.now() < st.fails.until) return E('locked');
  let role = okPin(st, b.pin) ? 'owner' : (teamPin(st, b.pin) ? 'team' : '');
  if (!role) {
    st.fails.n = (st.fails.n || 0) + 1; if (st.fails.n >= 8) { st.fails.until = Date.now() + 15 * 60000; st.fails.n = 0; }
    await save(st); return E('pin');
  }
  if (st.fails.n || st.fails.until) { st.fails = { n: 0, until: 0 }; await save(st); }
  if (role === 'team' && (!TEAM_OPS.includes(b.op) || (b.op === 'remote' && !['ping', 'settrial'].includes(b.rop)))) return E('forbidden');
  if (typeof b.op === 'string' && b.op.slice(0, 3) === 'pa_') { // admin Partners : propriétaire uniquement
    if (role !== 'owner') return E('forbidden');
    const r = await P.handleAdmin(st, b, role); if (r.dirty) await save(st); if (r.out && r.out.ok) r.out.role = role; return r.out;
  }
  const out = await run(st, b, role);
  if (out && out.ok && SWEEP_OPS.includes(b.op)) { try { if (await P.sweep(st)) await save(st); } catch (e) { if (e && e.conflict) { /* sera rejoué au prochain appel */ } else throw e; } }
  if (out && out.ok) out.role = role;
  return role === 'team' ? strip(out) : out;
}
async function run(st, b, role) {
  switch (b.op) {
    case 'login': return { ok: true };
    case 'list': { if (role === 'owner') await dailyBackup(st); return listOut(st); }

    case 'save': {
      const d = b.data || {}; let c = d.id ? find(st, d.id) : null, isNew = false;
      const o = {};
      ['nom', 'ville', 'telephone', 'api_url', 'site_url', 'admin_pin', 'master_key', 'note'].forEach(k => { if (d[k] !== undefined) o[k] = String(d[k]).trim(); });
      ['prix_dh', 'abo_dh'].forEach(k => { if (d[k] !== undefined) o[k] = Number(d[k]) || 0; });
      if (!c) {
        if (!o.nom) return E('nom');
        c = Object.assign({ id: id8(), master_key: newKey(), prix_dh: 500, abo_dh: 0, statut: 'nouveau', cree_le: today() }, o);
        if (!c.master_key) c.master_key = newKey();
        isNew = true; st.clients.push(c);
      } else Object.assign(c, o);
      if (!c.admin_pin) c.admin_pin = newPin(); // jamais de client sans code admin
      await save(st); if (isNew) { try { await notify(st, '🆕 Salon jdid', c.nom + (c.ville ? ' · ' + c.ville : ''), 'new-' + c.id); } catch (e) {} }
      return { ok: true, client: pub(c) };
    }
    case 'delete': b = Object.assign({}, b, { op: 'retire', mode: 'hub', reason: 'other', note: 'Ancien bouton Msse7' }); // plus jamais de suppression directe
    // falls through
    case 'retire': {
      if (role !== 'owner') return E('forbidden');
      const id = String(b.id || ''), mode = b.mode === 'archive' ? 'archive' : 'hub';
      if ((st.archive || []).some(a => a.client.id === id)) return Object.assign(listOut(st), { already: true }); // double clic : déjà fait
      const c = find(st, id); if (!c) return E('notfound');
      const reason = REASONS[b.reason] ? String(b.reason) : ''; if (!reason) return E('reason');
      const note = String(b.note || '').trim().slice(0, 300); if (reason === 'other' && note.length < 3) return E('reasonnote');
      st.archive = st.archive || [];
      const meta = { at: now(), by: whoIs(role), reason, note, mode: mode === 'archive' ? 'archived' : 'removed', prev: statLbl(c) };
      st.archive.unshift({ client: c, meta });
      st.clients = st.clients.filter(x => x.id !== id);
      logH(st, { op: meta.mode, client_id: id, nom: c.nom, by: meta.by, reason, note, from: meta.prev, to: mode === 'archive' ? 'Archivé' : 'Retiré du Hub' });
      await save(st); return listOut(st);
    }
    case 'restore': {
      if (role !== 'owner') return E('forbidden');
      const id = String(b.id || ''), i = (st.archive || []).findIndex(a => a.client.id === id);
      if (i < 0) return find(st, id) ? Object.assign(listOut(st), { already: true }) : E('notfound');
      const a = st.archive[i], c = a.client;
      if (!c.id || !c.nom) return E('corrupt');
      const dup = st.clients.find(x => x.id === c.id || (c.site_url && x.site_url === c.site_url) || (c.api_url && x.api_url === c.api_url));
      if (dup) return E('duplicate', dup.nom);
      st.clients.push(c); st.archive.splice(i, 1);
      logH(st, { op: 'restored', client_id: id, nom: c.nom, by: whoIs(role), reason: a.meta.reason, note: b.undo ? 'Annulation (undo) dans les 10 secondes' : String(b.note || ''), from: a.meta.mode === 'archived' ? 'Archivé' : 'Retiré du Hub', to: statLbl(c) });
      await save(st); return listOut(st);
    }
    case 'purge': {
      if (role !== 'owner') return E('forbidden');
      const id = String(b.id || ''), i = (st.archive || []).findIndex(a => a.client.id === id);
      if (i < 0) return E('notfound'); // on ne supprime définitivement que ce qui est déjà archivé
      const a = st.archive[i], c = a.client;
      const stp = (a.wiz && a.wiz.steps) || {}; if (!WSTEPS.every(k => stp[k])) return E('stepsmissing', WSTEPS.filter(k => !stp[k]).join(', '));
      if (String(b.confirm || '').trim() !== c.nom) return E('confirmname');
      const np = st.pays.filter(p => p.client_id === id).length;
      st.pays = st.pays.filter(p => p.client_id !== id); st.archive.splice(i, 1);
      logH(st, { op: 'deleted', client_id: id, nom: c.nom, by: whoIs(role), reason: a.meta.reason, note: 'Fiche Hub + ' + np + ' paiement(s) supprimés. Site et Google Sheet intacts.', from: a.meta.mode === 'archived' ? 'Archivé' : 'Retiré du Hub', to: 'Supprimé définitivement', steps: stp });
      await save(st); return lifeOut(st);
    }
    case 'wizget': case 'wizcheck': case 'wizstep': {
      if (role !== 'owner') return E('forbidden');
      const a = (st.archive || []).find(x => x.client.id === String(b.id || '')); if (!a) return E('notfound'); // seulement ce qui est déjà archivé
      a.wiz = a.wiz || { steps: {} };
      if (b.op === 'wizget') return { ok: true, wiz: a.wiz, info: wizInfo(st, a), client: pub(a.client) };
      if (b.op === 'wizcheck') return Object.assign({ ok: true }, WSTEPS.includes(b.what) ? await wizProbe(st, a, b.what) : { state: 'unknown', detail: '' });
      const k = String(b.step || '');
      if (k === 'start') { if (!a.wiz.started) { a.wiz.started = { by: whoIs(role), at: now() }; await save(st); } return { ok: true, wiz: a.wiz, info: wizInfo(st, a) }; }
      if (!WSTEPS.includes(k)) return E('step');
      if (!a.wiz.started) return E('order');
      if (a.wiz.steps[k]) return { ok: true, wiz: a.wiz, info: wizInfo(st, a) }; // déjà confirmé
      if (WSTEPS.indexOf(k) > 0 && !a.wiz.steps[WSTEPS[WSTEPS.indexOf(k) - 1]]) return E('order'); // pas de saut d'étape
      if (b.ack !== true) return E('ack');
      if (k === 'sheet' && b.sheet_url) { const u = String(b.sheet_url).trim().slice(0, 300); if (!/^https:\/\/docs\.google\.com\/spreadsheets\//.test(u)) return E('sheeturl'); a.wiz.sheet_url = u; }
      const pr = await wizProbe(st, a, k), inf = wizInfo(st, a);
      a.wiz.steps[k] = { by: whoIs(role), at: now(), auto: pr.detail, state: pr.state, shared: k === 'vercel' ? inf.shared : undefined };
      await save(st); return { ok: true, wiz: a.wiz, info: inf };
    }
    case 'lifecycle': if (role !== 'owner') return E('forbidden'); return lifeOut(st);
    case 'resetdata': { // remise à zéro des DONNÉES (clients, archive, paiements, historique, Partners). Garde : code admin, équipe, réglages (Vercel, notifications, réglages Partners).
      if (role !== 'owner') return E('forbidden');
      if (String(b.confirm || '').trim() !== 'ZERO') return E('confirmname');
      const was = { clients: st.clients.length, archive: (st.archive || []).length, pays: st.pays.length, partners: st.pt && st.pt.partners ? st.pt.partners.length : 0 };
      // filet de sécurité : copie chiffrée de l'état juste avant (hub/pre-reset-*, jamais purgée automatiquement)
      await put('hub/pre-reset-' + String((st._seq || 0) + 1).padStart(15, '0') + '.bin', enc(st), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/octet-stream' });
      st.clients = []; st.pays = []; st.archive = []; st.history = []; st.intake_log = [];
      if (st.pt) st.pt = { settings: st.pt.settings, partners: [], links: [], refs: [], ledger: [], wds: [], audit: [], notifs: [], lock: {}, refunds: [], pins: {}, requests: [] };
      await save(st); return Object.assign(listOut(st), { reset: was });
    }


    case 'check': {
      const c = find(st, b.id); if (!c) return E('notfound');
      const i = await salon(c, { op: 'info' }); applyInfo(c, i); await save(st);
      return { ok: true, remote: !!i.ok, error: i.ok ? '' : i.error, client: pub(c) };
    }
    case 'checkall': {
      const cs = st.clients.filter(c => c.api_url && c.master_key);
      const rs = await Promise.all(cs.map(c => salon(c, { op: 'info' })));
      cs.forEach((c, k) => applyInfo(c, rs[k])); await save(st); return listOut(st);
    }
    case 'remote': {
      const c = find(st, b.id); if (!c) return E('notfound');
      if (!['ping', 'settrial', 'block', 'unblock', 'paid'].includes(b.rop)) return E('op');
      const body = { op: b.rop };
      if (b.rop === 'settrial') { if (b.days !== undefined) body.days = Number(b.days); if (b.end) body.end = b.end; }
      if (b.contact !== undefined) body.contact = String(b.contact);
      const pid = b.pid ? String(b.pid).slice(0, 40) : '';
      if (b.rop === 'paid' && pid && st.pays.some(p => p.pid === pid)) return { ok: true, client: pub(c), dup: true }; // double validation: ma kaytsjjelch mrtayn
      const r = await salon(c, body); if (!r.ok) return E(r.error || 'net');
      if (b.rop === 'paid' && Number(b.montant) > 0) st.pays.push({ id: id8(), client_id: c.id, date: today(), montant: Number(b.montant), type: b.ptype || 'setup', note: String(b.note || ''), pid });
      if (b.rop !== 'ping') applyInfo(c, await salon(c, { op: 'info' }));
      await save(st); return { ok: true, client: pub(c) };
    }
    case 'deploysite': {
      const c = find(st, b.id); if (!c) return E('notfound');
      const r = await deploySite(st, c); if (!r.ok) return r;
      await save(st); return { ok: true, client: pub(c) };
    }
    case 'addpay': {
      const c = find(st, b.client_id); if (!c) return E('notfound');
      const m = Number(b.montant); if (!(m > 0)) return E('montant');
      st.pays.push({ id: id8(), client_id: c.id, date: isDate(b.date) ? b.date : today(), montant: m, type: String(b.ptype || 'setup'), note: String(b.note || '') });
      await save(st); return listOut(st);
    }
    case 'delpay': { if (P.payLocked(st, b.id)) return E('payref'); st.pays = st.pays.filter(p => p.id !== String(b.id)); await save(st); return listOut(st); }

    case 'addlog': {
      const c = find(st, b.client_id); if (!c) return E('notfound');
      const txt = String(b.txt || '').trim().slice(0, 500); if (!txt) return E('txt');
      c.suivi = c.suivi || []; c.suivi.unshift({ id: id8(), d: now(), type: LOG_TYPES.includes(b.type) ? b.type : 'note', txt, by: role === 'owner' ? 'Admin' : 'Khddam' });
      c.suivi = c.suivi.slice(0, 200); await save(st); return { ok: true, client: pub(c) };
    }
    case 'dellog': {
      const c = find(st, b.client_id); if (!c) return E('notfound');
      c.suivi = (c.suivi || []).filter(x => x.id !== String(b.id)); await save(st); return { ok: true, client: pub(c) };
    }
    case 'teamlist': return { ok: true, team: (st.team || []).map(t => ({ id: t.id, nom: t.nom })) };
    case 'teamsave': {
      const nom = String(b.nom || '').trim().slice(0, 30), p = String(b.npin || ''); if (!nom) return E('nom'); if (!/^\d{4,8}$/.test(p)) return E('pinshort');
      if (okPin(st, p) || teamPin(st, p)) return E('pindup');
      st.team = st.team || []; if (st.team.length >= 10) return E('max');
      const salt = crypto.randomBytes(16).toString('hex'); st.team.push({ id: id8(), nom, salt, hash: hashPin(p, salt) });
      await save(st); return { ok: true, team: st.team.map(t => ({ id: t.id, nom: t.nom })) };
    }
    case 'teamdel': { st.team = (st.team || []).filter(t => t.id !== String(b.id)); await save(st); return { ok: true, team: st.team.map(t => ({ id: t.id, nom: t.nom })) }; }
    case 'export': return { ok: true, data: { exported: now(), clients: st.clients, paiements: st.pays, archive: st.archive || [], history: st.history || [] } };
    case 'pushkey': { if (vapid(st)) await save(st); return { ok: true, key: st.settings.vapid.pub, supported: !!webpush }; }
    case 'pushsub': {
      const s = b.sub; if (!s || !s.endpoint || !s.keys) return E('sub');
      st.push = (st.push || []).filter(x => x.endpoint !== s.endpoint); st.push.push({ endpoint: String(s.endpoint), keys: s.keys, role, at: now() }); st.push = st.push.slice(-20);
      await save(st); return { ok: true, n: st.push.length };
    }
    case 'pushunsub': { st.push = (st.push || []).filter(x => x.endpoint !== String(b.endpoint)); await save(st); return { ok: true }; }
    case 'pushtest': return { ok: true, sent: await notify(st, '✅ Barber Hub', 'Notifications khddamin', 'test') };

    case 'getsettings': return { ok: true, hasToken: !!st.settings.vercel_token, team: st.settings.vercel_team_name || '', user: st.settings.vercel_user || '' };
    case 'savesettings': {
      if (b.clear) { delete st.settings.vercel_token; delete st.settings.vercel_team; delete st.settings.vercel_team_name; delete st.settings.vercel_user; await save(st); return { ok: true, hasToken: false }; }
      const t = String(b.token || '').trim(); if (!t) return E('token');
      const h = { Authorization: 'Bearer ' + t };
      const u = await fetch('https://api.vercel.com/v2/user', { headers: h }); if (!u.ok) return E('badtoken');
      const uj = await u.json();
      let team = '', tn = '';
      try { const r = await fetch('https://api.vercel.com/v2/teams', { headers: h }); const j = await r.json(); if (j.teams && j.teams.length) { team = j.teams[0].id; tn = j.teams[0].slug || j.teams[0].name; } } catch (e) {}
      Object.assign(st.settings, { vercel_token: t, vercel_team: team, vercel_team_name: tn, vercel_user: (uj.user && (uj.user.username || uj.user.email)) || '' });
      await save(st); return { ok: true, hasToken: true, team: tn, user: st.settings.vercel_user };
    }
    case 'changepin': {
      const p = String(b.newpin || ''); if (p.length < 4) return E('pinshort');
      setPin(st, p); await save(st); return { ok: true };
    }
    default: return E('op');
  }
}

/* Vérifie le code admin d'un salon auprès de SON Apps Script (rôle owner uniquement). L'URL vient du Hub, jamais de la requête. */
async function adminVerify(c, pin) {
  if (!c || !/^https:\/\//.test(c.api_url || '')) return false;
  try {
    const r = await fetch(c.api_url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'admin', pin: String(pin), op: 'login' }) });
    const j = await r.json(); return !!(j && j.ok && j.role === 'owner');
  } catch (e) { return false; }
}
P = require('../lib/partners')({ E, waDigits, notify, salon, applyInfo, adminVerify });

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'GET' && req.query && req.query.cron && /vercel-cron/i.test(req.headers['user-agent'] || '')) { let o; try { o = await runCron(); } catch (e) { o = E('server', String(e.message || e).slice(0, 200)); } return res.end(JSON.stringify(o)); }
  if (req.method !== 'POST') { res.statusCode = 405; return res.end('{"ok":false,"error":"method"}'); }
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  b._ip = crypto.createHash('sha256').update(String((req.headers['x-forwarded-for'] || '').split(',')[0].trim())).digest('hex').slice(0, 16);
  if (b.via === 'admin' && typeof b.op === 'string' && b.op.slice(0, 2) === 'p_') res.setHeader('Access-Control-Allow-Origin', '*'); // admin du site du salon (autre domaine) ; authentifié par code admin, pas de cookie
  let out; try { out = await handle(b); } catch (e) { out = E('server', String((e && e.message) || e).slice(0, 200)); }
  res.end(JSON.stringify(out));
};
