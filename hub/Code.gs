/**
 * HUB — platforme dyal mol l-système (Google Apps Script) · v1
 * ---------------------------------------------------------------
 * Had l-script dyalek nta bo7dek (Gmail dyalek). Kaykhzen:
 *   Clients · Paiements  (f Google Sheet li msaweb fiha l-script)
 * W kay-3ayet l-salons (kol salon 3ndo Apps Script dyalo) b "MASTER_KEY" dyalo
 * bach: yjib stats, y3ti essai, ybloki, ywelli "payé".
 *
 * INSTALLATION (mra we7da):
 *  1. Google Sheet jdida (Gmail dyalek) → Extensions → Apps Script → 7ott had l-code.
 *  2. Project Settings → Script properties → zid:  hubpin = code sirri dyalek (6 irqam wla akthar)
 *  3. Deploy → New deployment → Web app → Execute as: Me · Who has access: Anyone → copy URL (/exec)
 *  4. Hett URL f l-dashboard (page Hub) mra we7da.
 *  5. (Site otomatik) Script properties zid:
 *       vercel_token = token mn vercel.com → Settings → Tokens
 *       vercel_team  = team_… (optionnel, ila kan 3ndek team f Vercel)
 */
const HUB_PIN = '';   // khawi = kayqra men Script properties ("hubpin"). Ma t7ottouch hna (repo public)

const SHEETS = {
  Clients:   ['id','nom','ville','telephone','api_url','site_url','admin_pin','master_key','prix_dh','abo_dh','statut','trial_end','cree_le','note','info_json','info_at','site_slug'],
  Paiements: ['id','client_id','date','montant_dh','type','note','cree_le']
};
const EDITABLE = ['nom','ville','telephone','api_url','site_url','admin_pin','master_key','prix_dh','abo_dh','note'];

function sh_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(SHEETS[name]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, SHEETS[name].length).setFontWeight('bold');
  } else if (sh.getLastColumn() < SHEETS[name].length) {
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);   // zid l-colonnes jdad
  }
  return sh;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function id_() { return Utilities.getUuid().slice(0, 8).toUpperCase(); }
function today_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function now_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'); }
function day_(v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(v || '').replace(/^'/, '').trim(); }
function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)); }
function newKey_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 32); }

function rows_(name) {
  const sh = sh_(name), vals = sh.getDataRange().getValues(), head = SHEETS[name];
  return vals.slice(1).map((r, i) => {
    const o = { _row: i + 2 };
    head.forEach((h, j) => o[h] = r[j]);
    return o;
  }).filter(o => String(o.id || '') !== '');
}
function put_(name, o) { sh_(name).appendRow(SHEETS[name].map(h => o[h] === undefined ? '' : o[h])); }
function setRow_(name, row, o) {
  const sh = sh_(name), head = SHEETS[name];
  head.forEach((h, j) => { if (o[h] !== undefined) sh.getRange(row, j + 1).setValue(o[h]); });
}
function clientById_(id) { return rows_('Clients').find(c => String(c.id) === String(id)); }

function pin_() { return PropertiesService.getScriptProperties().getProperty('hubpin') || HUB_PIN || ''; }

/* ---------- appel l-salon (master) ---------- */
function salon_(c, body) {
  if (!c.api_url || !c.master_key) return { ok: false, error: 'noconfig' };
  body.action = 'master'; body.key = String(c.master_key);
  try {
    const r = UrlFetchApp.fetch(String(c.api_url), { method: 'post', contentType: 'text/plain', payload: JSON.stringify(body), muteHttpExceptions: true, followRedirects: true });
    return JSON.parse(r.getContentText());
  } catch (e) { return { ok: false, error: 'net' }; }
}
function statutFrom_(info) {
  if (!info || !info.ok) return '';
  if (info.paid) return 'paye';
  if (info.blocked) return 'bloque';
  const t = info.trial;
  if (!t) return 'libre';
  return t.expired ? 'expire' : 'essai';
}
function applyInfo_(c, info) {
  const o = {};
  if (info && info.ok) {
    o.info_json = JSON.stringify({ salon: info.salon, trial: info.trial, paid: info.paid, blocked: info.blocked, stats: info.stats, team: info.team, v: info.v });
    o.info_at = now_();
    o.statut = statutFrom_(info);
    o.trial_end = info.trial && info.trial.end ? info.trial.end : '';
  } else {
    o.info_at = now_();
    o.info_json = JSON.stringify({ error: (info && info.error) || 'net' });
  }
  setRow_('Clients', c._row, o);
  return o;
}

