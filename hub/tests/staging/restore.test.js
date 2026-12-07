'use strict';
// Teste la sécurité du runner staging en simulation : restauration après échec, crash brutal (SIGKILL), échec de restauration, garde-fous.
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const RUN = path.join(__dirname, 'run-staging.js');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗ FAIL', n, x === undefined ? '' : JSON.stringify(x)); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bjrs-'));
function fresh(tag) { const e = { BJ_RESTORE_FILE: path.join(tmp, tag + '.restore.json'), BJ_SIM_STATE: path.join(tmp, tag + '.sim.json') }; return e; }
const run = (env, ...a) => { const r = spawnSync('node', [RUN, ...a], { env: Object.assign({}, process.env, env), encoding: 'utf8', timeout: 60000 }); return { code: r.status, sig: r.signal, out: (r.stdout || '') + (r.stderr || '') }; };
const db = env => JSON.parse(fs.readFileSync(env.BJ_SIM_STATE, 'utf8'));
const trialOf = (env, slot) => JSON.parse(db(env)['https://script.test/' + slot].trial);
const pristine = t => t.end === '2030-06-30' && t.contact === '212600000000' && !t.paid && !t.blocked;
const dirty = (env) => ['A', 'F1', 'F2'].some(s => !pristine(trialOf(env, s)));

console.log('— Run normal : restauration vérifiée');
let e = fresh('ok'), r = run(e); ok('23 contrôles OK, code 0', r.code === 0 && /23 OK, 0 FAIL/.test(r.out), r.out.slice(-300));
ok('A/F1/F2 revenus à l\'état de départ', ['A', 'F1', 'F2'].every(s => pristine(trialOf(e, s))));
ok('fichier de restauration supprimé après succès', !fs.existsSync(e.BJ_RESTORE_FILE));
ok('aucune clé / code dans la sortie', !Object.values(db(e)).some(p => r.out.includes(p.masterkey)) && !/\b48205937\b/.test(r.out));
ok('journal réseau : seuls les salons de test appelés, rien de bloqué', /appels refusés par la liste blanche \(hôtes\) : aucun/.test(r.out) && /A:paid/.test(r.out));

console.log('— Échec au milieu du test (exception)');
e = fresh('fail'); r = run(e, '--inject-fail=14');
ok('échec signalé (code 1)', r.code === 1 && /panne injectée/.test(r.out), [r.code, r.out.slice(-200)]);
ok('restauration vérifiée malgré l\'échec', ['A', 'F1', 'F2'].every(s => pristine(trialOf(e, s))) && /restauration A vérifiée/.test(r.out));
ok('fichier de restauration supprimé', !fs.existsSync(e.BJ_RESTORE_FILE));

console.log('— Crash brutal (SIGKILL) puis --restore');
e = fresh('kill'); r = run(e, '--kill-after=12');
ok('processus tué (SIGKILL)', r.sig === 'SIGKILL', [r.code, r.sig]);
ok('les salons de test sont restés modifiés', dirty(e));
ok('fichier de restauration présent (0600, sans URL ni clé)', fs.existsSync(e.BJ_RESTORE_FILE) && (fs.statSync(e.BJ_RESTORE_FILE).mode & 0o777) === 0o600 && !/script\.|masterkey|https?:/.test(fs.readFileSync(e.BJ_RESTORE_FILE, 'utf8')), fs.existsSync(e.BJ_RESTORE_FILE) && fs.statSync(e.BJ_RESTORE_FILE).mode.toString(8));
r = run(e); ok('nouveau test refusé tant que la restauration n\'est pas faite (code 6)', r.code === 6 && /--restore/.test(r.out), [r.code, r.out.slice(0, 200)]);
ok('…et sans rien modifier de plus', dirty(e));
r = run(e, '--restore'); ok('--restore : code 0, états de départ vérifiés', r.code === 0 && ['A', 'F1', 'F2'].every(s => pristine(trialOf(e, s))), r.out.slice(-300));
ok('fichier de restauration supprimé', !fs.existsSync(e.BJ_RESTORE_FILE));

