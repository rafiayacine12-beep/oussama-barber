'use strict';
/* BARBER JUNIOR PARTNERS — programme de parrainage.
   Module additif : tout l'état vit dans st.pt (même blob chiffré que le Hub). Aucune donnée existante n'est modifiée.
   Toutes les règles d'argent, d'éligibilité et d'attribution sont ici, côté serveur. */
const crypto = require('crypto');
const DAY = 86400000;
const iso = t => new Date(t == null ? Date.now() : t).toISOString();
const rid = p => p + crypto.randomBytes(4).toString('hex').toUpperCase();
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const casaDate = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
const MAX_OPEN_LINKS = 20;

/* ---------- Code Partner : indépendant du code admin du salon, jamais stocké en clair ----------
   scrypt (N=2^15, r=8, p=1) + sel aléatoire de 16 octets par code, empreinte de 64 octets, comparaison à temps constant.
   Format : scrypt$N$r$p$sel_b64$hash_b64 (les paramètres sont relus à la vérification : on peut les durcir plus tard). */
const SCRYPT = { N: 32768, r: 8, p: 1, len: 64 };
const scrypt = (pw, salt, o) => new Promise((res, rej) => crypto.scrypt(String(pw), salt, o.len, { N: o.N, r: o.r, p: o.p, maxmem: 128 * 1024 * 1024 }, (e, k) => e ? rej(e) : res(k)));
async function hashPin(pin) { const salt = crypto.randomBytes(16), k = await scrypt(pin, salt, SCRYPT); return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), k.toString('base64')].join('$'); }
const DUMMY = 'scrypt$32768$8$1$' + Buffer.alloc(16, 7).toString('base64') + '$' + Buffer.alloc(64, 9).toString('base64');
async function verifyPin(pin, stored) { // même coût de calcul qu'il y ait ou non un code enregistré (pas de fuite par le temps de réponse)
  const f = String(stored || DUMMY).split('$'); if (f[0] !== 'scrypt' || f.length !== 6) return false;
  const o = { N: +f[1], r: +f[2], p: +f[3], len: 64 };
  try { const want = Buffer.from(f[5], 'base64'), got = await scrypt(pin, Buffer.from(f[4], 'base64'), o); return !!stored && want.length === got.length && crypto.timingSafeEqual(want, got); } catch (e) { return false; }
}
const newPartnerPin = () => String(crypto.randomInt(0, 100000000)).padStart(8, '0');
function pinProblem(pin, c) { // règles du code choisi par le partenaire
  pin = String(pin || ''); if (!/^[0-9]{8,12}$/.test(pin)) return 'format';
  if (/^(.)\1+$/.test(pin)) return 'weak';
  const asc = '01234567890123456789', desc = '98765432109876543210'; if (asc.includes(pin) || desc.includes(pin)) return 'weak';
  const dg = String(c && c.telephone || '').replace(/\D/g, ''); if (dg && (dg.endsWith(pin) || pin.endsWith(dg.slice(-8)))) return 'weak';
  if (c && c.admin_pin && pin.includes(String(c.admin_pin))) return 'weak';
  return '';
}

const DEFAULT_METHODS = () => ([
  { id: 'cash', label: 'Cash (remise en main propre)', on: true, fields: [{ k: 'beneficiaire', label: 'Nom du bénéficiaire' }, { k: 'ville', label: 'Ville de remise' }] },
  { id: 'virement', label: 'Virement bancaire', on: true, fields: [{ k: 'titulaire', label: 'Titulaire du compte' }, { k: 'banque', label: 'Banque' }, { k: 'rib', label: 'RIB' }] }
]);
const DEFAULT_SETTINGS = () => ({ status: 'active', commission: 100, minWd: 100, days: 30, eligible: ['paye'], methods: DEFAULT_METHODS(), text: '', updated_at: '', updated_by: '' });