function pubClient_(c) {
  let info = null; try { info = JSON.parse(c.info_json || 'null'); } catch (e) {}
  return { id: String(c.id), nom: String(c.nom), ville: String(c.ville || ''), telephone: String(c.telephone || '').replace(/^'/, ''),
    api_url: String(c.api_url || ''), site_url: String(c.site_url || ''), admin_pin: String(c.admin_pin || ''), master_key: String(c.master_key || ''),
    prix_dh: Number(c.prix_dh) || 0, abo_dh: Number(c.abo_dh) || 0, statut: String(c.statut || 'nouveau'), trial_end: day_(c.trial_end),
    cree_le: day_(c.cree_le), note: String(c.note || ''), site_slug: String(c.site_slug || ''), info: info, info_at: String(c.info_at || '') };
}

/* ---------- SITE OTOMATIK (Vercel) ---------- */
const SITE_SRC = 'https://raw.githubusercontent.com/rafiayacine12-beep/oussama-barber/main/';
const SITE_FILES = ['index.html', 'admin.html', 'sw.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'vendor/qrcode.js', 'api/ics.js'];
const SITE_TEXT = /\.(html|js|webmanifest)$/;

function vprop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function safe_(s) { return String(s || '').replace(/[\\"'<>&`$\r\n]/g, ' ').replace(/\s+/g, ' ').trim(); }
function waDigits_(p) { let d = String(p || '').replace(/\D/g, ''); if (d.indexOf('0') === 0) d = '212' + d.slice(1); return d; }
function slug_(c) {
  const base = String(c.nom || 'salon').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '') || 'salon';
  return base + '-' + String(c.id).toLowerCase().slice(0, 4);
}
function vurl_(path, extra) {
  const t = vprop_('vercel_team'), q = [];
  if (t) q.push((t.indexOf('team_') === 0 ? 'teamId=' : 'slug=') + encodeURIComponent(t));
  (extra || []).forEach(x => q.push(x));
  return 'https://api.vercel.com' + path + (q.length ? '?' + q.join('&') : '');
}
function vfetch_(method, path, body, extra) {
  const r = UrlFetchApp.fetch(vurl_(path, extra), { method: method, contentType: 'application/json', headers: { Authorization: 'Bearer ' + vprop_('vercel_token') },
    payload: body ? JSON.stringify(body) : undefined, muteHttpExceptions: true });
  let j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  return { code: r.getResponseCode(), json: j };
}
function siteConfigJs_(c, wa) {
  const nom = safe_(c.nom), ville = safe_(c.ville);
  const cfg = { salon: nom, ville: ville, adresse: ville, mapsUrl: 'https://maps.google.com/?q=' + encodeURIComponent((nom + ' ' + ville).trim()),
    whatsapp: wa, telAffiche: String(c.telephone || '').replace(/^'/, ''), apiUrl: String(c.api_url || ''),
    coiffeurs: ['Coiffeur'], promos: [], galerie: [] };
  return 'window.SITE_CONFIG = ' + JSON.stringify(cfg, null, 2) + ';\n';
}
function brand_(t, c, wa, host, slug) {
  const nom = safe_(c.nom), ville = safe_(c.ville);
  return t.split('Barber Junior, Tabriquet Salé').join(nom + (ville ? ', ' + ville : ''))
    .split('Tabriquet, Salé').join(ville || 'Adresse').split('Tabriquet Salé').join(ville)
    .split('Barber Junior').join(nom).split('212655778899').join(wa || '212600000000')
    .split('barber-junior.vercel.app').join(host).split('@barber-junior').join('@' + slug);
}
/* Kay-sayb (wla kay-7ddet) site dyal client f Vercel mn GitHub template + config.js dyalo */
function deploySite_(c) {
  if (!vprop_('vercel_token')) return { ok: false, error: 'novercel' };
  const slug = String(c.site_slug || '') || slug_(c), host = slug + '.vercel.app', wa = waDigits_(c.telephone);
  const res = UrlFetchApp.fetchAll(SITE_FILES.map(f => ({ url: SITE_SRC + f + '?t=' + Date.now(), muteHttpExceptions: true })));
  const files = [];
  for (let i = 0; i < SITE_FILES.length; i++) {
    const f = SITE_FILES[i];
    if (res[i].getResponseCode() !== 200) return { ok: false, error: 'src', detail: f };
    const data = SITE_TEXT.test(f)
      ? Utilities.base64Encode(Utilities.newBlob(brand_(res[i].getContentText('UTF-8'), c, wa, host, slug)).getBytes())
      : Utilities.base64Encode(res[i].getContent());
    files.push({ file: f, data: data, encoding: 'base64' });
  }
  files.push({ file: 'config.js', data: Utilities.base64Encode(Utilities.newBlob(siteConfigJs_(c, wa)).getBytes()), encoding: 'base64' });
  const d = vfetch_('post', '/v13/deployments', { name: slug, files: files, target: 'production', projectSettings: { framework: null } }, ['forceNew=1', 'skipAutoDetectionConfirmation=1']);
  if (d.code >= 300) return { ok: false, error: 'vercel', detail: (d.json.error && d.json.error.message) || ('HTTP ' + d.code) };
  vfetch_('patch', '/v9/projects/' + encodeURIComponent(slug), { ssoProtection: null });   // site public (bla login Vercel)
  let final = host;
  try {
    const p = vfetch_('get', '/v9/projects/' + encodeURIComponent(slug)).json;
    const al = ((p.targets && p.targets.production && p.targets.production.alias) || []).filter(a => /\.vercel\.app$/.test(a) && a.indexOf('-git-') < 0);
    if (al.length) final = al.indexOf(host) >= 0 ? host : al[0];
  } catch (e) {}
  setRow_('Clients', c._row, { site_slug: slug, site_url: 'https://' + final });
  return { ok: true };
}

function doGet() { return json_({ ok: true, hub: 1 }); }

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'json' }); }
  const cache = CacheService.getScriptCache(), fails = Number(cache.get('pinfails') || 0), pin = pin_();
  if (!pin) return json_({ ok: false, error: 'nopin' });
  if (fails >= 8) return json_({ ok: false, error: 'locked' });
  if (String(b.pin || '') !== pin) { cache.put('pinfails', String(fails + 1), 900); return json_({ ok: false, error: 'pin' }); }
  cache.remove('pinfails');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return json_(hub_(b)); } finally { lock.releaseLock(); }
}

