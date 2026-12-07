# BARBER JUNIOR PARTNERS — notes techniques

## Architecture existante (audit)
- Hub = site statique + `api/hub.js` (une fonction Vercel, `POST {pin, op}`), état chiffré AES-256-GCM dans Vercel Blob (`hub/s-<seq>.bin`).
- Identité client = `st.clients[]` (id, `telephone`, `admin_pin`, `statut`, `site_url`, `prix_dh`). Paiements = `st.pays[]` (type `setup|abonnement|autre`). Statut actif = `statut === 'paye'` (renvoyé par le Code.gs du salon via `applyInfo`). Activation du site = `site_url` renseigné (deploySite) + `statut === 'paye'`.
- Auth admin = PIN owner/team ; il n'existait pas d'authentification pour les salons dans le Hub.

## Intégration (additive)
- `lib/partners.js` (toute la logique), état dans `st.pt` (aucune donnée existante modifiée).
- `api/hub.js` : verrou optimiste (`save` écrit `s-<seq+1>` avec `allowOverwrite:false`; conflit => relecture + rejeu), ops `p_*` (public/partenaire), `pa_*` (owner uniquement), `claim` dans `intake`, `sweep` après les ops qui changent paiements/activation et au cron quotidien.
- Auth partenaire : téléphone du salon + code admin du salon (même code que celui généré par le Hub), verrouillage 15 min après 10 échecs (par IP et par téléphone).
- Pages : `/partners[/dashboard|links|wallet|transactions|withdraw|help]`, `/inscription?ref=TOKEN` (parrainé), `/admin/partners` (onglet « Partners » du Hub).

## Règles (implémentées côté serveur)
- Éligible : `statut ∈ settings.eligible` (défaut `['paye']`). Lien : token aléatoire 192 bits, 30 j, 1 seul client, jamais consommé par une visite ; attribution atomique (CAS) à l'inscription d'un client réellement nouveau (téléphone inconnu, y compris archive).
- Qualification : somme des paiements `setup` ≥ `prix_dh` **et** site activé, avant `première visite + 30 j`. Commission unique à vie par client (`ext = COM-<client>`), montant figé dans le parrainage.
- Ledger append-only : commission, reversal (lié, idempotent par référence), wd_reserve / wd_release / wd_paid. Solde = somme du ledger.
- Retraits : Pending → Processing → Paid (confirmation explicite) ; Processing → Pending (raison) ; rejet avec raison libère la réservation.
- Audit complet des actions admin/partenaire ; notifications in-app partenaire (dédupliquées) + push admin existant.

## Limites connues / à configurer
- Le « remboursement » n'existe pas dans le Hub : l'admin le déclare dans Partners > Références > « Remboursement client… » (référence unique).
- Le moment du paiement complet vient de la date du paiement saisie (jour) ; l'activation est constatée au prochain passage du Hub (chaque ouverture/action admin + cron quotidien).
- Aucune variable d'environnement nouvelle.

## Final review (branche `partners`, avant merge)
- **Éligibilité** : `statut==='paye'` ET `site_url` ET non bloqué (Code.gs peut renvoyer paid+blocked : le statut reste `paye`, d'où le test `info.blocked`). Vérifiée EN DIRECT auprès du Code.gs du salon avant chaque génération de lien (repli sur le dernier statut connu si injoignable). Les parrainages déjà enregistrés restent valides.
- **Auth** : tel + code admin du salon ; comparaison timing-safe ; verrou 10 échecs / 15 min par IP et par téléphone existant ; le code partenaire n'ouvre ni le Hub ni `pa_*`. Limite connue : `admin_pin` est stocké en clair dans l'état chiffré AES-256-GCM (comme avant le module) ; pas de hash.
- **Remboursement** : `pa_act refund {id, pay_id, amount, reference, reason}` ; total ou partiel ; lié au paiement `setup` d'origine ; référence unique (idempotent si mêmes valeurs, `refdup` sinon) ; plafond = reste remboursable ; un seul reversal par commission ; `delpay` refusé si le paiement est lié (`payref`).
- **Délais** : lien non utilisé = 30 j depuis création ; qualification = 30 j depuis la 1re visite valide ; indépendants.
- **Écritures** : `p_check` invalide et `p_data`/`p_login` en lecture n'écrivent plus l'état.
- **Tests** : `node hub/tests/partners.test.js` (mocks, 91 contrôles) et `node hub/tests/partners.real-codegs.test.js` (vrai `backend/Code.gs` exécuté dans `vm`, 24 contrôles).

## Code Partner indépendant (décision finale)
- Connexion Partners = téléphone du salon + **code Partner** (`st.pt.pins[client_id]`), distinct de `admin_pin` (inchangé, toujours utilisé par le Hub / l'espace salon). Le code admin n'ouvre plus Partners ; le code Partner n'ouvre ni le Hub ni l'admin.
- Stockage : scrypt (N=32768, r=8, p=1), sel aléatoire 16 o par code, empreinte 64 o, comparaison à temps constant ; vérification factice même si aucun code n'existe (pas de fuite par le temps). Format `scrypt$N$r$p$sel$hash` (paramètres relus à la vérification → durcissables sans migration). Jamais en clair, jamais renvoyé par une API, jamais dans l'audit.
- **Création / réinitialisation** (Hub → onglet Partners → « Accès Partner ») : réservé au rôle owner ; le serveur génère un code provisoire à 8 chiffres (`crypto.randomInt`), l'affiche UNE fois à l'admin (réponse `no-store`), le hache et marque `must_change`. L'admin le transmet au salon (WhatsApp).
- **Premier accès** : le partenaire doit choisir son code (8–12 chiffres, ni suite, ni chiffres répétés, ni lié au téléphone / au code admin, ≠ ancien) ; tant que ce n'est pas fait, toute autre opération renvoie `mustchange`.
- **Changement** : `p_pin_change` (ancien code requis) depuis Aide & Support. **Réinitialisation** : l'admin régénère un provisoire (l'ancien est invalidé et le verrou levé). **Révocation** : `pin_revoke`.
- Journal d'audit : `partner_pin.create|reset|change|revoke` (sans aucune valeur). Verrouillage 10 échecs / 15 min par IP et par téléphone existant : inchangé.
- Migration : aucun partenaire existant n'a de code → aucun accès tant que l'admin n'en a pas créé un (comportement volontaire).
