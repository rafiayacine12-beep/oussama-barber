// Barber Hub — API (Vercel Function). Data: Vercel Blob (crypté AES-256-GCM). Bla Apps Script, bla Google Sheet.
const crypto = require('crypto');
const { put, list, del } = require('@vercel/blob');

const LEGACY = 'hub/state.bin';
const PREFIX = 'hub/s-';
const SRC = 'https://raw.githubusercontent.com/rafiayacine12-beep/oussama-barber/main/';
const SITE_FILES = ['index.html', 'admin.html', 'sw.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'vendor/qrcode.js', 'affiche.html', 'affiche-bg.jpg', 'api/ics.js'];
const TEXT = /\.(html|js|webmanifest)$/;

/* ---------- storage ---------- */
const key = () => crypto.createHash('sha256').update('barber-hub:' + (process.env.BLOB_READ_WRITE_TOKEN || '')).digest();
function enc(o) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv); const d = Buffer.concat([c.update(JSON.stringify(o), 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]); }
function dec(b) { const x = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); x.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([x.update(b.subarray(28)), x.final()]).toString('utf8')); }
const fresh = () => ({ pin: null, clients: [], pays: [], settings: {}, fails: { n: 0, until: 0 } });
// Kol sauvegarde = fichier jdid b smiya fridda (bla cache stale). L-9raya katakhod l-ajdad.
async function load() {
  const r = await list({ prefix: PREFIX });
  const latest = r.blobs.slice().sort((x, y) => (x.pathname < y.pathname ? 1 : -1))[0];
  let url = latest && latest.url;
  if (!url) { const l = await list({ prefix: LEGACY }); const o = l.blobs.find(x => x.pathname === LEGACY); if (!o) return fresh(); url = o.url + '?v=' + Date.now(); }
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('storage ' + res.status);
  return dec(Buffer.from(await res.arrayBuffer()));
}
async function save(st) {
  const name = PREFIX + String(Date.now()).padStart(15, '0') + '.bin';
  await put(name, enc(st), { access: 'public', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/octet-stream' });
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
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s));
const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
function setPin(st, pin) { const salt = crypto.randomBytes(16).toString('hex'); st.pin = { salt, hash: hashPin(pin, salt) }; }
function okPin(st, pin) { if (!st.pin) return false; const a = Buffer.from(hashPin(pin, st.pin.salt), 'hex'), b = Buffer.from(st.pin.hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); }

function pub(c) {
  return { id: c.id, nom: c.nom, ville: c.ville || '', telephone: c.telephone || '', api_url: c.api_url || '', site_url: c.site_url || '', admin_pin: c.admin_pin || '', master_key: c.master_key,
    prix_dh: c.prix_dh || 0, abo_dh: c.abo_dh || 0, statut: c.statut || 'nouveau', trial_end: c.trial_end || '', cree_le: c.cree_le, note: c.note || '', site_slug: c.site_slug || '', info: c.info || null, info_at: c.info_at || '' };
}
function listOut(st) { return { ok: true, clients: st.clients.map(pub), paiements: st.pays.slice().sort((a, b) => a.date < b.date ? 1 : -1), today: today() }; }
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
function configJs(c, wa) {
  const nom = safe(c.nom), ville = safe(c.ville);
  return 'window.SITE_CONFIG = ' + JSON.stringify({ salon: nom, ville, adresse: ville, mapsUrl: 'https://maps.google.com/?q=' + encodeURIComponent((nom + ' ' + ville).trim()),
    whatsapp: wa, telAffiche: c.telephone || '', apiUrl: c.api_url || '', coiffeurs: ['Coiffeur'], promos: [], galerie: [] }, null, 2) + ';\n';
}
function brand(t, c, wa, host, slug) {
  const nom = safe(c.nom), ville = safe(c.ville);
  return t.split('Barber Junior, Tabriquet Salé').join(nom + (ville ? ', ' + ville : '')).split('Tabriquet, Salé').join(ville || 'Adresse').split('Tabriquet Salé').join(ville)
    .split('Barber Junior').join(nom).split('212655778899').join(wa || '212600000000').split('barber-junior.vercel.app').join(host).split('@barber-junior').join('@' + slug);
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
  return { ok: true };
}

/* ---------- ops ---------- */
async function handle(b) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return E('nostore');
  const st = await load();
  if (b.op === 'status') return { ok: true, setup: !st.pin };
  if (b.op === 'setup') {
    if (st.pin) return E('exists');
    const p = String(b.pin || ''); if (p.length < 4) return E('pinshort');
    setPin(st, p); await save(st); return { ok: true };
  }
  if (!st.pin) return E('nopin');
  if (st.fails.until && Date.now() < st.fails.until) return E('locked');
  if (!okPin(st, b.pin)) {
    st.fails.n = (st.fails.n || 0) + 1; if (st.fails.n >= 8) { st.fails.until = Date.now() + 15 * 60000; st.fails.n = 0; }
    await save(st); return E('pin');
  }
  if (st.fails.n || st.fails.until) { st.fails = { n: 0, until: 0 }; await save(st); }

  switch (b.op) {
    case 'login': return { ok: true };
    case 'list': return listOut(st);

    case 'save': {
      const d = b.data || {}; let c = d.id ? find(st, d.id) : null;
      const o = {};
      ['nom', 'ville', 'telephone', 'api_url', 'site_url', 'admin_pin', 'master_key', 'note'].forEach(k => { if (d[k] !== undefined) o[k] = String(d[k]).trim(); });
      ['prix_dh', 'abo_dh'].forEach(k => { if (d[k] !== undefined) o[k] = Number(d[k]) || 0; });
      if (!c) {
        if (!o.nom) return E('nom');
        c = Object.assign({ id: id8(), master_key: newKey(), prix_dh: 500, abo_dh: 0, statut: 'nouveau', cree_le: today() }, o);
        if (!c.master_key) c.master_key = newKey();
        st.clients.push(c);
      } else Object.assign(c, o);
      await save(st); return { ok: true, client: pub(c) };
    }
    case 'delete': { const n = st.clients.length; st.clients = st.clients.filter(c => c.id !== String(b.id)); if (st.clients.length === n) return E('notfound'); await save(st); return { ok: true }; }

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
    case 'delpay': { st.pays = st.pays.filter(p => p.id !== String(b.id)); await save(st); return listOut(st); }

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

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end('{"ok":false,"error":"method"}'); }
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  let out; try { out = await handle(b); } catch (e) { out = E('server', String((e && e.message) || e).slice(0, 200)); }
  res.end(JSON.stringify(out));
};