function hub_(b) {
  switch (b.op) {
    case 'login': return { ok: true };

    case 'list': return list_();

    case 'save': {                       // créer wla modifier client
      const d = b.data || {};
      let c = d.id ? clientById_(d.id) : null;
      const o = {};
      EDITABLE.forEach(k => { if (d[k] !== undefined) o[k] = (k === 'prix_dh' || k === 'abo_dh') ? (Number(d[k]) || 0) : String(d[k]).trim(); });
      if (o.telephone) o.telephone = "'" + String(o.telephone).replace(/^'/, '');
      if (!c) {
        if (!o.nom) return { ok: false, error: 'nom' };
        const rec = Object.assign({ id: id_(), master_key: newKey_(), prix_dh: 500, abo_dh: 0, statut: 'nouveau', cree_le: today_() }, o);
        put_('Clients', rec);
        return { ok: true, client: pubClient_(clientById_(rec.id)) };
      }
      setRow_('Clients', c._row, o);
      return { ok: true, client: pubClient_(clientById_(c.id)) };
    }

    case 'delete': {
      const c = clientById_(b.id); if (!c) return { ok: false, error: 'notfound' };
      sh_('Clients').deleteRow(c._row);
      return { ok: true };
    }

    case 'check': {                      // info dyal salon we7ed
      const c = clientById_(b.id); if (!c) return { ok: false, error: 'notfound' };
      const info = salon_(c, { op: 'info' });
      applyInfo_(c, info);
      return { ok: true, remote: info.ok, error: info.ok ? '' : info.error, client: pubClient_(clientById_(c.id)) };
    }

    case 'checkall': {                   // info dyal l-salons kamlin f nefs l-wa9t
      const cs = rows_('Clients').filter(c => c.api_url && c.master_key);
      const reqs = cs.map(c => ({ url: String(c.api_url), method: 'post', contentType: 'text/plain',
        payload: JSON.stringify({ action: 'master', key: String(c.master_key), op: 'info' }), muteHttpExceptions: true, followRedirects: true }));
      let res = [];
      try { res = UrlFetchApp.fetchAll(reqs); } catch (e) { res = []; }
      cs.forEach((c, i) => {
        let info = { ok: false, error: 'net' };
        try { info = JSON.parse(res[i].getContentText()); } catch (e) {}
        applyInfo_(c, info);
      });
      return list_();
    }

    case 'remote': {                     // settrial / block / unblock / paid / ping
      const c = clientById_(b.id); if (!c) return { ok: false, error: 'notfound' };
      const allowed = ['ping', 'settrial', 'block', 'unblock', 'paid'];
      if (allowed.indexOf(b.rop) < 0) return { ok: false, error: 'op' };
      const body = { op: b.rop };
      if (b.rop === 'settrial') { if (b.days !== undefined) body.days = Number(b.days); if (b.end) body.end = b.end; }
      if (b.contact !== undefined) body.contact = String(b.contact);
      const r = salon_(c, body);
      if (!r.ok) return { ok: false, error: r.error || 'net' };
      if (b.rop === 'paid' && Number(b.montant) > 0) {
        put_('Paiements', { id: id_(), client_id: c.id, date: today_(), montant_dh: Number(b.montant), type: b.ptype || 'setup', note: String(b.note || ''), cree_le: now_() });
      }
      if (b.rop !== 'ping') applyInfo_(c, salon_(c, { op: 'info' }));
      return { ok: true, client: pubClient_(clientById_(c.id)) };
    }

    case 'deploysite': {                 // sayb site otomatik (wla 7ddet-o b api_url jdid)
      const c = clientById_(b.id); if (!c) return { ok: false, error: 'notfound' };
      const r = deploySite_(c); if (!r.ok) return r;
      return { ok: true, client: pubClient_(clientById_(c.id)) };
    }

    case 'addpay': {
      const c = clientById_(b.client_id); if (!c) return { ok: false, error: 'notfound' };
      const m = Number(b.montant); if (!(m > 0)) return { ok: false, error: 'montant' };
      put_('Paiements', { id: id_(), client_id: c.id, date: isDate_(b.date) ? b.date : today_(), montant_dh: m, type: String(b.ptype || 'setup'), note: String(b.note || ''), cree_le: now_() });
      return list_();
    }
    case 'delpay': {
      const p = rows_('Paiements').find(x => String(x.id) === String(b.id)); if (!p) return { ok: false, error: 'notfound' };
      sh_('Paiements').deleteRow(p._row);
      return list_();
    }
    default: return { ok: false, error: 'op' };
  }
}

function list_() {
  const clients = rows_('Clients').map(pubClient_);
  const pays = rows_('Paiements').map(p => ({ id: String(p.id), client_id: String(p.client_id), date: day_(p.date), montant: Number(p.montant_dh) || 0, type: String(p.type || ''), note: String(p.note || '') }));
  pays.sort((a, b) => a.date < b.date ? 1 : -1);
  return { ok: true, clients: clients, paiements: pays, today: today_() };
}