module.exports = function (h) {
  const { E, waDigits, notify, salon, applyInfo } = h;

  function ensure(st) {
    if (!st.pt) st.pt = { settings: DEFAULT_SETTINGS(), partners: [], links: [], refs: [], ledger: [], wds: [], audit: [], notifs: [], lock: {}, refunds: [], pins: {} };
    const pt = st.pt;
    ['partners', 'links', 'refs', 'ledger', 'wds', 'audit', 'notifs', 'refunds', 'requests'].forEach(k => { if (!Array.isArray(pt[k])) pt[k] = []; });
    pt.lock = pt.lock || {}; pt.pins = pt.pins || {};
    pt.settings = Object.assign(DEFAULT_SETTINGS(), pt.settings || {});
    return pt;
  }
  const allClients = st => (st.clients || []).concat((st.archive || []).map(a => a.client));
  const clientById = (st, id) => allClients(st).find(c => c.id === id);
  const audit = (pt, a) => { pt.audit.unshift(Object.assign({ id: rid('A-'), at: iso(), role: 'owner', actor: 'Admin' }, a)); if (pt.audit.length > 3000) pt.audit.length = 3000; };
  function note(pt, pid, key, title, body) {
    if (key && pt.notifs.some(n => n.key === key)) return false;
    pt.notifs.unshift({ id: rid('N-'), partner_id: pid, key: key || '', at: iso(), title, body, read: false });
    if (pt.notifs.length > 400) pt.notifs.length = 400; return true;
  }
  const adminPush = async (st, title, body, tag) => { try { await notify(st, title, body, tag, '/'); } catch (e) {} };
  // Actif = abonnement payé (statut 'paye' venu du Code.gs du salon) ET site réellement déployé ET non bloqué.
  const eligible = (st, c) => !!c && pt0(st).settings.eligible.includes(c.statut) && !!c.site_url && !(c.info && c.info.blocked);
  const pt0 = st => ensure(st);
  const methodsOn = pt => pt.settings.methods.filter(m => m.on);

  const refunded = (pt, payId) => pt.refunds.filter(x => x.pay_id === payId).reduce((n, x) => n + x.amount, 0);
  const netPaid = (st, pt, clientId) => (st.pays || []).filter(x => x.client_id === clientId && x.type === 'setup').reduce((n, x) => n + (Number(x.montant) || 0) - refunded(pt, x.id), 0);
  // Un paiement lié à une commission (ou remboursé) ne peut plus être supprimé du Hub : il faut passer par un remboursement.
  function payLocked(st, payId) {
    const pt = ensure(st), x = (st.pays || []).find(y => y.id === String(payId)); if (!x) return false;
    return pt.refunds.some(r => r.pay_id === x.id) || (x.type === 'setup' && pt.refs.some(r => r.client_id === x.client_id && (r.status === 'qualified' || r.status === 'refunded')));
  }

  /* ---------- wallet : tout est dérivé du ledger ---------- */
  function wallet(pt, pid) {
    let avail = 0, com = 0, rev = 0, adj = false;
    pt.ledger.forEach(l => {
      if (l.partner_id !== pid) return;
      avail += l.amount;
      if (l.type === 'commission') com += l.amount;
      if (l.type === 'reversal') { rev += -l.amount; adj = true; }
      if (l.type === 'adjust') adj = true;
    });
    let pend = 0, paid = 0;
    pt.wds.forEach(w => { if (w.partner_id !== pid) return; if (w.status === 'pending' || w.status === 'processing') pend += w.amount; else if (w.status === 'paid') paid += w.amount; });
    const pr = pt.refs.filter(r => r.partner_id === pid && r.status === 'pending');
    return { available: avail, earned: com - rev, withdrawn: paid, pendingWd: pend, pendingCom: pr.reduce((s, r) => s + r.commission, 0), pendingN: pr.length, negative: avail < 0, adjusted: adj };
  }
  const addLedger = (pt, e) => {
    if (e.ext && pt.ledger.some(l => l.ext === e.ext)) return null; // idempotence
    const l = Object.assign({ id: rid('T-'), at: iso(), currency: 'MAD', status: 'valid', by: 'system' }, e); pt.ledger.push(l); return l;
  };

  /* ---------- authentification partenaire = identité salon existante (téléphone + code admin du salon) ---------- */
  async function authPartner(st, b) {
    if (b.via === 'admin') return authViaAdmin(st, b);
    const pt = ensure(st), ip = String(b._ip || ''), dg = waDigits(b.tel), pin = String(b.pin || '');
    const known = dg.length >= 9 && (st.clients || []).some(x => waDigits(x.telephone) === dg);
    const keys = ['i' + ip, known ? 't' + dg : ''].filter(k => k.length > 1), t = Date.now();
    for (const k of keys) { const L = pt.lock[k]; if (L && L.until && t < L.until) return { err: E('locked') }; }
    const cand = dg.length >= 9 && pin && pin.length <= 64 ? (st.clients || []).find(x => waDigits(x.telephone) === dg) : null;
    const rec = cand && pt.pins[cand.id];
    const good = await verifyPin(pin, rec && rec.h);          // le code ADMIN du salon n'est jamais accepté ici
    const c = good ? cand : null;
    if (!c) {
      keys.forEach(k => { const L = pt.lock[k] || { n: 0, until: 0 }; L.n++; if (L.n >= 10) { L.until = t + 15 * 60000; L.n = 0; } pt.lock[k] = L; });
      const ks = Object.keys(pt.lock); if (ks.length > 500) ks.slice(0, ks.length - 500).forEach(k => delete pt.lock[k]);
      return { err: E('auth'), dirty: true };
    }
    keys.forEach(k => { if (pt.lock[k]) delete pt.lock[k]; });
    return joinPartner(st, pt, c, ip, { must: !!(rec && rec.must_change) });
  }
  function joinPartner(st, pt, c, ip, extra) {
    let p = pt.partners.find(x => x.client_id === c.id);
    if (!p) {
      if (!eligible(st, c)) return { err: E('noteligible') };
      p = { id: rid('P-'), client_id: c.id, status: 'active', created_at: iso(), ip: '' }; pt.partners.push(p);
      audit(pt, { actor: 'Partenaire', role: 'partner', action: 'partner.join', entity: 'partner', entity_id: p.id });
      note(pt, p.id, 'welcome-' + p.id, 'Bienvenue 🎉', 'Vous faites maintenant partie de BARBER JUNIOR PARTNERS.');
    }
    if (ip && !p.ip) p.ip = ip; // 1re IP seulement : évite une écriture d état à chaque lecture
    return Object.assign({ c, p, pt, must: false }, extra);
  }
  const lockHit = (pt, keys, t) => keys.some(k => { const L = pt.lock[k]; return L && L.until && t < L.until; });
  function lockFail(pt, keys, t, max) {
    keys.forEach(k => { const L = pt.lock[k] || { n: 0, until: 0 }; L.n++; if (L.n >= (max || 10)) { L.until = t + 15 * 60000; L.n = 0; } pt.lock[k] = L; });
    const ks = Object.keys(pt.lock); if (ks.length > 500) ks.slice(0, ks.length - 500).forEach(k => delete pt.lock[k]);
  }
  /* Accès depuis l'admin du site du salon : le code admin est vérifié par l'Apps Script du salon lui-même (rôle owner),
     jamais comparé ni stocké ici ; le salon est retrouvé par l'URL Apps Script déjà enregistrée dans le Hub (aucune URL fournie n'est appelée). */
  async function authViaAdmin(st, b) {
    const pt = ensure(st), ip = String(b._ip || ''), pin = String(b.pin || ''), url = String(b.api_url || ''), t = Date.now();
    const cand = url && pin && pin.length <= 64 ? (st.clients || []).find(x => x.api_url && x.api_url === url) : null;
    const keys = ['i' + ip, cand ? 'a' + cand.id : ''].filter(k => k.length > 1);
    if (lockHit(pt, keys, t)) return { err: E('locked') };
    if (!cand && url && pin) return { err: E('unlinked'), dirty: false }; // aucun code n'est deviné ici : pas de verrou // salon absent du Hub (ou URL Apps Script différente)
    const good = cand && h.adminVerify ? await h.adminVerify(cand, pin) : false;
    if (!good) { lockFail(pt, keys, t); return { err: E('auth'), dirty: true }; }
    keys.forEach(k => { if (pt.lock[k]) delete pt.lock[k]; });
    return joinPartner(st, pt, cand, ip, { viaAdmin: true });
  }

  /* ---------- liens à usage unique ---------- */
  const linkOpen = (l, t) => (l.status === 'available' || l.status === 'visited') && t < Date.parse(l.expires_at);
  function genLink(st, b, c, p) {
    const pt = ensure(st), t = Date.now();
    if (pt.settings.status !== 'active') return E('paused');
    if (p.status !== 'active') return E('suspended');
    if (!eligible(st, c)) return E('noteligible');
    const nonce = clip(b.nonce, 40);
    if (nonce) { const dup = pt.links.find(l => l.partner_id === p.id && l.nonce === nonce); if (dup) return { ok: true, link: dup, dup: true }; }
    const mine = pt.links.filter(l => l.partner_id === p.id);
    if (mine.some(l => t - Date.parse(l.created_at) < 3000)) return E('wait');
    if (mine.filter(l => linkOpen(l, t)).length >= MAX_OPEN_LINKS) return E('toomany');
    const l = { id: rid('L-'), partner_id: p.id, token: crypto.randomBytes(24).toString('base64url'), status: 'available', created_at: iso(t), expires_at: iso(t + pt.settings.days * DAY), days: pt.settings.days, first_visit_at: null, claimed_client_id: null, claimed_at: null, ref_id: null, nonce };
    pt.links.push(l);
    audit(pt, { actor: 'Partenaire', role: 'partner', action: 'link.create', entity: 'link', entity_id: l.id });
    note(pt, p.id, 'link-' + l.id, 'Lien généré', 'Un nouveau lien à usage unique est prêt à être partagé.');
    return { ok: true, link: l };
  }
  function linkProblem(st, l, t) {
    const pt = ensure(st);
    if (!l) return 'invalid';
    if (l.status === 'claimed' || l.status === 'qualified' || l.status === 'invalidated') return 'used';
    if (l.status === 'expired' || t >= Date.parse(l.expires_at)) return 'expired';
    if (pt.settings.status !== 'active') return 'paused';
    const p = pt.partners.find(x => x.id === l.partner_id), c = p && clientById(st, p.client_id);
    if (!p || p.status !== 'active' || !eligible(st, c)) return 'partner';
    return '';
  }
  // Visite publique : valide le lien et mémorise la première visite valide. Une visite ne réserve jamais le lien.
  function check(st, b) {
    const pt = ensure(st), t = Date.now();
    const tok = clip(b.token, 80), l = tok ? pt.links.find(x => x.token === tok) : null;
    const why = linkProblem(st, l, t);
    if (why) return { out: { ok: true, valid: false, reason: why }, dirty: false };
    let dirty = false;
    if (!l.first_visit_at) { l.first_visit_at = iso(t); l.status = 'visited'; dirty = true; } // seule la 1re visite valide est mémorisée
    return { out: { ok: true, valid: true, days: pt.settings.days }, dirty };
  }
  // Attribution au moment de l'inscription d'un client réellement nouveau. Retourne un statut ('ok' ou la raison du refus).
  function claim(st, token, client, ctx) {
    const pt = ensure(st), t = Date.now(), tok = clip(token, 80);
    if (!tok) return { status: '' };
    const l = pt.links.find(x => x.token === tok), why = linkProblem(st, l, t);
    if (why) return { status: why };
    if (!ctx.isNew || ctx.phoneTaken) return { status: 'existing' };
    const p = pt.partners.find(x => x.id === l.partner_id), pc = clientById(st, p.client_id);
    if (pc && (pc.id === client.id || waDigits(pc.telephone) === waDigits(client.telephone))) return { status: 'self' };
    if (pt.refs.some(r => r.client_id === client.id)) return { status: 'existing' };
    const fv = l.first_visit_at ? Date.parse(l.first_visit_at) : t;
    const deadline = fv + l.days * DAY;
    if (t > deadline) { l.status = 'expired'; return { status: 'expired' }; }
    l.first_visit_at = l.first_visit_at || iso(t);
    l.status = 'claimed'; l.claimed_client_id = client.id; l.claimed_at = iso(t);
    const flags = [];
    const pa = pc && pc.intake && pc.intake.adresse, ca = client.intake && client.intake.adresse;
    if (pa && ca && pa.toLowerCase() === ca.toLowerCase()) flags.push('meme_adresse');
    if (pc && client.nom && pc.nom && client.nom.toLowerCase() === pc.nom.toLowerCase()) flags.push('meme_nom');
    if (ctx.ip && p.ip && ctx.ip === p.ip) flags.push('meme_ip');
    const r = { id: rid('R-'), partner_id: p.id, link_id: l.id, client_id: client.id, registered_at: iso(t), attributed_at: iso(t), deadline: iso(deadline), commission: pt.settings.commission, paid_on: null, activated_at: null, status: 'pending', qualified_at: null, flags };
    l.ref_id = r.id; pt.refs.push(r);
    audit(pt, { actor: 'Système', role: 'system', action: 'referral.attribute', entity: 'referral', entity_id: r.id, new: { link: l.id, partner: p.id, flags } });
    note(pt, p.id, 'ref-' + r.id, 'Nouveau parrainage', 'Un de vos liens vient d’être utilisé par un nouveau salon. Il doit payer et activer son site avant le ' + casaDate(deadline) + '.');
    return { status: 'ok', ref: r, flags };
  }

  /* Trace d'un lien fourni mais NON attribué (brûlé, expiré, client existant...) : visible dans l'Audit pour rattrapage. */
  function missed(st, token, client, status) {
    const pt = ensure(st), tok = clip(token, 80), l = pt.links.find(x => x.token === tok), p = l && pt.partners.find(x => x.id === l.partner_id);
    const pc = p && clientById(st, p.client_id);
    audit(pt, { actor: 'Système', role: 'system', action: 'referral.missed', entity: 'client', entity_id: client.id, reason: 'Lien non attribué (' + status + ') · client ' + (client.nom || '') + ' · lien de ' + (pc ? pc.nom : '?'), new: { reason: status, link: l ? l.id : null, partner: p ? p.id : null, partner_nom: pc ? pc.nom : null, client_nom: client.nom || '' } });
    return { partner_nom: pc ? pc.nom : '' };
  }

  /* ---------- code partenaire personnel (ex. IMAD-7K) : alternative durable au lien à usage unique ---------- */
  function partnerCode(st, p) {
    const pt = ensure(st); if (p.code) return p.code;
    const c = clientById(st, p.client_id) || {}, base = String(c.nom || 'PART').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4).padEnd(4, 'X');
    const al = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let code;
    do { code = base + '-' + al[crypto.randomInt(al.length)] + al[crypto.randomInt(al.length)]; } while (pt.partners.some(x => x.code === code));
    p.code = code; return code;
  }
  function findPartnerByText(st, text) {
    const pt = ensure(st), t = String(text || '').trim(); if (!t) return null;
    const norm = t.toUpperCase().replace(/\s+/g, '');
    let p = pt.partners.find(x => x.code && x.code.replace(/-/g, '') === norm.replace(/-/g, '') && p_active(x));
    if (p) return p;
    const d = waDigits(t); if (d.length >= 9) p = pt.partners.find(x => { const c = clientById(st, x.client_id); return c && waDigits(c.telephone).endsWith(d.slice(-9)) && p_active(x); });
    return p || null;
  }
  const p_active = x => x.status === 'active';
  /* Demande de rattachement (à valider par l'admin) : client qui dit avoir été recommandé, ou lien brûlé/expiré. Jamais d'attribution automatique. */
  function addRequest(st, client, partner, text, source) {
    const pt = ensure(st);
    if (pt.refs.some(r => r.client_id === client.id) || pt.requests.some(q => q.client_id === client.id && q.status === 'open')) return null;
    if (partner) { const pc = clientById(st, partner.client_id); if (pc && (pc.id === client.id || waDigits(pc.telephone) === waDigits(client.telephone))) return null; }
    const q = { id: rid('Q-'), client_id: client.id, partner_id: partner ? partner.id : null, text: clip(text, 120), source, status: 'open', at: iso() };
    pt.requests.push(q);
    audit(pt, { actor: 'Système', role: 'system', action: 'referral.request', entity: 'client', entity_id: client.id, reason: 'Demande de rattachement (' + source + ') · client ' + (client.nom || '') + ' · ' + (partner ? 'partenaire ' + ((clientById(st, partner.client_id) || {}).nom || '?') : 'partenaire à identifier') + (q.text ? ' · « ' + q.text + ' »' : '') });
    return q;
  }
  /* Appelé par l'inscription : lien fourni mais non attribué, et/ou champ « qui vous a recommandé ? ». */
  function afterIntake(st, b, client, refRes, ctx) {
    const pt = ensure(st); let partner_nom = '', kind = '', q = null;
    if (b.ref && refRes.status && refRes.status !== 'ok') {
      const l = pt.links.find(x => x.token === clip(b.ref, 80)), pp = l && pt.partners.find(x => x.id === l.partner_id);
      missed(st, b.ref, client, refRes.status); kind = 'missed'; partner_nom = pp ? ((clientById(st, pp.client_id) || {}).nom || '') : '';
      if (pp && ctx.isNew && !ctx.phoneTaken && ['used', 'expired'].indexOf(refRes.status) >= 0) q = addRequest(st, client, pp, '', 'lien ' + refRes.status);
    }
    const rec = clip(b.rec, 80);
    if (refRes.status !== 'ok' && rec && ctx.isNew && !ctx.phoneTaken && !q) { const pp = findPartnerByText(st, rec); q = addRequest(st, client, pp, rec, 'formulaire'); if (q) { kind = kind || 'request'; partner_nom = partner_nom || (pp ? ((clientById(st, pp.client_id) || {}).nom || '') : ''); } }
    return { kind, partner_nom, request: q };
  }

  /* ---------- qualification : paiement complet + site activé avant l'échéance ---------- */
  async function sweep(st) {
    const pt = ensure(st); let changed = false; const t = Date.now(); const push = [];
    pt.links.forEach(l => { if ((l.status === 'available' || l.status === 'visited') && t >= Date.parse(l.expires_at)) { l.status = 'expired'; changed = true; } });
    for (const r of pt.refs) {
      if (r.status !== 'pending') continue;
      const c = clientById(st, r.client_id), dl = Date.parse(r.deadline);
      if (c) {
        const sp = (st.pays || []).filter(x => x.client_id === c.id && x.type === 'setup').sort((a, b) => (a.date < b.date ? -1 : 1));
        const need = Number(c.prix_dh) || 0; let acc = 0, on = null;
        for (const x of sp) { acc += (Number(x.montant) || 0) - refunded(pt, x.id); if (need > 0 && acc >= need) { on = x.date; break; } }
        if (on !== r.paid_on) { r.paid_on = on; changed = true; }
        const act = !!(c.site_url && c.statut === 'paye');
        if (act && !r.activated_at) { r.activated_at = iso(t); changed = true; }
        if (!act && r.activated_at) { r.activated_at = null; changed = true; }
        if (r.paid_on && r.activated_at && r.paid_on <= casaDate(dl) && Date.parse(r.activated_at) <= dl) {
          const dup = pt.refs.some(o => o !== r && o.client_id === r.client_id && o.status === 'qualified');
          const l = addLedger(pt, { partner_id: r.partner_id, ref_id: r.id, type: 'commission', amount: r.commission, ext: 'COM-' + r.client_id, desc: 'Commission - Nouveau client' });
          r.status = dup || !l ? 'void' : 'qualified'; r.qualified_at = iso(t); changed = true;
          const lk = pt.links.find(x => x.id === r.link_id); if (lk && r.status === 'qualified') lk.status = 'qualified';
          if (r.status === 'qualified') {
            audit(pt, { actor: 'Système', role: 'system', action: 'referral.qualify', entity: 'referral', entity_id: r.id, new: { amount: r.commission } });
            note(pt, r.partner_id, 'qual-' + r.id, 'Commission créditée 💰', '+' + r.commission + ' DH ont été ajoutés à votre solde.');
            push.push(['✅ Parrainage qualifié', (c.nom || '') + ' · +' + r.commission + ' DH', 'ptq-' + r.id]);
          }
          continue;
        }
      }
      if (t > dl) {
        r.status = 'expired'; changed = true;
        const lk = pt.links.find(x => x.id === r.link_id); if (lk) lk.status = 'expired';
        audit(pt, { actor: 'Système', role: 'system', action: 'referral.expire', entity: 'referral', entity_id: r.id });
        note(pt, r.partner_id, 'exp-' + r.id, 'Parrainage expiré', 'Un parrainage n’a pas été finalisé dans le délai prévu.');
      }
    }
    for (const x of push) await adminPush(st, x[0], x[1], x[2]);
    return changed;
  }

  /* ---------- données partenaire (anonymes) ---------- */
  const WD_LABEL = { pending: 'En attente', processing: 'En cours', paid: 'Payé', rejected: 'Rejeté' };
  function publicSettings(st) {
    const pt = ensure(st), s = pt.settings;
    return { status: s.status, commission: s.commission, minWd: s.minWd, days: s.days, text: s.text, methods: methodsOn(pt).map(m => ({ id: m.id, label: m.label, fields: m.fields })) };
  }
  const maskName = n => String(n || '').trim().split(/\s+/).filter(Boolean).map(w => (w.length <= 2 ? w[0] : w.slice(0, 2)) + '***').join(' ');
  function partnerData(st, c, p) {
    const pt = ensure(st), s = pt.settings, t = Date.now(); partnerCode(st, p);
    const links = pt.links.filter(l => l.partner_id === p.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const refs = pt.refs.filter(r => r.partner_id === p.id);
    const refOf = l => refs.find(r => r.id === l.ref_id);
    const lk = links.map((l, i) => {
      const r = refOf(l);
      const result = !r ? '—' : r.status === 'qualified' ? 'Qualifié' : r.status === 'expired' ? 'Expiré' : r.status === 'refunded' ? 'Annulé' : 'En attente';
      const o = { id: l.id, n: links.length - i, token: l.token, status: l.status, created_at: l.created_at, expires_at: l.expires_at, claimed: !!l.claimed_at, result, deadline: r ? r.deadline : null };
      if (r) { // suivi du filleul : nom du salon seulement (jamais téléphone ni coordonnées), état du paiement et du site
        const rc = clientById(st, r.client_id) || {}, prix = Number(rc.prix_dh) || 0, net = netPaid(st, pt, r.client_id);
        const pay = net <= 0 ? 'aucun' : (prix > 0 && net >= prix) ? 'complet' : 'partiel', site = !!(rc.site_url && rc.statut === 'paye');
        const phase = r.status === 'qualified' ? 'done' : (r.status === 'refunded' || r.status === 'expired') ? 'cancel' : pay === 'complet' ? (site ? 'due' : 'wait_site') : (pay === 'partiel' || (rc.statut && rc.statut !== 'nouveau')) ? 'wait_pay' : 'new';
        Object.assign(o, { name: maskName(rc.nom), reg_at: r.registered_at || r.attributed_at || null, pay, site_active: site, phase, commission: r.commission });
      }
      return o;
    });
    const hist = [];
    pt.ledger.forEach(l => { if (l.partner_id === p.id && l.type === 'commission') hist.push({ at: l.at, type: 'Commission - Nouveau client', amount: l.amount, status: 'Validé', ref: '#' + l.id, kind: 'earn', done: true }); });
    pt.wds.forEach(w => { if (w.partner_id === p.id) hist.push({ at: w.requested_at, type: w.status === 'paid' ? 'Retrait payé' : 'Retrait demandé', amount: -w.amount, status: WD_LABEL[w.status], ref: '#' + w.id, kind: 'wd', done: w.status === 'paid' || w.status === 'rejected' }); });
    hist.sort((a, b) => (a.at < b.at ? 1 : -1));
    const day = {}; const from = t - 29 * DAY;
    refs.forEach(r => { const d = casaDate(Date.parse(r.attributed_at)); if (Date.parse(r.attributed_at) >= from) day[d] = (day[d] || 0) + 1; });
    const chart = []; for (let i = 29; i >= 0; i--) { const d = casaDate(t - i * DAY); chart.push({ d, n: day[d] || 0 }); }
    const q = refs.filter(r => r.status === 'qualified' || r.status === 'refunded').length;
    return {
      ok: true,
      me: { code: p.id, ref_code: p.code, status: p.status, eligible: eligible(st, c), since: p.created_at, salon: c.nom, has_code: !!pt.pins[c.id] },
      program: publicSettings(st),
      wallet: wallet(pt, p.id),
      stats: { links: links.length, referred: refs.length, qualified: q, pending: refs.filter(r => r.status === 'pending').length, expired: refs.filter(r => r.status === 'expired').length, commissions: pt.ledger.filter(l => l.partner_id === p.id && l.type === 'commission').length, available: lk.filter(l => l.status === 'available' || l.status === 'visited').length },
      links: lk, history: hist, chart,
      wds: pt.wds.filter(w => w.partner_id === p.id).sort((a, b) => (a.requested_at < b.requested_at ? 1 : -1)).map(w => ({ id: w.id, amount: w.amount, method: w.method, details: w.details, status: w.status, label: WD_LABEL[w.status], requested_at: w.requested_at, paid_at: w.paid_at, reference: w.status === 'paid' ? w.reference : '', reason: w.status === 'rejected' ? w.reason : '', editable: w.status === 'pending' })),
      notifs: pt.notifs.filter(n => n.partner_id === p.id).slice(0, 30).map(n => ({ id: n.id, at: n.at, title: n.title, body: n.body, read: n.read }))
    };
  }

  /* ---------- retraits ---------- */
  function cleanDetails(pt, methodId, d) {
    const m = pt.settings.methods.find(x => x.id === methodId && x.on); if (!m) return { err: 'method' };
    const out = {}; d = d && typeof d === 'object' ? d : {};
    for (const f of m.fields) { const v = clip(d[f.k], 120); if (!v) return { err: 'detail', field: f.k }; out[f.k] = v; }
    return { m, out };
  }
  async function requestWd(st, b, p) {
    const pt = ensure(st), amount = Math.floor(Number(b.amount)), w = wallet(pt, p.id);
    if (!(amount >= pt.settings.minWd)) return E('min');
    if (amount > w.available) return E('balance');
    const cd = cleanDetails(pt, String(b.method || ''), b.details); if (cd.err) return E(cd.err, cd.field);
    const mine = pt.wds.filter(x => x.partner_id === p.id);
    if (mine.filter(x => x.status === 'pending' || x.status === 'processing').length >= 5) return E('toomany');
    const nonce = clip(b.nonce, 40);
    if (nonce) { const dup = mine.find(x => x.nonce === nonce); if (dup) return { ok: true, dup: true, id: dup.id }; }
    const x = { id: rid('WD-'), partner_id: p.id, amount, method: cd.m.id, details: cd.out, status: 'pending', requested_at: iso(), processed_at: null, paid_at: null, reason: '', reference: '', by: '', edits: [], nonce };
    pt.wds.push(x);
    addLedger(pt, { partner_id: p.id, type: 'wd_reserve', amount: -amount, wd_id: x.id, ext: 'WDR-' + x.id, desc: 'Retrait demandé' });
    audit(pt, { actor: 'Partenaire', role: 'partner', action: 'withdrawal.request', entity: 'withdrawal', entity_id: x.id, new: { amount, method: cd.m.id } });
    note(pt, p.id, 'wd-' + x.id, 'Retrait envoyé', 'Votre demande de ' + amount + ' DH est en attente de traitement.');
    await adminPush(st, '💸 Demande de retrait', amount + ' DH · ' + cd.m.label, 'wd-' + x.id);
    return { ok: true, id: x.id };
  }
  function editWd(st, b, p) {
    const pt = ensure(st), x = pt.wds.find(y => y.id === String(b.id) && y.partner_id === p.id); if (!x) return E('notfound');
    if (x.status !== 'pending') return E('locked_wd');
    const cd = cleanDetails(pt, String(b.method || ''), b.details); if (cd.err) return E(cd.err, cd.field);
    x.edits.push({ at: iso(), method: x.method, details: x.details }); x.method = cd.m.id; x.details = cd.out;
    audit(pt, { actor: 'Partenaire', role: 'partner', action: 'withdrawal.edit', entity: 'withdrawal', entity_id: x.id });
    return { ok: true };
  }

  /* ---------- point d'entrée public / partenaire ---------- */
  // Retourne { out, dirty } ; dirty => le Hub sauvegarde l'état.
  async function handlePartner(st, b) {
    const pt = ensure(st);
    if (b.op === 'p_settings') return { out: Object.assign({ ok: true }, publicSettings(st)), dirty: false };
    if (b.op === 'p_check') return check(st, b);
    const snap = JSON.stringify(pt);
    const a = await authPartner(st, b); if (a.err) return { out: a.err, dirty: !!a.dirty };
    const { c, p } = a; let out;
    if (a.must && b.op !== 'p_login' && b.op !== 'p_pin_change') return { out: E('mustchange'), dirty: JSON.stringify(pt) !== snap };
    if (a.viaAdmin && ['p_login', 'p_data', 'p_gen', 'p_read', 'p_wd', 'p_wd_edit'].indexOf(b.op) < 0) return { out: E('op'), dirty: JSON.stringify(pt) !== snap };
    if (a.viaAdmin && b.op === 'p_wd') { // retrait depuis l'admin du salon : protégé par le Code Partner s'il existe
      const rec = pt.pins[c.id], t0 = Date.now(), wk = ['w' + c.id];
      if (rec) {
        if (lockHit(pt, wk, t0)) return { out: E('locked'), dirty: false };
        if (!(await verifyPin(String(b.partner_pin || '').slice(0, 64), rec.h))) { lockFail(pt, wk, t0, 5); return { out: E('partner_pin'), dirty: true }; }
        delete pt.lock[wk[0]];
      }
    }
    switch (b.op) {
      case 'p_login': case 'p_data': out = null; break;
      case 'p_pin_change': {
        const why = pinProblem(b.new_pin, c); if (why) return { out: E('invalid', 'pin_' + why), dirty: JSON.stringify(pt) !== snap };
        if (String(b.new_pin) === String(b.pin)) return { out: E('invalid', 'pin_same'), dirty: JSON.stringify(pt) !== snap };
        pt.pins[c.id] = { h: await hashPin(b.new_pin), must_change: false, at: iso(), by: 'partner' };
        audit(pt, { actor: 'Partenaire', role: 'partner', action: 'partner_pin.change', entity: 'partner', entity_id: p.id, reason: '' });
        note(pt, p.id, 'pin-' + Date.now(), 'Code modifié', 'Votre code Partner a été modifié. Si ce n\'est pas vous, contactez l\'administrateur.');
        return { out: { ok: true, changed: true }, dirty: true };
      }
      case 'p_gen': {
        // Éligibilité vérifiée en direct auprès du salon (Apps Script) avant de créer un lien ; si le salon est injoignable on garde le dernier statut connu (rafraîchi chaque jour par le cron).
        if (c.api_url && c.master_key && salon && applyInfo) { try { const r = await salon(c, { op: 'info' }); if (r && r.ok) applyInfo(c, r); } catch (e) {} }
        out = genLink(st, b, c, p); if (out.ok) out = { ok: true, token: out.link.token, id: out.link.id }; break;
      }
      case 'p_wd': out = await requestWd(st, b, p);
        if (out && out.ok && !out.dup && a.viaAdmin) { const w = pt.wds.find(x => x.id === out.id); if (w) { w.via = pt.pins[c.id] ? 'admin+code' : 'admin'; audit(pt, { actor: 'Partenaire', role: 'partner', action: 'withdrawal.via_admin', entity: 'withdrawal', entity_id: w.id, new: { via: w.via } }); } }
        break;
      case 'p_wd_edit': out = editWd(st, b, p); break;
      case 'p_read': pt.notifs.forEach(n => { if (n.partner_id === p.id) n.read = true; }); out = { ok: true }; break;
      default: return { out: E('op'), dirty: false };
    }
    if (out && !out.ok) return { out, dirty: JSON.stringify(pt) !== snap || b.op === 'p_gen' };
    await sweep(st);
    return { out: Object.assign(partnerData(st, c, p), a.must ? { must_change: true } : {}, out && out.token ? { token: out.token, newId: out.id } : (out && out.id ? { wdId: out.id } : {})), dirty: JSON.stringify(pt) !== snap || b.op === 'p_gen' };
  }

  /* ---------- administration (rôle owner uniquement : vérifié dans hub.js) ---------- */
  /* ---------- résumé parrainage par salon (fiche client du Hub, owner only) : jamais de token, de PIN ni de hash ---------- */
  function parrainage(st) {
    const pt = ensure(st), out = {};
    pt.refs.forEach(r => {
      const p = pt.partners.find(x => x.id === r.partner_id), pc = p && clientById(st, p.client_id), l = pt.links.find(x => x.id === r.link_id) || {};
      const sp = (st.pays || []).filter(x => x.client_id === r.client_id && x.type === 'setup').sort((a, b) => ((a.date || '') < (b.date || '') ? -1 : 1));
      const c = clientById(st, r.client_id) || {}, paid = sp.reduce((n, x) => n + (Number(x.montant) || 0), 0), net = netPaid(st, pt, r.client_id);
      const rfs = pt.refunds.filter(x => x.ref_id === r.id);
      const cstat = r.status === 'qualified' ? 'qualifie' : r.status === 'pending' ? 'attente' : 'annulee';
      out[r.client_id] = {
        ref_id: r.id, partner_nom: pc ? pc.nom : '—', partner_id: r.partner_id, link_id: r.link_id,
        registered_at: r.registered_at, first_visit_at: l.first_visit_at || null, deadline: r.deadline,
        prix_dh: Number(c.prix_dh) || 0, paid, net, last_pay_at: sp.length ? sp[sp.length - 1].date : null,
        pay_status: net <= 0 ? 'aucun' : net >= (Number(c.prix_dh) || 0) && (Number(c.prix_dh) || 0) > 0 ? 'complet' : 'partiel',
        site_active: !!(c.site_url && c.statut === 'paye'), site_url: c.site_url || '', activated_at: r.activated_at,
        commission: r.commission, cstat, status: r.status, qualified_at: r.qualified_at || null,
        refunds: rfs.map(x => ({ reference: x.reference, amount: x.amount, kind: x.kind, at: x.at, reversal: !!x.reversal })),
        flags: r.flags || []
      };
    });
    return out;
  }
  function adminOverview(st) {
    const pt = ensure(st), nm = id => { const p = pt.partners.find(x => x.id === id), c = p && clientById(st, p.client_id); return c ? c.nom : '—'; };
    const partners = pt.partners.map(p => {
      const c = clientById(st, p.client_id) || {}, w = wallet(pt, p.id), refs = pt.refs.filter(r => r.partner_id === p.id);
      return { id: p.id, code: p.code || '', client_id: p.client_id, nom: c.nom || '—', ville: c.ville || '', tel: c.telephone || '', statut_salon: c.statut || '', eligible: eligible(st, c), status: p.status, since: p.created_at, wallet: w, links: pt.links.filter(l => l.partner_id === p.id).length, refs: refs.length, qualified: refs.filter(r => r.status === 'qualified').length, flags: refs.reduce((n, r) => n + (r.flags || []).length, 0) };
    });
    const refs = pt.refs.slice().sort((a, b) => (a.attributed_at < b.attributed_at ? 1 : -1)).map(r => { const c = clientById(st, r.client_id) || {}; return { id: r.id, partner: nm(r.partner_id), partner_id: r.partner_id, link: r.link_id, client: c.nom || '—', client_id: r.client_id, attributed_at: r.attributed_at, deadline: r.deadline, paid_on: r.paid_on, activated_at: r.activated_at, status: r.status, qualified_at: r.qualified_at, commission: r.commission, flags: r.flags || [], pays: (st.pays || []).filter(x => x.client_id === r.client_id && x.type === 'setup').map(x => ({ id: x.id, date: x.date, montant: x.montant, refunded: refunded(pt, x.id) })), refunds: pt.refunds.filter(x => x.ref_id === r.id).map(x => ({ id: x.id, reference: x.reference, amount: x.amount, kind: x.kind, at: x.at, pay_id: x.pay_id, reversal: !!x.reversal })) }; });
    const wds = pt.wds.slice().sort((a, b) => (a.requested_at < b.requested_at ? 1 : -1)).map(x => Object.assign({}, x, { partner: nm(x.partner_id), nonce: undefined }));
    const neg = partners.filter(p => p.wallet.negative);
    const sum = (f) => pt.ledger.filter(f).reduce((s, l) => s + l.amount, 0);
    return {
      ok: true, settings: pt.settings,
      requests: pt.requests.filter(q => q.status === 'open').map(q => { const c = clientById(st, q.client_id) || {}; return { id: q.id, client_id: q.client_id, client: c.nom || '—', partner_id: q.partner_id, partner: q.partner_id ? nm(q.partner_id) : '', text: q.text, source: q.source, at: q.at }; }),
      clients: (st.clients || []).filter(c => waDigits(c.telephone).length >= 9).map(c => ({ id: c.id, nom: c.nom, ville: c.ville || '', statut: c.statut, eligible: eligible(st, c), has_pin: !!pt.pins[c.id] })),
      stats: { partners: partners.length, active: partners.filter(p => p.status === 'active').length, suspended: partners.filter(p => p.status === 'suspended').length, links: pt.links.length, claimed: pt.links.filter(l => l.claimed_at).length, qualified: pt.refs.filter(r => r.status === 'qualified').length, pending: pt.refs.filter(r => r.status === 'pending').length, commissions: sum(l => l.type === 'commission'), paid: pt.wds.filter(w => w.status === 'paid').reduce((s, w) => s + w.amount, 0), pendingWd: pt.wds.filter(w => w.status === 'pending' || w.status === 'processing').length, reversals: pt.ledger.filter(l => l.type === 'reversal').length, flagged: pt.refs.filter(r => (r.flags || []).length).length, negative: neg.length },
      partners, refs, wds, audit: pt.audit.slice(0, 200), links: pt.links.map(l => ({ id: l.id, partner: nm(l.partner_id), status: l.status, created_at: l.created_at, expires_at: l.expires_at, first_visit_at: l.first_visit_at, claimed_at: l.claimed_at }))
    };
  }
  async function attachCore(st, partnerId, clientId, reason, A, who, extra) {
    const pt = ensure(st);
    const p = pt.partners.find(x => x.id === partnerId); if (!p) return { err: 'notfound' };
      if (p.status !== 'active') return { err: 'partner' };
      const c = (st.clients || []).find(x => x.id === clientId); if (!c) return { err: 'notfound' };
      const pc = clientById(st, p.client_id);
      if (pc && (pc.id === c.id || waDigits(pc.telephone) === waDigits(c.telephone))) return { err: 'self' };
      if (pt.refs.some(r => r.client_id === c.id)) return { err: 'existing' };
      const t = Date.now(), deadline = t + pt.settings.days * DAY;
      const l = { id: rid('L-'), partner_id: p.id, token: crypto.randomBytes(24).toString('base64url'), status: 'claimed', created_at: iso(t), expires_at: iso(deadline), days: pt.settings.days, first_visit_at: iso(t), claimed_client_id: c.id, claimed_at: iso(t), ref_id: null, nonce: '', manual: true };
      const r = { id: rid('R-'), partner_id: p.id, link_id: l.id, client_id: c.id, registered_at: iso(t), attributed_at: iso(t), deadline: iso(deadline), commission: pt.settings.commission, paid_on: null, activated_at: null, status: 'pending', qualified_at: null, flags: [], manual: true, manual_by: who, manual_reason: reason };
      l.ref_id = r.id; pt.links.push(l); pt.refs.push(r);
      audit(pt, Object.assign({ action: 'referral.attach', entity: 'referral', entity_id: r.id, new: { partner: p.id, client: c.id, manual: true }, reason }, A));
      note(pt, p.id, 'ref-' + r.id, 'Nouveau parrainage', 'Un salon a été rattaché à votre compte par l’administration. Il doit payer et activer son site avant le ' + casaDate(deadline) + '.');
      await sweep(st);
    return { ok: true, ref: r };
  }

  async function handleAdmin(st, b, role) {
    const pt = ensure(st), who = role === 'owner' ? 'Admin' : 'Équipe';
    if (b.op === 'pa_overview') { const ch = await sweep(st); return { out: adminOverview(st), dirty: ch }; }
    if (b.op !== 'pa_act') return { out: E('op'), dirty: false };
    const A = { actor: who, role }, reason = clip(b.reason, 300);
    switch (b.act) {
      case 'pin_issue': {
        // Création / réinitialisation du code Partner. Le code est généré ici, affiché UNE seule fois à l'admin, jamais stocké en clair.
        const c = (st.clients || []).find(x => x.id === String(b.client_id)); if (!c) return { out: E('notfound'), dirty: false };
        if (waDigits(c.telephone).length < 9) return { out: E('invalid', 'tel'), dirty: false };
        const pin = newPartnerPin(), had = !!pt.pins[c.id];
        pt.pins[c.id] = { h: await hashPin(pin), must_change: true, at: iso(), by: who };
        Object.keys(pt.lock).filter(k => k === 't' + waDigits(c.telephone)).forEach(k => delete pt.lock[k]);
        audit(pt, Object.assign({ action: had ? 'partner_pin.reset' : 'partner_pin.create', entity: 'client', entity_id: c.id, reason }, A));
        return { out: Object.assign(adminOverview(st), { issued: { client_id: c.id, nom: c.nom, tel: c.telephone, pin } }), dirty: true };
      }
      case 'pin_revoke': {
        const c = (st.clients || []).find(x => x.id === String(b.client_id)); if (!c || !pt.pins[c.id]) return { out: E('notfound'), dirty: false };
        delete pt.pins[c.id]; audit(pt, Object.assign({ action: 'partner_pin.revoke', entity: 'client', entity_id: c.id, reason }, A)); break;
      }
      case 'pause': case 'resume': {
        const old = pt.settings.status; pt.settings.status = b.act === 'pause' ? 'paused' : 'active'; pt.settings.updated_at = iso(); pt.settings.updated_by = who;
        audit(pt, Object.assign({ action: 'program.' + b.act, entity: 'settings', entity_id: 'program', old, new: pt.settings.status, reason }, A)); break;
      }
      case 'settings': {
        const s = pt.settings, old = JSON.parse(JSON.stringify(s)), n = b.s || {};
        const num = (v, lo, hi) => { v = Math.floor(Number(v)); return v >= lo && v <= hi ? v : null; };
        const c = n.commission !== undefined ? num(n.commission, 1, 100000) : s.commission, m = n.minWd !== undefined ? num(n.minWd, 1, 1000000) : s.minWd, d = n.days !== undefined ? num(n.days, 1, 365) : s.days;
        if (c === null || m === null || d === null) return { out: E('invalid'), dirty: false };
        s.commission = c; s.minWd = m; s.days = d; // ne touche pas aux liens/parrainages existants (ils gardent leurs valeurs)
        if (typeof n.text === 'string') s.text = clip(n.text, 600);
        if (Array.isArray(n.methods)) {
          const ms = n.methods.slice(0, 8).map(x => ({ id: clip(x && x.id, 20).toLowerCase().replace(/[^a-z0-9_-]/g, ''), label: clip(x && x.label, 60), on: !!(x && x.on), fields: (Array.isArray(x && x.fields) ? x.fields : []).slice(0, 6).map(f => ({ k: clip(f && f.k, 20).toLowerCase().replace(/[^a-z0-9_]/g, ''), label: clip(f && f.label, 60) })).filter(f => f.k && f.label) })).filter(x => x.id && x.label && x.fields.length);
          if (!ms.length || new Set(ms.map(x => x.id)).size !== ms.length || !ms.some(x => x.on)) return { out: E('invalid', 'methods'), dirty: false };
          s.methods = ms;
        }
        s.updated_at = iso(); s.updated_by = who;
        audit(pt, Object.assign({ action: 'settings.update', entity: 'settings', entity_id: 'program', old: { commission: old.commission, minWd: old.minWd, days: old.days }, new: { commission: c, minWd: m, days: d }, reason }, A)); break;
      }
      case 'suspend': case 'reactivate': {
        const p = pt.partners.find(x => x.id === b.id); if (!p) return { out: E('notfound'), dirty: false };
        const old = p.status; p.status = b.act === 'suspend' ? 'suspended' : 'active';
        audit(pt, Object.assign({ action: 'partner.' + b.act, entity: 'partner', entity_id: p.id, old, new: p.status, reason }, A));
        note(pt, p.id, 'st-' + p.id + '-' + Date.now(), p.status === 'suspended' ? 'Compte suspendu' : 'Compte réactivé', p.status === 'suspended' ? 'La génération de nouveaux liens est suspendue. Vos gains restent intacts.' : 'Vous pouvez de nouveau générer des liens.'); break;
      }
      case 'invalidate': {
        const l = pt.links.find(x => x.id === b.id); if (!l) return { out: E('notfound'), dirty: false };
        if (l.claimed_at) return { out: E('claimed'), dirty: false };
        const old = l.status; l.status = 'invalidated'; audit(pt, Object.assign({ action: 'link.invalidate', entity: 'link', entity_id: l.id, old, new: 'invalidated', reason }, A)); break;
      }
      case 'attach': {
        // Ratrapage admin : rattacher un client DÉJÀ inscrit à un partenaire (cas : inscrit avant d'utiliser le lien, ou lien brûlé).
        if (reason.length < 8) return { out: E('reason'), dirty: false };
        const x = await attachCore(st, b.partner_id, b.client_id, reason, A, who);
        if (x.err) return { out: E(x.err), dirty: false };
        break;
      }
      case 'req_approve': case 'req_reject': {
        const q = pt.requests.find(x => x.id === b.id && x.status === 'open'); if (!q) return { out: E('notfound'), dirty: false };
        if (b.act === 'req_reject') { q.status = 'rejected'; q.done_at = iso(); audit(pt, Object.assign({ action: 'referral.request_reject', entity: 'client', entity_id: q.client_id, reason: reason || 'Refusée' }, A)); break; }
        const pid = q.partner_id || b.partner_id; if (!pid) return { out: E('partner'), dirty: false };
        const x = await attachCore(st, pid, q.client_id, 'Demande approuvée (' + q.source + ')' + (q.text ? ' « ' + q.text + ' »' : ''), A, who);
        if (x.err === 'existing') { q.status = 'duplicate'; q.done_at = iso(); break; }
        if (x.err) return { out: E(x.err), dirty: false };
        q.status = 'approved'; q.partner_id = pid; q.done_at = iso(); break;
      }
      case 'clearflags': {
        const r = pt.refs.find(x => x.id === b.id); if (!r) return { out: E('notfound'), dirty: false };
        audit(pt, Object.assign({ action: 'referral.review', entity: 'referral', entity_id: r.id, old: r.flags, new: [], reason }, A)); r.flags = []; break;
      }
      case 'refund': {
        // Remboursement (total ou partiel) lié à un paiement d'origine, avec référence unique. Idempotent.
        const r = pt.refs.find(x => x.id === b.id); if (!r) return { out: E('notfound'), dirty: false };
        const pay = (st.pays || []).find(x => x.id === String(b.pay_id) && x.client_id === r.client_id && x.type === 'setup'); if (!pay) return { out: E('nopay'), dirty: false };
        const ref = clip(b.reference, 60).toUpperCase(); if (!ref) return { out: E('reference'), dirty: false };
        const amount = Math.round((Number(b.amount) || 0) * 100) / 100; if (!(amount > 0)) return { out: E('invalid', 'amount'), dirty: false };
        const prev = pt.refunds.find(x => x.reference === ref);
        if (prev) return prev.pay_id === pay.id && prev.amount === amount && prev.ref_id === r.id ? { out: Object.assign({ dup: true }, adminOverview(st)), dirty: false } : { out: E('refdup'), dirty: false };
        const left = (Number(pay.montant) || 0) - refunded(pt, pay.id);
        if (amount > left + 1e-9) return { out: E('toomuch', left), dirty: false };
        const full = amount >= left - 1e-9 && left >= (Number(pay.montant) || 0) - 1e-9;
        const rf = { id: rid('RF-'), ref_id: r.id, pay_id: pay.id, client_id: r.client_id, amount, reference: ref, reason, at: iso(), by: who, kind: full ? 'total' : 'partiel', reversal: null };
        pt.refunds.push(rf);
        const c = clientById(st, r.client_id), need = Number(c && c.prix_dh) || 0, net = netPaid(st, pt, r.client_id);
        const com = pt.ledger.find(l => l.type === 'commission' && l.ref_id === r.id);
        let rev = null;
        // Règle : la commission n'existe que si le salon a payé la totalité. Si, après remboursement, il n'a plus tout payé, la commission est annulée (une seule fois).
        if (com && net < need && !pt.ledger.some(l => l.type === 'reversal' && l.related === com.id)) {
          const before = wallet(pt, r.partner_id);
          rev = addLedger(pt, { partner_id: r.partner_id, ref_id: r.id, type: 'reversal', amount: -com.amount, related: com.id, refund_id: rf.id, pay_id: pay.id, ext: 'REV-' + com.id, desc: 'Remboursement client', reason, by: who });
          if (rev) { rf.reversal = rev.id; r.status = 'refunded'; }
          const after = wallet(pt, r.partner_id);
          audit(pt, Object.assign({ action: 'commission.reverse', entity: 'referral', entity_id: r.id, old: before.available, new: after.available, reason: (reason || '') + ' [' + ref + ']' }, A));
          if (after.negative) { audit(pt, Object.assign({ action: 'wallet.negative', entity: 'partner', entity_id: r.partner_id, new: after.available, reason: 'Commission déjà retirée : régularisation à traiter' }, A)); await adminPush(st, '⚠️ Solde négatif partenaire', 'Une commission remboursée avait déjà été retirée', 'neg-' + r.partner_id); }
          else await adminPush(st, '↩️ Commission annulée', 'Remboursement ' + ref, 'rev-' + ref);
        }
        audit(pt, Object.assign({ action: 'refund.' + rf.kind, entity: 'payment', entity_id: pay.id, old: left, new: left - amount, reason: (reason || '') + ' [' + ref + ']' + (rev ? ' → reversal' : ' (commission inchangée)') }, A));
        break;
      }
      case 'wd': {
        const x = pt.wds.find(y => y.id === b.id); if (!x) return { out: E('notfound'), dirty: false };
        const op = String(b.do || ''); const old = x.status;
        if (op === 'process') {
          if (x.status !== 'pending') return { out: E('state'), dirty: false };
          x.status = 'processing'; x.processed_at = iso(); x.by = who;
        } else if (op === 'back') {
          if (x.status !== 'processing') return { out: E('state'), dirty: false }; if (!reason) return { out: E('reason'), dirty: false };
          x.status = 'pending';
        } else if (op === 'reject') {
          if (x.status !== 'pending' && x.status !== 'processing') return { out: E('state'), dirty: false }; if (!reason) return { out: E('reason'), dirty: false };
          x.status = 'rejected'; x.reason = reason; x.processed_at = iso(); x.by = who;
          addLedger(pt, { partner_id: x.partner_id, type: 'wd_release', amount: x.amount, wd_id: x.id, ext: 'WDL-' + x.id, desc: 'Retrait rejeté', by: who });
        } else if (op === 'paid') {
          if (x.status !== 'processing') return { out: E('state'), dirty: false };
          if (b.confirm !== true) return { out: E('confirm'), dirty: false };
          const on = /^\d{4}-\d{2}-\d{2}$/.test(String(b.paid_on || '')) ? b.paid_on : casaDate(Date.now());
          x.status = 'paid'; x.paid_at = on; x.reference = clip(b.reference, 80); x.by = who;
          addLedger(pt, { partner_id: x.partner_id, type: 'wd_paid', amount: 0, wd_id: x.id, ext: 'WDP-' + x.id, desc: 'Retrait payé', by: who });
        } else return { out: E('op'), dirty: false };
        audit(pt, Object.assign({ action: 'withdrawal.' + op, entity: 'withdrawal', entity_id: x.id, old, new: x.status, reason }, A));
        note(pt, x.partner_id, 'wds-' + x.id + '-' + x.status + '-' + (x.processed_at || '') + (x.paid_at || ''), x.status === 'paid' ? 'Retrait payé ✅' : x.status === 'rejected' ? 'Retrait rejeté' : x.status === 'processing' ? 'Retrait en cours' : 'Retrait remis en attente', x.status === 'rejected' ? 'Le montant a été remis dans votre solde.' : x.status === 'paid' ? 'Votre retrait de ' + x.amount + ' DH a été payé.' : 'Le statut de votre demande a changé.');
        break;
      }
      default: return { out: E('op'), dirty: false };
    }
    return { out: adminOverview(st), dirty: true };
  }

  return { parrainage, ensure, sweep, claim, missed, afterIntake, handlePartner, handleAdmin, wallet, publicSettings, payLocked, _pin: { hashPin, verifyPin, pinProblem } };
};