console.log('— Échec de la restauration elle-même');
e = fresh('rfail'); r = run(e, '--inject-fail=14', '--inject-restore-fail');
ok('code 5 : restauration NON confirmée', r.code === 5, [r.code, r.out.slice(-300)]);
ok('instructions manuelles affichées (propriété "trial" exacte)', /À LA MAIN/.test(r.out) && /"trial" = \{"end":"2030-06-30","paid":false,"blocked":false,"contact":"212600000000"\}/.test(r.out), r.out.slice(-500));
ok('salons toujours modifiés + fichier conservé', dirty(e) && fs.existsSync(e.BJ_RESTORE_FILE));
r = run(e, '--restore'); ok('--restore ultérieur : réussit', r.code === 0 && ['A', 'F1', 'F2'].every(s => pristine(trialOf(e, s))) && !fs.existsSync(e.BJ_RESTORE_FILE), r.out.slice(-200));

console.log('— Garde-fous AVANT toute modification');
function seeded(tag, mut) { const env = fresh(tag); run(env, '--restore'); const s = {}; ['A', 'F1', 'F2'].forEach(k => { s['https://script.test/' + k] = { masterkey: 'k' + k + 'x'.repeat(10), trial: JSON.stringify({ end: '2030-06-30', contact: '212600000000' }), config: JSON.stringify({ salon: { nom: 'TEST Sim ' + k } }) }; }); mut(s); fs.writeFileSync(env.BJ_SIM_STATE, JSON.stringify(s)); return env; }
e = seeded('prod', s => { s['https://script.test/F1'].config = JSON.stringify({ salon: { nom: 'Barber Elite Rabat' } }); });
r = run(e); ok('salon sans "TEST/STAGING" dans le nom : refus (code 4)', r.code === 4 && /rien n'a été modifié/.test(r.out), r.out.slice(-200));
ok('…aucun fichier de restauration, aucun salon modifié', !fs.existsSync(e.BJ_RESTORE_FILE) && ['A', 'F1', 'F2'].every(s => pristine(trialOf(e, s))));
e = seeded('paid', s => { s['https://script.test/F2'].trial = JSON.stringify({ end: '2030-06-30', paid: true }); });
r = run(e); ok('salon déjà payé (état de départ non restaurable) : refus (code 4)', r.code === 4, r.out.slice(-200));
e = seeded('blk', s => { s['https://script.test/A'].trial = JSON.stringify({ end: '2030-06-30', blocked: true }); });
r = run(e); ok('salon bloqué : refus (code 4)', r.code === 4, r.out.slice(-200));
r = run(fresh('real'), '--real', '--inject-fail=3'); ok('options d\'injection interdites en mode réel', r.code === 3, r.out.slice(-150));
const e2 = Object.assign(fresh('nosecret'), { BJ_STAGING_ENV: path.join(tmp, 'absent.env') }); r = run(e2, '--real'); ok('--real sans fichier de secrets : refus (code 3)', r.code === 3, r.out.slice(-150));
const sf = path.join(tmp, 'open.env'); fs.writeFileSync(sf, 'STAGING_CONFIRM=YES-TEST-SALONS\n', { mode: 0o644 }); fs.chmodSync(sf, 0o644); r = run(Object.assign(fresh('perm'), { BJ_STAGING_ENV: sf }), '--real'); ok('fichier de secrets lisible par d\'autres : refus', r.code === 3 && /chmod 600/.test(r.out), r.out.slice(-100));
const same = path.join(tmp, 'same.env'); fs.writeFileSync(same, ['STAGING_CONFIRM=YES-TEST-SALONS', ...['A', 'F1', 'F2'].flatMap(k => ['STAGING_' + k + '_URL=https://script.google.com/macros/s/AAA/exec', 'STAGING_' + k + '_KEY=samekey'])].join('\n'), { mode: 0o600 });
r = run(Object.assign(fresh('same'), { BJ_STAGING_ENV: same }), '--real'); ok('3 salons identiques (même URL/clé) : refus', r.code === 3 && /différentes/.test(r.out), r.out.slice(-150));
const prodlike = path.join(tmp, 'prod.env'); fs.writeFileSync(prodlike, ['STAGING_CONFIRM=YES-TEST-SALONS', ...['A', 'F1', 'F2'].flatMap(k => ['STAGING_' + k + '_URL=https://evil.example.com/' + k, 'STAGING_' + k + '_KEY=k' + k])].join('\n'), { mode: 0o600 });
r = run(Object.assign(fresh('evil'), { BJ_STAGING_ENV: prodlike }), '--real'); ok('URL qui n\'est pas script.google.com/macros/.../exec : refus', r.code === 3, r.out.slice(-150));
console.log(`\n${pass} OK, ${fail} FAIL`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(fail ? 1 : 0);
