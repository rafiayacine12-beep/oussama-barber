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
const hours = [1,2,3,4,5,6,7].map(i => ({ on: i < 7, a: '09:00', b: '20:00' }));
let phn = 0; const intakeB = (o) => Object.assign({ op: 'intake', salon: 'Salon ' + (++phn), owner: 'Owner', tel: '0611' + String(100000 + phn * 7).slice(-6), ville: 'Rabat', addr: 'Rue ' + phn, services: [{ n: 'Coupe', p: 50, d: 30 }], team: [], hours }, o);
const pdata = (tel, pin) => call({ op: 'p_data', tel, pin });
const pgen = (tel, pin, nonce) => call({ op: 'p_gen', tel, pin, nonce });
const mapPin = a => '3' + [...a].map(d => (+d + 5) % 10).join('') + '81';
async function givePin(id, tel, adminPin) { const r = await O({ op: 'pa_act', act: 'pin_issue', client_id: id }); const iss = r.issued.pin; const want = mapPin(adminPin);
  const x = await call({ op: 'p_pin_change', tel, pin: iss, new_pin: want }); if (!x.ok) throw new Error('givePin ' + JSON.stringify(x)); PINMAP[adminPin] = want; return iss; }
async function mkSalon(nom, tel, pin, opts) { // client existant payé + site
  const r = await O({ op: 'save', data: { nom, telephone: tel, admin_pin: pin, api_url: 'https://script.test/' + nom, site_url: opts && opts.nosite ? '' : 'https://' + nom + '.vercel.app', prix_dh: 500 } });
  const id = r.client.id; if (!(opts && opts.unpaid)) { await O({ op: 'remote', id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'init-' + id }); } else await O({ op: 'remote', id, rop: 'ping' });
  if (opts && (opts.unpaid || opts.nosite)) PINMAP[pin] = (await O({ op: 'pa_act', act: 'pin_issue', client_id: id })).issued.pin; else await givePin(id, tel, pin);
  return id;
}
async function qualify(clientId, newTok, tel, opts) { // inscrit un nouveau client avec le token, le fait payer et activer
  const r = await call(intakeB({ ref: newTok, tel }));
  return r;
}
(async () => {
  await call({ op: 'setup', pin: '1234' });
  console.log('— Éligibilité');
  const P1 = await mkSalon('PartnerA', '0600000001', '111111');
  const Q = await O({ op: 'save', data: { nom: 'Inactif', telephone: '0600000002', admin_pin: '222222' } });
  PINMAP['222222'] = (await O({ op: 'pa_act', act: 'pin_issue', client_id: Q.client.id })).issued.pin;
  let r = await call({ op: 'p_login', tel: '0600000001', pin: '111111' });
  ok('1 partenaire actif se connecte', r.ok && r.me.eligible && r.program.commission === 100, r);
  r = await call({ op: 'p_login', tel: '0600000002', pin: '222222' }); ok('2 salon non actif refusé', r.error === 'noteligible', r);
  r = await call({ op: 'p_login', tel: '0600000001', pin: '000000' }); ok('mauvais code refusé', r.error === 'auth', r);
  console.log('— Liens');
  r = await pgen('0600000001', '111111', 'n1'); const T1 = r.token; ok('gen lien', r.ok && T1 && T1.length >= 30, r);
  r = await pgen('0600000001', '111111', 'n1'); ok('double clic (même nonce) = même lien', r.token === T1 && r.links.length === 1, r.links && r.links.length);
  r = await pgen('0600000001', '111111', 'n2'); ok('clics rapprochés sans nonce identique bloqués', r.error === 'wait', r);
  OFF += 5000;
  r = await pgen('0600000001', '111111', 'n2'); const T2 = r.token; ok('7 chaque lien est unique', r.ok && T2 !== T1, r);
  OFF += 5000; r = await pgen('0600000001', '111111', 'n3'); const T3 = r.token; OFF += 5000; r = await pgen('0600000001', '111111', 'n4'); const T4 = r.token; OFF += 5000; r = await pgen('0600000001', '111111', 'n5'); const T5 = r.token;
  ok('13 plusieurs liens indépendants', new Set([T1, T2, T3, T4, T5]).size === 5);
  r = await call({ op: 'p_check', token: T1 }); ok('9 clic seul : lien valide et visité', r.valid === true, r);
  r = await call({ op: 'p_check', token: T1 }); ok('9b le lien n\'est pas consommé après 2 visites', r.valid === true, r);
  r = await call({ op: 'p_check', token: 'nimporte' }); ok('lien invalide', r.valid === false && r.reason === 'invalid', r);
  console.log('— Attribution');
  const telC1 = '0655000001';
  r = await call(intakeB({ ref: T1, tel: telC1, salon: 'Barber Elite Secret' })); ok('attribution OK', r.ok && r.ref === 'ok', r);
  r = await call({ op: 'p_check', token: T1 }); ok('12 lien réclamé non réutilisable', r.valid === false && r.reason === 'used', r);
  r = await call(intakeB({ ref: T1, tel: '0655000002' })); ok('8 un 2e client ne peut pas réclamer le même lien', r.ref === 'used', r);
  r = await call(intakeB({ ref: T2, tel: '0600000001' })); ok('10 client existant ne peut pas réclamer', r.ref === 'existing', r);
  r = await call({ op: 'p_check', token: T2 }); ok('10b lien non consommé par un client existant', r.valid === true, r);
  const [a, b2] = await Promise.all([call(intakeB({ ref: T3, tel: '0655000003' })), call(intakeB({ ref: T3, tel: '0655000004' }))]);
  ok('14 réclamations simultanées : un seul gagnant', [a, b2].filter(x => x.ref === 'ok').length === 1 && [a, b2].every(x => x.ok), [a, b2]);
  const stl = await O({ op: 'list' });
  r = await O({ op: 'pa_overview' }); ok('un seul parrainage par lien T3', r.refs.filter(x => x.link && r.links.find(l => l.id === x.link && l.status === 'claimed')).length >= 2 && r.refs.length === 2, r.refs.length);
  console.log('— Qualification');
  let d = await pdata('0600000001', '111111'); ok('15 inscription seule = aucune commission', d.wallet.available === 0 && d.stats.pending >= 1, d.wallet);
  const c1 = (await O({ op: 'list' })).clients.find(c => c.telephone === telC1);
  await O({ op: 'save', data: { id: c1.id, api_url: 'https://script.test/c1', prix_dh: 500 } });
  await O({ op: 'addpay', client_id: c1.id, montant: 200, ptype: 'setup' });
  d = await pdata('0600000001', '111111'); ok('16 paiement partiel = pas de commission', d.wallet.available === 0);
  await O({ op: 'addpay', client_id: c1.id, montant: 300, ptype: 'setup' });
  d = await pdata('0600000001', '111111'); ok('17 paiement complet sans activation = pas de commission', d.wallet.available === 0);
  await O({ op: 'remote', id: c1.id, rop: 'paid', pid: 'x1' }); // activation côté salon (statut paye) mais pas de site
  d = await pdata('0600000001', '111111'); ok('17b payé mais site non déployé = pas de commission', d.wallet.available === 0, d.wallet);
  await O({ op: 'save', data: { id: c1.id, site_url: 'https://c1.vercel.app' } });
  await O({ op: 'list' });
  d = await pdata('0600000001', '111111'); ok('19 paiement + activation = 100 DH', d.wallet.available === 100 && d.wallet.earned === 100 && d.stats.qualified === 1, d.wallet);
  await O({ op: 'checkall' }); await O({ op: 'list' }); await O({ op: 'remote', id: c1.id, rop: 'paid', pid: 'x2', montant: 500, ptype: 'abonnement' });
  d = await pdata('0600000001', '111111'); ok('21/22 un seul gain à vie (renouvellement/replays)', d.wallet.available === 100 && d.stats.commissions === 1, d.wallet);
  console.log('— Confidentialité');
  const js = JSON.stringify(d); ok('39 aucune donnée du client parrainé côté partenaire', !/Barber Elite Secret|0655000001|655000001|Owner/.test(js) && !/client_id|claimed_client/.test(js));
  ok('39b suivi filleul : nom masqué, phase done, montant, aucun tél/propriétaire', d.links.some(l => l.phase === 'done' && /\*\*\*/.test(l.name) && l.commission === 100 && l.pay === 'complet' && l.site_active === true && l.reg_at), d.links);
  console.log('— Remboursement');
  const ov = await O({ op: 'pa_overview' }); const ref1 = ov.refs.find(x => x.status === 'qualified');
  const pay1 = ref1.pays[0]; ok('paiement d\'origine listé', !!pay1 && pay1.montant >= 1, ref1.pays);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, amount: 100, reason: 'x' }); ok('refund sans pay_id refusé', !r.ok && r.error === 'nopay', r);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, pay_id: pay1.id, amount: 100 }); ok('refund sans référence refusé', !r.ok && r.error === 'reference', r);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, pay_id: pay1.id, amount: 0, reference: 'RF-0' }); ok('montant 0 refusé', !r.ok, r);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, pay_id: pay1.id, amount: pay1.montant + 1, reference: 'RF-X' }); ok('montant > payé refusé', !r.ok && r.error === 'toomuch', r);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, pay_id: pay1.id, amount: 100, reference: 'RF-1', reason: 'remboursement partiel' }); ok('23 refund PARTIEL (net < prix) → reversal créé, lié au paiement', r.ok && r.stats.reversals === 1, r.error);
  let ov2 = await O({ op: 'pa_overview' }); const rr = ov2.refs.find(x => x.id === ref1.id); ok('refund lié au paiement + kind partiel', rr.refunds.length === 1 && rr.refunds[0].pay_id === pay1.id && rr.refunds[0].kind === 'partiel' && rr.refunds[0].reversal && rr.status === 'refunded', rr);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, pay_id: pay1.id, amount: 100, reference: 'rf-1' }); ok('24 même référence/mêmes valeurs = idempotent, pas de 2e reversal', r.ok && r.dup && r.stats.reversals === 1, r);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, pay_id: pay1.id, amount: 150, reference: 'RF-1' }); ok('24a même référence valeurs différentes refusée', !r.ok && r.error === 'refdup', r);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, pay_id: pay1.id, amount: pay1.montant - 100, reference: 'RF-2' }); ok('24b 2e refund (solde du paiement) : total remboursé, toujours 1 seul reversal', r.ok && r.stats.reversals === 1, r);
  r = await O({ op: 'pa_act', act: 'refund', id: ref1.id, pay_id: pay1.id, amount: 1, reference: 'RF-3' }); ok('au-delà du paiement refusé', !r.ok && r.error === 'toomuch', r);
  r = await O({ op: 'delpay', id: pay1.id }); ok('delpay d\'un paiement lié refusé', !r.ok && r.error === 'payref', r);
  d = await pdata('0600000001', '111111'); ok('25 solde recalculé via ledger (0) et reversal masqué', d.wallet.available === 0 && !d.history.some(x => /vers|Rembours/i.test(x.type)) && d.wallet.adjusted, d);
  console.log('— Retraits');
  // 2 parrainages qualifiés rapidement
  async function qualified(tok) {
    const tel = '0656' + String(100000 + (++phn) * 11).slice(-6); await call(intakeB({ ref: tok, tel })); const c = (await O({ op: 'list' })).clients.find(x => x.telephone === tel);
    await O({ op: 'save', data: { id: c.id, api_url: 'https://script.test/q' + c.id, site_url: 'https://q' + c.id + '.vercel.app' } });
    await O({ op: 'remote', id: c.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'q' + c.id }); return c; }
  await qualified(T4); await qualified(T5);
  d = await pdata('0600000001', '111111'); ok('wallet 200 DH', d.wallet.available === 200, d.wallet);
  const M = { method: 'cash', details: { beneficiaire: 'Moi', ville: 'Rabat' } };
  r = await call(Object.assign({ op: 'p_wd', tel: '0600000001', pin: '111111', amount: 50 }, M)); ok('27 minimum 100 DH', r.error === 'min', r);
  r = await call(Object.assign({ op: 'p_wd', tel: '0600000001', pin: '111111', amount: 500 }, M)); ok('28 > solde refusé', r.error === 'balance', r);
  r = await call({ op: 'p_wd', tel: '0600000001', pin: '111111', amount: 100, method: 'cash', details: { beneficiaire: 'Moi' } }); ok('champs de la méthode obligatoires', r.error === 'detail', r);
  const [w1, w2, w3] = await Promise.all([1, 2, 3].map(i => call(Object.assign({ op: 'p_wd', tel: '0600000001', pin: '111111', amount: 150, nonce: 'wn' + i }, M))));
  ok('37 demandes simultanées : le même solde ne peut être dépensé 2 fois', [w1, w2, w3].filter(x => x.ok).length === 1, [w1, w2, w3].map(x => x.ok || x.error));
  d = await pdata('0600000001', '111111'); const W = d.wds[0]; ok('29 retrait réserve les fonds', d.wallet.available === 50 && d.wallet.pendingWd === 150, d.wallet);
  r = await call({ op: 'p_wd_edit', tel: '0600000001', pin: '111111', id: W.id, method: 'virement', details: { titulaire: 'A', banque: 'B', rib: '123' } }); ok('31 modification possible en Pending', r.ok && r.wds[0].method === 'virement', r);
  r = await O({ op: 'pa_act', act: 'wd', do: 'process', id: W.id }); ok('Admin: Pending → Processing', r.ok && r.wds[0].status === 'processing', r);
  r = await call({ op: 'p_wd_edit', tel: '0600000001', pin: '111111', id: W.id, method: 'cash', details: { beneficiaire: 'X', ville: 'Y' } }); ok('32 modification refusée en Processing', r.error === 'locked_wd', r);
  r = await O({ op: 'pa_act', act: 'wd', do: 'back', id: W.id }); ok('33 retour Pending sans raison refusé', r.error === 'reason', r);
  r = await O({ op: 'pa_act', act: 'wd', do: 'back', id: W.id, reason: 'infos à revoir' }); ok('33b retour Pending avec raison', r.ok && r.wds[0].status === 'pending', r);
  r = await O({ op: 'pa_act', act: 'wd', do: 'process', id: W.id }); r = await O({ op: 'pa_act', act: 'wd', do: 'paid', id: W.id }); ok('paiement sans confirmation explicite refusé', r.error === 'confirm', r);
  r = await O({ op: 'pa_act', act: 'wd', do: 'paid', id: W.id, confirm: true, reference: 'VIR-9' }); ok('35 Paid finalise', r.ok && r.stats.paid === 150, r);
  r = await O({ op: 'pa_act', act: 'wd', do: 'paid', id: W.id, confirm: true }); ok('36 double confirmation refusée', r.error === 'state', r);
  d = await pdata('0600000001', '111111'); ok('36b pas de double déduction', d.wallet.available === 50 && d.wallet.withdrawn === 150 && d.wallet.pendingWd === 0, d.wallet);
  r = await call(Object.assign({ op: 'p_wd', tel: '0600000001', pin: '111111', amount: 50 }, M)); ok('retrait 50 < min refusé après paid', r.error === 'min');
  await qualified((await pgen('0600000001', '111111', 'z1')).token || (OFF += 5000, (await pgen('0600000001', '111111', 'z2')).token));
  d = await pdata('0600000001', '111111'); r = await call(Object.assign({ op: 'p_wd', tel: '0600000001', pin: '111111', amount: 150, nonce: 'rj' }, M));
  const wid = r.wdId; r = await O({ op: 'pa_act', act: 'wd', do: 'reject', id: wid }); ok('rejet sans raison refusé', r.error === 'reason');
  r = await O({ op: 'pa_act', act: 'wd', do: 'reject', id: wid, reason: 'IBAN invalide' }); d = await pdata('0600000001', '111111');
  ok('34 rejet libère la réservation', r.ok && d.wallet.available === 150 && d.wallet.pendingWd === 0, d.wallet);
  console.log('— Pause / suspension / expiration');
  OFF += 5000; const tokP = (await pgen('0600000001', '111111', 'p1')).token; const telP = '0657000001';
  r = await O({ op: 'pa_act', act: 'pause' }); ok('pause active', r.settings.status === 'paused');
  OFF += 5000; r = await pgen('0600000001', '111111', 'p2'); ok('4 pause bloque nouveaux liens', r.error === 'paused', r);
  r = await call({ op: 'p_check', token: tokP }); ok('4b pause bloque la visite', r.valid === false && r.reason === 'paused', r);
  r = await call(intakeB({ ref: tokP, tel: telP })); ok('4c pause bloque l\'attribution (inscription OK sans parrain)', r.ok && r.ref === 'paused', r);
  r = await O({ op: 'pa_act', act: 'resume' });
  r = await O({ op: 'pa_act', act: 'suspend', id: (await O({ op: 'pa_overview' })).partners[0].id, reason: 'test' });
  OFF += 5000; r = await pgen('0600000001', '111111', 'p3'); ok('3 partenaire suspendu ne génère pas', r.error === 'suspended', r);
  d = await pdata('0600000001', '111111'); ok('suspension conserve le solde', d.wallet.available === 150, d.wallet);
  await O({ op: 'pa_act', act: 'reactivate', id: d.me.code });
  console.log('— Expiration / délais');
  OFF += 5000; const tokE = (await pgen('0600000001', '111111', 'e1')).token; OFF += 5000; const tokF = (await pgen('0600000001', '111111', 'e2')).token;
  const telE = '0658000001'; await call(intakeB({ ref: tokE, tel: telE }));
  OFF += 31 * 86400000;
  r = await call({ op: 'p_check', token: tokF }); ok('11 lien non réclamé expiré après 30 jours', r.valid === false && r.reason === 'expired', r);
  const cE = (await O({ op: 'list' })).clients.find(x => x.telephone === telE);
  await O({ op: 'save', data: { id: cE.id, api_url: 'https://script.test/e', site_url: 'https://e.vercel.app' } });
  await O({ op: 'remote', id: cE.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'late' });
  d = await pdata('0600000001', '111111'); ok('20 paiement + activation après la date limite = pas de commission', d.wallet.available === 150 && d.stats.expired >= 1, d.stats);
  console.log('— Abonnement du parrain expiré');
  OFF += 5000;
  const P2 = await mkSalon('PartnerB', '0600000009', '999999'); OFF += 5000;
  const tB = (await pgen('0600000009', '999999', 'b1')).token; const telB = '0659000001'; await call(intakeB({ ref: tB, tel: telB }));
  APPS['https://script.test/PartnerB'].paid = false; APPS['https://script.test/PartnerB'].trial = { expired: true, days: 0, end: '2020-01-01' }; await O({ op: 'checkall' });
  r = await pgen('0600000009', '999999', 'b2'); ok('2b parrain expiré ne génère plus de lien', r.error === 'noteligible', r);
  const cB = (await O({ op: 'list' })).clients.find(x => x.telephone === telB);
  await O({ op: 'save', data: { id: cB.id, api_url: 'https://script.test/cb', site_url: 'https://cb.vercel.app' } }); await O({ op: 'remote', id: cB.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'cb' });
  d = await pdata('0600000009', '999999'); ok('6 parrainage déjà enregistré reste valide après expiration du parrain', d.wallet.available === 100, d.wallet);
  console.log('— Permissions');
  await O({ op: 'teamsave', nom: 'Khddam', npin: '5555' });
  r = await call({ op: 'pa_overview', pin: '5555' }); ok('42 équipe : pas d\'accès admin Partners', r.error === 'forbidden', r);
  r = await call({ op: 'pa_overview', pin: '0000' }); ok('42b inconnu : refusé', r.error === 'pin', r);
  r = await call({ op: 'pa_act', act: 'settings', s: { commission: 1 } }); ok('Partner ne peut changer la commission', !r.ok, r);
  r = await call({ op: 'p_data', tel: '0600000001', pin: '999999' }); ok('38 pas d\'accès aux données d\'un autre', r.error === 'auth', r);
  ov2 = await O({ op: 'pa_overview' }); ok('43 actions admin journalisées', ov2.audit.some(x => x.action === 'withdrawal.paid') && ov2.audit.some(x => x.action === 'commission.reverse'), ov2.audit.length);
  console.log('— Paramètres non rétroactifs');
  r = await O({ op: 'pa_act', act: 'settings', s: { commission: 150, minWd: 100, days: 30 } }); OFF += 5000;
  ov2 = await O({ op: 'pa_overview' }); ok('commission modifiée', r.settings.commission === 150 && ov2.refs.some(x => x.commission === 100), ov2.refs.map(x => x.commission));
  r = await O({ op: 'pa_act', act: 'settings', s: { commission: -5 } }); ok('paramètre invalide refusé', r.error === 'invalid');
  r = await O({ op: 'list' }); ok('44-50 Hub existant intact (list ok, clients présents)', r.ok && r.clients.length > 5, r.clients && r.clients.length);
  console.log('— Revue finale : éligibilité stricte');
  await mkSalon('NoSite', '0600000020', '202020', { nosite: true }); await mkSalon('Unpaid', '0600000021', '212121', { unpaid: true });
  r = await call({ op: 'p_login', tel: '0600000020', pin: '202020' }); ok('payé mais sans site actif = refusé', r.error === 'noteligible', r);
  r = await call({ op: 'p_login', tel: '0600000021', pin: '212121' }); ok('non payé = refusé', r.error === 'noteligible', r);
  r = await pgen('0600000020', '202020', 'q1'); ok('génération de lien refusée si non éligible', !r.ok && r.error === 'noteligible', r);
  console.log('— Revue finale : sécurité Auth');
  r = await call({ op: 'list', pin: '111111' }); ok('code partenaire ≠ accès Hub', !r.ok && r.error === 'pin', r);
  r = await call({ op: 'pa_overview', pin: '111111' }); ok('code partenaire ≠ admin Partners', !r.ok, r);
  r = await call({ op: 'p_login', tel: '0600000001', pin: '1234' }); ok('PIN propriétaire inutilisable côté partenaire', r.error === 'auth', r);
  const nb = () => Object.keys(store).length;
  await call({ op: 'p_data', tel: '0600000001', pin: '111111' }); const before = nb(); for (let i = 0; i < 5; i++) await call({ op: 'p_check', token: 'bad' + i }); await call({ op: 'p_data', tel: '0600000001', pin: '111111' });
  ok('p_check invalide + p_data en lecture = aucune écriture d\'état', nb() === before, [before, nb()]);
  let lk = 0; for (let i = 0; i < 12; i++) { const x = await call({ op: 'p_login', tel: '0600000001', pin: '00000' + i }, '5.5.5.5'); if (x.error === 'locked') lk++; }
  ok('rate limit : verrouillage après échecs répétés', lk >= 1, lk);
  r = await call({ op: 'p_login', tel: '0600000001', pin: '111111' }, '5.5.5.6'); ok('verrou par téléphone (même avec autre IP et bon code)', r.error === 'locked', r);
  OFF += 16 * 60000;
  r = await call({ op: 'p_login', tel: '0600000001', pin: '111111' }, '5.5.5.6'); ok('verrou levé après 15 min', r.ok, r);
  const raw = JSON.stringify(Object.values(store).map(x => String(x).slice(0, 0)));
  ok('état chiffré : le PIN en clair n\'apparaît pas dans les blobs', !Object.values(store).some(b => Buffer.from(b).toString('latin1').includes('111111')));
  console.log('— Revue finale : expiration lien (30 j depuis création) vs délai qualification (30 j depuis 1re visite)');
  OFF += 5000; const L1 = (await pgen('0600000001', '111111', 'x1')).token;
  OFF += 20 * 86400000; r = await call({ op: 'p_check', token: L1 }); ok('J+20 : lien valide, 1re visite enregistrée', r.valid === true, r);
  OFF += 9 * 86400000; r = await call(intakeB({ ref: L1, tel: '0658000077' })); ok('J+29 : inscription via le lien encore valide', r.ok && r.ref === 'ok', r);
  const c58 = (await O({ op: 'list' })).clients.find(x => x.telephone === '0658000077');
  await O({ op: 'save', data: { id: c58.id, api_url: 'https://script.test/c58', site_url: 'https://c58.vercel.app', prix_dh: 500 } });
  OFF += 1 * 86400000; // J+1 depuis inscription (visite) : encore dans la fenêtre de 30 jours de qualification
  const wq0 = (await pdata('0600000001', '111111')).wallet.available;
  await O({ op: 'remote', id: c58.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'c58' });
  const wq1 = (await pdata("0600000001", "111111")).wallet.available; ok('qualification acceptée même >30 j après la CRÉATION du lien (délai = 1re visite)', wq1 === wq0 + 150, [wq0, wq1]);
  OFF += 5000; const L2 = (await pgen('0600000001', '111111', 'x2')).token;
  OFF += 29 * 86400000; r = await call({ op: 'p_check', token: L2 }); ok('lien jamais réclamé : valide à J+29', r.valid === true, r);
  OFF += 2 * 86400000; r = await call({ op: 'p_check', token: L2 }); ok('lien jamais réclamé : expiré à J+31 (même visité à J+29)', r.valid === false, r);
  console.log('— Revue finale : concurrence ops legacy');
  const ids = []; for (let i = 0; i < 6; i++) { const x = await O({ op: 'save', data: { nom: 'Conc' + i, telephone: '06990000' + (10 + i) } }); ids.push(x.client.id); }
  const rs = await Promise.all(ids.map((id, i) => O({ op: 'save', data: { id, ville: 'V' + i } })).concat(ids.map((id, i) => O({ op: 'addpay', client_id: id, montant: 10 + i, type: 'autre' }))));
  const L = await O({ op: 'list' }); ok('12 écritures simultanées : toutes appliquées', rs.every(x => x.ok) && ids.every((id, i) => L.clients.find(c => c.id === id).ville === 'V' + i), rs.map(x => x.error).filter(Boolean));
  console.log('— Partner PIN indépendant (scrypt)');
  const PL = require(require('path').join(__dirname, '../lib/partners.js'))({ E: x => ({ ok: false, error: x }), waDigits: x => x });
  const h1 = await PL._pin.hashPin('48271936'), h2 = await PL._pin.hashPin('48271936');
  ok('hash scrypt N=32768, sel aléatoire (2 hash du même code différents)', h1.startsWith('scrypt$32768$8$1$') && h1 !== h2 && !h1.includes('48271936'), h1.slice(0, 30));
  ok('verify bon / mauvais code / sans enregistrement', (await PL._pin.verifyPin('48271936', h1)) && !(await PL._pin.verifyPin('48271937', h1)) && !(await PL._pin.verifyPin('48271936', undefined)));
  const R = await O({ op: 'save', data: { nom: 'PinTest', telephone: '0600000301', admin_pin: '303030', api_url: 'https://script.test/PinTest', site_url: 'https://pt.vercel.app', prix_dh: 500 } });
  await O({ op: 'remote', id: R.client.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'pt-1' });
  r = await call({ op: 'p_login', tel: '0600000301', pin: '303030' }); ok('code admin du salon refusé pour Partners (aucun code Partner)', r.error === 'auth', r);
  const iss = await O({ op: 'pa_act', act: 'pin_issue', client_id: R.client.id }); const prov = iss.issued.pin;
  ok('code provisoire 8 chiffres généré', /^\d{8}$/.test(prov) && prov !== '303030', prov.length);
  r = await call({ op: 'p_login', tel: '0600000301', pin: '303030' }); ok('code admin toujours refusé après création du code Partner', r.error === 'auth', r);
  r = await call({ op: 'p_login', tel: '0600000301', pin: prov }); ok('connexion avec le code provisoire : changement exigé', r.ok && r.must_change === true, r);
  r = await call({ op: 'p_data', tel: '0600000301', pin: prov }); ok('code provisoire : aucune autre opération permise', r.error === 'mustchange', r);
  r = await call({ op: 'p_gen', tel: '0600000301', pin: prov, nonce: 'z' }); ok('code provisoire : génération de lien bloquée', r.error === 'mustchange', r);
  for (const [w, why] of [['12345678', 'suite'], ['11111111', 'répété'], ['0600000301', 'tel'], ['30303030', 'format'], ['1234', 'court'], ['abcdefgh', 'lettres'], ['99303030', 'contient code admin'], [prov, 'identique']]) {
    r = await call({ op: 'p_pin_change', tel: '0600000301', pin: prov, new_pin: w }); ok('nouveau code refusé : ' + why, !r.ok, r);
  }
  r = await call({ op: 'p_pin_change', tel: '0600000301', pin: 'mauvais1', new_pin: '58203947' }); ok('changement sans ancien code valide refusé', r.error === 'auth', r);
  r = await call({ op: 'p_pin_change', tel: '0600000301', pin: prov, new_pin: '58203947' }); ok('changement accepté', r.ok && r.changed, r);
  r = await call({ op: 'p_login', tel: '0600000301', pin: prov }); ok('ancien code provisoire invalidé', r.error === 'auth', r);
  r = await call({ op: 'p_login', tel: '0600000301', pin: '58203947' }); ok('nouveau code actif, plus de changement exigé', r.ok && !r.must_change, r);
  const raw2 = JSON.stringify([r, await O({ op: 'list' }), await O({ op: 'pa_overview' })]);
  ok('aucun code / hash visible dans list, overview, p_login', !raw2.includes('scrypt$') && !raw2.includes('58203947') && !raw2.includes(prov), 0);
  r = await call({ op: 'list', pin: '58203947' }); ok('code Partner ≠ Hub', r.error === 'pin', r);
  r = await call({ op: 'pa_overview', pin: '58203947' }); ok('code Partner ≠ admin', !r.ok, r);
  const ov3 = await O({ op: 'pa_overview' }); ok('audit : création + changement, sans le code', ov3.audit.some(x => x.action === 'partner_pin.create') && ov3.audit.some(x => x.action === 'partner_pin.change') && !JSON.stringify(ov3.audit).includes('58203947') && !JSON.stringify(ov3.audit).includes(prov), ov3.audit.length);
  ok('liste clients Hub inclut has_pin', ov3.clients.find(x => x.id === R.client.id).has_pin === true);
  const iss2 = await O({ op: 'pa_act', act: 'pin_issue', client_id: R.client.id });
  r = await call({ op: 'p_login', tel: '0600000301', pin: '58203947' }); ok('réinitialisation : ancien code invalidé', r.error === 'auth', r);
  r = await call({ op: 'p_login', tel: '0600000301', pin: iss2.issued.pin }); ok('réinitialisation : nouveau provisoire valable, changement exigé', r.ok && r.must_change, r);
  r = await O({ op: 'pa_act', act: 'pin_issue', client_id: R.client.id, new_pin: '00000000', partner_pin: '00000000' }); ok('le code ne peut pas être imposé par la requête', r.ok && r.issued.pin !== '00000000', 0);
  r = await call({ op: 'pa_act', pin: '5555', act: 'pin_issue', client_id: R.client.id }); ok('équipe : création de code refusée', r.error === 'forbidden', r);
  r = await O({ op: 'pa_act', act: 'pin_revoke', client_id: R.client.id }); r = await call({ op: 'p_login', tel: '0600000301', pin: iss2.issued.pin }); ok('révocation : accès coupé', r.error === 'auth', r);
  let lkp = 0; for (let i = 0; i < 12; i++) { const x = await call({ op: 'p_login', tel: '0600000301', pin: '1111111' + i }, '6.6.6.6'); if (x.error === 'locked') lkp++; } ok('rate limit toujours actif sur le code Partner', lkp >= 1, lkp);
  {
  console.log('— Refund partiel : la commission reste / est annulée / jamais annulée deux fois');
  const PR = await mkSalon('PartnerR', '0600000401', '404040'); OFF += 5000;
  async function referred(tel, pays) { // filleul parrainé par PartnerR, payé par tranches `pays`, site activé
    OFF += 5000; const tk = (await pgen('0600000401', '404040', 'rf' + tel)).token; await call(intakeB({ ref: tk, tel }));
    const c = (await O({ op: 'list' })).clients.find(x => x.telephone === tel);
    await O({ op: 'save', data: { id: c.id, api_url: 'https://script.test/R' + tel, site_url: 'https://r' + tel + '.vercel.app', prix_dh: 500 } });
    let k = 0; for (const m of pays) await O({ op: 'remote', id: c.id, rop: 'paid', montant: m, ptype: 'setup', pid: 'rp-' + tel + '-' + (++k) });
    return c; }
  const wal = async () => (await pdata('0600000401', '404040')).wallet;
  const refOf = async c => (await O({ op: 'pa_overview' })).refs.find(x => x.client_id === c.id);
  const refund = async (rf, payId, amount, reference) => O({ op: 'pa_act', act: 'refund', id: rf.id, pay_id: payId, amount, reference });
  const COM = (await O({ op: 'pa_overview' })).settings.commission; let w0 = await wal();
  // CAS 1 — trop-perçu : payé 600 pour un setup de 500 ; refund 100 → net 500 ≥ 500 → la commission RESTE
  const cA = await referred('0658100001', [600]); let w1 = await wal(); ok('qualifié (600 payés / 500)', w1.available === w0.available + COM, [w0, w1]);
  let rfA = await refOf(cA); const payA = rfA.pays[0];
  r = await refund(rfA, payA.id, 100, 'KEEP-1'); const rev0 = r.stats.reversals;
  rfA = await refOf(cA); w1 = await wal();
  ok('CAS 1 : net 500 = setup → commission conservée, aucun reversal', r.ok && rfA.status === 'qualified' && w1.available === w0.available + COM && rfA.refunds.length === 1 && rfA.refunds[0].kind === 'partiel' && rfA.refunds[0].reversal === false, { st: rfA.status, w1, rf: rfA.refunds });
  ok('CAS 1 : refund lié au paiement d\'origine, référence unique, tracé à l\'audit', rfA.refunds[0].pay_id === payA.id && (await O({ op: 'pa_overview' })).audit.some(x => x.action === 'refund.partiel' && /KEEP-1/.test(x.reason) && /commission inchangée/.test(x.reason)));
  r = await refund(rfA, payA.id, 100, 'keep-1'); ok('CAS 1 : rejeu de la même référence = idempotent', r.ok && r.dup && (await wal()).available === w1.available, r);
  r = await refund(rfA, payA.id, 50, 'KEEP-1'); ok('CAS 1 : même référence, autre montant = refusé', r.error === 'refdup', r);
  await call({ op: 'p_data', tel: '0600000401', pin: '404040' }); await O({ op: 'checkall' }); rfA = await refOf(cA);
  ok('CAS 1 : sweep/checkall ne retire pas la commission conservée', rfA.status === 'qualified' && (await wal()).available === w1.available, rfA.status);
  // même parrainage : le net passe sous le setup → reversal UNE seule fois
  r = await refund(rfA, payA.id, 1, 'KEEP-2'); rfA = await refOf(cA); let w2 = await wal();
  ok('CAS 1 suite : net 499 < 500 → reversal complet (−commission)', r.ok && r.stats.reversals === rev0 + 1 && rfA.status === 'refunded' && w2.available === w1.available - COM, { rev: r.stats.reversals, w2 });
  r = await refund(rfA, payA.id, 10, 'KEEP-3'); let w3 = await wal();
  ok('CAS 1 suite : refund supplémentaire = AUCUN 2e reversal, solde inchangé', r.ok && r.stats.reversals === rev0 + 1 && w3.available === w2.available, { rev: r.stats.reversals, w3 });
  r = await refund(rfA, payA.id, 1, 'KEEP-2'); ok('CAS 1 suite : rejeu du refund qui a annulé = pas de 2e reversal', r.ok && r.dup && r.stats.reversals === rev0 + 1, r);
  await O({ op: 'remote', id: cA.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'rp-again' }); await O({ op: 'checkall' }); rfA = await refOf(cA);
  ok('CAS 1 suite : nouveau paiement après annulation = pas de re-commission (1 gain à vie)', rfA.status === 'refunded' && (await wal()).available === w3.available, rfA.status);
  // CAS 2 — payé exactement 500 ; refund partiel 100 → net 400 < 500 → commission ANNULÉE
  w0 = await wal(); const cB = await referred('0658100002', [500]); let rfB = await refOf(cB); w1 = await wal(); ok('CAS 2 : qualifié (500/500)', w1.available === w0.available + COM, [w0, w1]);
  r = await refund(rfB, rfB.pays[0].id, 100, 'CUT-1'); rfB = await refOf(cB); w2 = await wal();
  ok('CAS 2 : refund PARTIEL (100) → net 400 < 500 → commission annulée en entier (−commission)', r.ok && rfB.status === 'refunded' && rfB.refunds[0].kind === 'partiel' && rfB.refunds[0].reversal === true && w2.available === w1.available - COM, { st: rfB.status, w2 });
  const revN = r.stats.reversals; r = await refund(rfB, rfB.pays[0].id, 100, 'CUT-1'); ok('CAS 2 : rejeu = pas de 2e reversal', r.ok && r.dup && r.stats.reversals === revN, r);
  r = await refund(rfB, rfB.pays[0].id, 400, 'CUT-2'); const w4 = await wal(); ok('CAS 2 : remboursement du reste (total) = pas de 2e reversal, solde inchangé', r.ok && r.stats.reversals === revN && w4.available === w2.available, { rev: r.stats.reversals });
  r = await refund(rfB, rfB.pays[0].id, 1, 'CUT-3'); ok('CAS 2 : au-delà du paiement refusé', r.error === 'toomuch', r);
  // CAS 3 — paiement en 2 tranches ; on rembourse la 2e tranche partiellement mais net ≥ setup
  w0 = await wal(); const cC = await referred('0658100003', [300, 400]); let rfC = await refOf(cC); w1 = await wal();
  r = await refund(rfC, rfC.pays.find(p => p.montant === 400).id, 150, 'KEEP-C1'); rfC = await refOf(cC);
  ok('CAS 3 : 2 tranches (300+400), refund 150 sur la 2e → net 550 ≥ 500 → commission conservée', r.ok && rfC.status === 'qualified' && (await wal()).available === w1.available, rfC.status);
  r = await refund(rfC, rfC.pays.find(p => p.montant === 300).id, 60, 'CUT-C2'); rfC = await refOf(cC);
  ok('CAS 3 : puis refund 60 sur la 1re → net 490 < 500 → commission annulée', r.ok && rfC.status === 'refunded' && (await wal()).available === w1.available - COM, rfC.status);
  r = await refund(rfC, 'inexistant', 10, 'X-9'); ok('refund sur un paiement qui n\'appartient pas au parrainage refusé', r.error === 'nopay', r);
  console.log('— Fiche client du Hub : bloc Parrainage (owner seul)');
  {
    const cP = await referred('0600000491', [200]); // payé partiellement, parrainé
    const LL = await O({ op: 'list' }), PP = LL.parrainage || {};
    const pA = PP[cA.id], pB = PP[cB.id], pC = PP[cC.id], pP = PP[cP.id];
    ok('fiche : parrain (nom) + id de lien + date d\'inscription', pA && pA.partner_nom === 'PartnerR' && /^L-/.test(pA.link_id) && !!pA.registered_at && !!pA.deadline, pA);
    ok('fiche CAS 1 (annulée après refund) : cstat annulee, paiement/activation/dates', pA.cstat === 'annulee' && pA.status === 'refunded' && !!pA.last_pay_at && pA.site_active && !!pA.activated_at && pA.refunds.length >= 2, pA);
    ok('fiche CAS 2 : annulée, reversal tracé dans les refunds', pB.cstat === 'annulee' && pB.refunds.some(x => x.reversal), pB);
    ok('fiche CAS 3 : annulée après le 2e refund', pC.cstat === 'annulee', pC);
    ok('fiche filleul payé partiellement : en attente, paiement partiel, net 200/500', pP.cstat === 'attente' && pP.pay_status === 'partiel' && pP.net === 200 && pP.prix_dh === 500 && !pP.qualified_at, pP);
    await O({ op: 'remote', id: cP.id, rop: 'paid', montant: 300, ptype: 'setup', pid: 'rp-0600000491-9' }); await O({ op: 'pa_overview' });
    const pQ = ((await O({ op: 'list' })).parrainage || {})[cP.id];
    ok('fiche : après paiement complet + site actif → qualifié, date de qualification', pQ.cstat === 'qualifie' && pQ.pay_status === 'complet' && !!pQ.qualified_at && pQ.commission === COM, pQ);
    const tl = await call({ op: 'list', pin: '5555' });
    ok('équipe : AUCUN bloc parrainage dans list', tl.ok && tl.parrainage === undefined && !JSON.stringify(tl).includes('"partner_nom"'), Object.keys(tl));
    const raw = JSON.stringify(PP);
    const toks = (await O({ op: 'pa_overview' })).links.length; void toks;
    ok('parrainage : jamais de token de lien, de PIN ni de hash scrypt', !/scrypt\$|"token"|"pin"|"h":/.test(raw) && !/"token"/.test(JSON.stringify(tl)), raw.slice(0, 80));
    ok('un salon non parrainé n\'a pas de bloc', PP[(await O({ op: 'list' })).clients.find(x => x.telephone === '0600000401').id] === undefined);
  }
  console.log('— Fuite du code Partner (API, notifications, appels sortants vers Apps Script, état chiffré)');
  const SEEN = []; const rawFetch = global.fetch; global.fetch = async (u, o) => { SEEN.push(String(u) + ' ' + (o && o.body || '')); return rawFetch(u, o); };
  const L = await O({ op: 'save', data: { nom: 'LeakTest', telephone: '0600000501', admin_pin: '505050', api_url: 'https://script.test/LeakTest', site_url: 'https://lk.vercel.app', prix_dh: 500 } });
  await O({ op: 'remote', id: L.client.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'lk-1' });
  const RESP = []; const track = async p => { const x = await p; RESP.push(JSON.stringify(x)); return x; };
  const lk1 = await O({ op: 'pa_act', act: 'pin_issue', client_id: L.client.id }); const PROV = lk1.issued.pin; const CH = '60918374';
  await track(call({ op: 'p_login', tel: '0600000501', pin: PROV })); await track(call({ op: 'p_pin_change', tel: '0600000501', pin: PROV, new_pin: CH }));
  for (const b of [{ op: 'p_login', tel: '0600000501', pin: CH }, { op: 'p_data', tel: '0600000501', pin: CH }, { op: 'p_gen', tel: '0600000501', pin: CH, nonce: 'lk' }, { op: 'p_read', tel: '0600000501', pin: CH }, { op: 'p_login', tel: '0600000501', pin: 'faux1234' }, { op: 'p_login', tel: '0600000501', pin: '505050' }]) await track(call(b));
  for (const b of [{ op: 'list' }, { op: 'pa_overview' }, { op: 'export' }, { op: 'history' }, { op: 'checkall' }]) await track(O(b));
  await track(O({ op: 'pa_act', act: 'pin_revoke', client_id: L.client.id }));
  const all = RESP.join('\n');
  ok('aucune réponse API (hors la réponse unique de création) ne contient le code provisoire ni le code choisi', !all.includes(PROV) && !all.includes(CH), 0);
  ok('le code provisoire n\'est renvoyé que par pin_issue', JSON.stringify(lk1).includes(PROV) && JSON.stringify(await O({ op: 'pa_overview' })).includes(PROV) === false);
  ok('aucune empreinte (scrypt$) dans les réponses', !all.includes('scrypt$') && !JSON.stringify(lk1).includes('scrypt$'));
  ok('appels sortants vers Apps Script / réseau : aucun code Partner, aucune empreinte', SEEN.length > 0 && !SEEN.some(x => x.includes(PROV) || x.includes(CH) || x.includes('scrypt$')), SEEN.length);
  // état chiffré (tous les snapshots + sauvegardes) : déchiffrement avec la clé du Hub
  const kk = require('crypto').createHash('sha256').update('barber-hub:tok').digest(); let states = 0, plain = 0, hashes = 0;
  for (const [u, b] of Object.entries(store)) { try { const d = require('crypto').createDecipheriv('aes-256-gcm', kk, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); const t = Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); states++; if (t.includes(PROV) || t.includes(CH)) plain++; if (t.includes('scrypt$32768$8$1$')) hashes++; } catch (e) {} }
  ok('snapshots d\'état (' + states + ') : jamais le code en clair', states > 5 && plain === 0, { states, plain });
  ok('seule une empreinte scrypt salée est stockée', hashes > 0);
  global.fetch = rawFetch;
  console.log('— admin_pin : inchangé pour le Hub, sans effet sur Partners');
  const ap = (await O({ op: 'list' })).clients.find(x => x.id === L.client.id).admin_pin; ok('admin_pin toujours visible/identique pour l\'owner après création + changement + révocation du code Partner', ap === '505050', ap);
  r = await call({ op: 'list', pin: '5555' }); ok('équipe : admin_pin masqué (strip) comme avant', !JSON.stringify(r.clients || []).includes('505050'), 0);
  await O({ op: 'save', data: { id: L.client.id, admin_pin: '707070' } }); const ap2 = (await O({ op: 'list' })).clients.find(x => x.id === L.client.id).admin_pin; ok('l\'owner peut toujours modifier admin_pin (Hub inchangé)', ap2 === '707070', ap2);
  const iss3 = await O({ op: 'pa_act', act: 'pin_issue', client_id: L.client.id });
  for (const adm of ['505050', '707070']) for (const op of ['p_login', 'p_data', 'p_gen', 'p_wd', 'p_pin_change']) { r = await call({ op, tel: '0600000501', pin: adm, new_pin: '60918374', amount: 100, nonce: 'z' + op }); if (r.ok) { ok('admin_pin accepté par ' + op + ' !', false, r); } }
  ok('admin_pin refusé par TOUTES les opérations Partners (login, data, gen, wd, pin_change)', true);
  OFF += 16 * 60000; await O({ op: 'save', data: { id: L.client.id, admin_pin: '808080' } }); r = await call({ op: 'p_login', tel: '0600000501', pin: iss3.issued.pin }); ok('changer admin_pin ne casse ni n\'ouvre l\'accès Partner', r.ok && r.must_change, r);
  r = await call({ op: 'list', pin: iss3.issued.pin }); ok('le code Partner n\'ouvre pas le Hub', r.error === 'pin', r);
  }
  console.log('— Accès depuis l\'admin du site du salon (via admin)');
  {
    const AU = 'https://script.test/AdmSalon'; global.ADM = { [AU]: '616161' }; global.ADMB = { [AU]: '999111' };
    const AS = (await O({ op: 'save', data: { nom: 'AdmSalon', telephone: '0600000601', admin_pin: '616161', api_url: AU, site_url: 'https://adm.vercel.app', prix_dh: 500 } })).client;
    await O({ op: 'remote', id: AS.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'adm-init' }); OFF += 5000;
    const V = (o, ip) => call(Object.assign({ via: 'admin', api_url: AU, pin: '616161' }, o), ip || '9.9.9.9');
    let r = await V({ op: 'p_data', pin: '000000' }); ok('admin: mauvais code admin refusé', r.error === 'auth', r);
    r = await V({ op: 'p_data', api_url: 'https://evil.test/x' }); ok('admin: URL inconnue refusée (unlinked), jamais appelée', r.error === 'unlinked', r);
    for (let i = 0; i < 15; i++) r = await V({ op: 'p_data', api_url: 'https://evil.test/x' }, '8.8.8.8'); ok('admin: URL inconnue ne verrouille pas l\'IP (aucun code deviné)', r.error === 'unlinked', r);
    r = await V({ op: 'p_data', pin: '999111' }); ok('admin: code d\'un coiffeur (pas owner) refusé', r.error === 'auth', r);
    r = await V({ op: 'p_data' }); ok('admin: code owner accepté, espace créé, a_code = false', r.ok && r.me.salon === 'AdmSalon' && r.me.has_code === false, r);
    r = await V({ op: 'p_gen', nonce: 'adm1' }); ok('admin: génération d\'un lien depuis l\'admin', r.ok && !!r.token, r);
    const tok = r.token;
    r = await V({ op: 'p_pin_change', new_pin: '48201937' }); ok('admin: changement de Code Partner interdit par cette voie', r.error === 'op', r);
    r = await call({ op: 'p_login', tel: '0600000601', pin: '616161' }); ok('/partners: le code admin reste refusé', !r.ok, r);
    // filleul → qualification → apparaît dans l\'admin du parrain ET dans la fiche Hub
    await call(intakeB({ ref: tok, tel: '0600000611' })); const nc = (await O({ op: 'list' })).clients.find(x => x.telephone === '0600000611');
    await O({ op: 'save', data: { id: nc.id, api_url: 'https://script.test/AdmKid', site_url: 'https://admkid.vercel.app', prix_dh: 500 } });
    await O({ op: 'remote', id: nc.id, rop: 'paid', montant: 500, ptype: 'setup', pid: 'admkid-1' }); await O({ op: 'pa_overview' });
    r = await V({ op: 'p_data' }); ok('admin: le filleul qualifié apparaît (stats + solde)', r.ok && r.stats.qualified === 1 && r.wallet.available >= 100, r.wallet);
    const pf = ((await O({ op: 'list' })).parrainage || {})[nc.id]; ok('Hub: la fiche du filleul montre le parrain AdmSalon', pf && pf.partner_nom === 'AdmSalon' && pf.cstat === 'qualifie', pf);
    // retrait : sans Code Partner → autorisé, marqué ; avec Code Partner → exigé
    r = await V({ op: 'p_wd', amount: 100, method: 'cash', details: { beneficiaire: 'Ali', ville: 'Salé' }, nonce: 'adw1' }); ok('admin: retrait sans Code Partner accepté et marqué via=admin', r.ok && r.wds[0].id && (await O({ op: 'pa_overview' })).wds.find(x => x.id === r.wdId).via === 'admin', r);
    const iss = await O({ op: 'pa_act', act: 'pin_issue', client_id: AS.id }); const PC = iss.issued.pin;
    r = await V({ op: 'p_data' }); ok('admin: a_code = true après création du Code Partner', r.me.has_code === true, r.me);
    r = await V({ op: 'p_wd', amount: 100, method: 'cash', details: { beneficiaire: 'Ali', ville: 'Salé' }, nonce: 'adw2' }); ok('admin: retrait sans le Code Partner refusé (partner_pin)', r.error === 'partner_pin', r);
    r = await V({ op: 'p_wd', amount: 100, method: 'cash', details: { beneficiaire: 'Ali', ville: 'Salé' }, nonce: 'adw3', partner_pin: '12345678' }); ok('admin: mauvais Code Partner refusé', r.error === 'partner_pin', r);
    for (let i = 0; i < 6; i++) r = await V({ op: 'p_wd', amount: 100, method: 'cash', details: {}, partner_pin: '1111111' + i }); ok('admin: essais du Code Partner de retrait limités (locked)', r.error === 'locked', r);
    // verrou global sur le code admin
    let lk = 0; for (let i = 0; i < 12; i++) { const x = await V({ op: 'p_data', pin: '12121' + (i % 10) }, '5.5.5.' + i); if (x.error === 'locked') lk++; } ok('admin: 10 essais faux sur le code admin → verrou par salon', lk >= 1, lk);
    r = await V({ op: 'p_data' }, '4.4.4.4'); ok('admin: même le bon code est bloqué pendant le verrou', r.error === 'locked', r);
    OFF += 16 * 60000; r = await V({ op: 'p_data' }); ok('admin: le verrou expire (15 min)', r.ok, r);
    const raw = JSON.stringify(r); ok('admin: réponse sans admin_pin ni hash ni master_key', !/scrypt\$|master_key|"admin_pin"|616161/.test(raw), 0);
    const ow = await call({ op: 'list', pin: PC }); ok('Code Partner n\'ouvre toujours pas le Hub', ow.error === 'pin', ow);
  }
  console.log('— Rattachement manuel (attach)');
  {
    const pcl = await mkSalon('PartnerAT', '0600000077', '777777');
    let ov = await O({ op: 'pa_overview' }); const PAT = ov.partners.find(x => x.client_id === pcl);
    ok('attach: partenaire de test présent', !!PAT, ov.partners.length);
    // client déjà inscrit, SANS parrainage, non payé
    const m = await O({ op: 'save', data: { nom: 'MostafaAT', telephone: '0611223344', api_url: 'https://script.test/mostafaAT', prix_dh: 500 } }); const mid = m.client.id;
    await O({ op: 'remote', id: mid, rop: 'ping' });
    let r = await O({ op: 'pa_act', act: 'attach', client_id: mid, partner_id: PAT.id, reason: 'x' });
    ok('attach: raison trop courte refusée', !r.ok && r.error === 'reason', r);
    r = await O({ op: 'pa_act', act: 'attach', client_id: 'nope', partner_id: PAT.id, reason: 'client a payé avant le lien' });
    ok('attach: client inconnu refusé', !r.ok && r.error === 'notfound', r);
    r = await O({ op: 'pa_act', act: 'attach', client_id: mid, partner_id: 'nope', reason: 'client a payé avant le lien' });
    ok('attach: partenaire inconnu refusé', !r.ok && r.error === 'notfound', r);
    r = await O({ op: 'pa_act', act: 'attach', client_id: pcl, partner_id: PAT.id, reason: 'auto-parrainage test' });
    ok('attach: auto-parrainage refusé', !r.ok && r.error === 'self', r);
    r = await O({ op: 'pa_act', act: 'attach', client_id: mid, partner_id: PAT.id, reason: 'client inscrit via son lien, preuve WhatsApp' });
    ok('attach: succès', r.ok, r);
    ov = await O({ op: 'pa_overview' });
    const R = ov.refs.find(x => x.partner_id === PAT.id && x.client === 'MostafaAT');
    ok('attach: parrainage créé en attente', !!R && R.status === 'pending', R);
    let d = await pdata('0600000077', '777777');
    ok('attach: avant paiement = 0 DH disponible', d.wallet.available === 0 && d.stats.pending >= 1, d.wallet);
    r = await O({ op: 'pa_act', act: 'attach', client_id: mid, partner_id: PAT.id, reason: 'deuxième tentative doublon' });
    ok('attach: doublon refusé (une attribution max)', !r.ok && r.error === 'existing', r);
    // ensuite : paiement complet + site actif => commission
    await O({ op: 'addpay', client_id: mid, montant: 500, ptype: 'setup' });
    await O({ op: 'remote', id: mid, rop: 'paid', pid: 'mAT1' });
    await O({ op: 'save', data: { id: mid, site_url: 'https://mostafaAT.vercel.app' } });
    await O({ op: 'list' });
    d = await pdata('0600000077', '777777');
    ok('attach: payé + site actif => commission créditée (montant du programme)', d.wallet.available === ov.settings.commission && d.wallet.earned === ov.settings.commission && ov.settings.commission > 0, [d.wallet, ov.settings.commission]);
    // audit
    ok('attach: audit referral.attach avec raison', JSON.stringify(ov.audit || ov).includes('referral.attach'), Object.keys(ov));
    // le client ne peut plus être rattaché ailleurs
    r = await O({ op: 'pa_act', act: 'attach', client_id: mid, partner_id: PAT.id, reason: 'après qualification' });
    ok('attach: déjà qualifié => refusé', !r.ok && r.error === 'existing', r);
    // seul l'admin (pas le Code Partner) peut attacher
    r = await call({ op: 'pa_act', act: 'attach', pin: PINMAP['777777'] || '000000', client_id: mid, partner_id: PAT.id, reason: 'tentative partenaire' });
    ok('attach: refusé sans code admin', !r.ok, r);
  }
  console.log('— Lien brûlé : trace pour l\'admin');
  {
    const pc2 = await mkSalon('PartnerBR', '0600000088', '888888');
    const tk = (await pgen('0600000088', '888888', 'br1')).token;
    let x = await call(intakeB({ ref: tk, tel: '0677000001', salon: 'Premier' })); ok('brûlé: 1er client attribué', x.ref === 'ok', x);
    x = await call(intakeB({ ref: tk, tel: '0677000002', salon: 'MostafaBR' })); ok('brûlé: 2e client reçoit used et reste inscrit', x.ok && x.ref === 'used', x);
    const ov2 = await O({ op: 'pa_overview' });
    ok('brûlé: audit referral.missed avec raison et nom du partenaire', ov2.audit.some(a => a.action === 'referral.missed' && /used/.test(a.reason) && /PartnerBR/.test(a.reason) && /MostafaBR/.test(a.reason)), ov2.audit.slice(0, 3));
  }
  console.log('— Code partenaire + demandes de rattachement');
  {
    await mkSalon('PartnerCD', '0600000099', '999999');
    let d = await pdata('0600000099', '999999');
    const code = d.me.ref_code; ok('code: partenaire a un code perso (PART-XX)', /^[A-Z]{4}-[A-Z2-9]{2}$/.test(code), code);
    d = await pdata('0600000099', '999999'); ok('code: stable entre deux appels', d.me.ref_code === code);
    // client qui saisit le code sans lien
    let x = await call(intakeB({ tel: '0688000001', salon: 'ViaCode', rec: code.toLowerCase().replace('-', ' ') })); ok('code: inscription OK', x.ok, x);
    let ov = await O({ op: 'pa_overview' }); let q = ov.requests.find(y => y.client === 'ViaCode');
    ok('code: demande ouverte reliée au bon partenaire, pas d\'attribution auto', !!q && q.partner === 'PartnerCD' && !ov.refs.some(r => r.client === 'ViaCode'), q);
    // texte libre inconnu : demande sans partenaire
    x = await call(intakeB({ tel: '0688000002', salon: 'Inconnu', rec: 'un ami' })); ov = await O({ op: 'pa_overview' });
    const q2 = ov.requests.find(y => y.client === 'Inconnu'); ok('code: texte inconnu => demande sans partenaire', !!q2 && !q2.partner_id, q2);
    let r = await O({ op: 'pa_act', act: 'req_approve', id: q2.id }); ok('approuver sans partenaire refusé', !r.ok && r.error === 'partner', r);
    r = await O({ op: 'pa_act', act: 'req_reject', id: q2.id, reason: 'inconnu' }); ok('rejeter une demande', r.ok && !r.requests.some(y => y.id === q2.id), r.error);
    r = await O({ op: 'pa_act', act: 'req_approve', id: q.id }); ok('approuver => parrainage créé', r.ok && r.refs.some(z => z.client === 'ViaCode' && z.partner === 'PartnerCD'), r.error);
    ok('approuvée => plus dans la boîte', !r.requests.some(y => y.id === q.id));
    // client existant ne crée pas de demande
    x = await call(intakeB({ tel: '0600000099', salon: 'Existant', rec: code })); ov = await O({ op: 'pa_overview' });
    ok('code: client déjà existant => pas de demande', !ov.requests.some(y => y.client === 'Existant'));
    // lien brûlé crée une demande vers le bon partenaire
    OFF += 6000; const gk = await pgen('0600000099', '999999', 'cdb1'); const tk = gk.token; ok('lien généré pour le test', !!tk, gk);
    await call(intakeB({ ref: tk, tel: '0688000003', salon: 'PremierCD' }));
    await call(intakeB({ ref: tk, tel: '0688000004', salon: 'MostafaCD' })); ov = await O({ op: 'pa_overview' });
    const q3 = ov.requests.find(y => y.client === 'MostafaCD'); ok('lien brûlé => demande vers le partenaire du lien', !!q3 && q3.partner === 'PartnerCD' && /lien/.test(q3.source), q3);
    r = await call({ op: 'pa_act', act: 'req_approve', id: q3.id, pin: '000000' }); ok('approbation refusée sans code admin', !r.ok, r.error);
  }
  console.log(`\n${pass} OK, ${fail} FAIL`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
