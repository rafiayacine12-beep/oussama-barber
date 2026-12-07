# Test d'intégration sur Google Apps Script RÉEL (staging)

Ce test exécute le **vrai Hub** (en local, avec un stockage Blob **simulé en mémoire** → aucune donnée Vercel/production touchée) contre **de vrais Apps Script de staging**.

## Ce que le script fait (et ne fait pas)
**Sur chaque salon de test (A, F1, F2) — appels `master` de `Code.gs`, journalisés (hôte/op uniquement) :**
| Opération | Effet réel sur Apps Script |
|---|---|
| `info` | lecture seule (statut, stats, nom du salon) |
| `settrial` | écrit la propriété `trial` (fin d'essai ; remet `paid`/`blocked` à faux) |
| `paid` | écrit `trial` : `paid=true` |
| `block` / `unblock` | écrit `trial` : `blocked` |
Rien d'autre : pas de réservation, pas de commande, pas de feuille Google modifiée, pas de `config`, aucune propriété autre que `trial`.

**Données du Hub** : un Hub local avec stockage **en mémoire** (jamais le Blob Vercel réel, jamais le vrai jeton : `BLOB_READ_WRITE_TOKEN='tok'`). Clients, paiements, liens, codes Partner : fictifs, détruits à la fin du processus.

**Données écrites sur disque** : uniquement le fichier de restauration `~/.barber-staging-restore.json` (0600) : date de fin d'essai + numéro `contact` de chaque salon de test. **Ni URL, ni clé, ni code.** Supprimé après restauration vérifiée.

**Sortie** : lignes ✓/✗, soldes fictifs, et un journal réseau (`A:paid×1…`, hôtes refusés). URLs, clés `masterkey`, codes Partner provisoires et choisis sont **masqués** dans toute sortie.

## Garde-fous
- **Liste blanche réseau** : seules les 3 URLs `https://script.google.com/macros/s/…/exec` du fichier de secrets sont appelées. Toute autre requête (production, GitHub, API Vercel, sites des salons) est refusée et comptée.
- **Contrôles AVANT toute modification** (lecture `info` seulement ; sinon arrêt code 4) : nom du salon contenant `TEST` ou `STAGING` ; ≤ 10 réservations et ≤ 5 commandes ; état de départ = **essai daté, ni payé ni bloqué** (sinon la restauration ne pourrait pas être exacte) ; 3 URLs et 3 clés distinctes.
- Fichier de secrets : `chmod 600` exigé, `STAGING_CONFIRM=YES-TEST-SALONS` exigé, jamais dans Git (`*.env` ignoré).
- Aucun client réel : noms `TEST …`, téléphones `06000001xx` / `065510000x`.

## Restauration (même en cas d'échec)
1. L'état de départ est écrit sur disque **avant** la première modification.
2. À la fin — réussite, échec d'un contrôle, exception, Ctrl-C ou SIGTERM — chaque salon est restauré (`settrial` à la date d'origine + `contact`) puis **vérifié** par un `info` (3 essais). Le fichier n'est supprimé qu'après vérification des 3 salons.
3. Crash brutal / coupure (SIGKILL, batterie, réseau) : le fichier reste. Un nouveau test est **refusé** (code 6) tant que la restauration n'a pas été faite : `node run-staging.js --real --restore`.
4. Si la restauration échoue (réseau, quota Google) : code 5, message `restauration NON confirmée` + la valeur exacte de la propriété `trial` à saisir à la main (Paramètres du projet → Propriétés du script) ; le fichier est conservé pour relancer `--restore`. `--forget` supprime le fichier si vous avez tout remis à la main.
Codes de sortie : 0 ok · 1 échec d'un contrôle · 2 crash · 3 configuration refusée · 4 salon refusé (rien modifié) · 5 restauration non confirmée · 6 restauration en attente.

Ces comportements sont testés en simulation par `node hub/tests/staging/restore.test.js` (exception, SIGKILL, échec de restauration, garde-fous).

## Préparation (une seule fois)
1. Créez **3 projets Apps Script de test** (copie de `backend/Code.gs`), déployés en *Web app* (accès « Tout le monde »). Dans chacun :
   - Propriétés du script → `masterkey` = une clé aléatoire différente par salon.
   - Nom du salon (config) contenant `TEST` (ex. « TEST Partner A »).
   - État de départ : **essai daté** (ex. `trial` = `{"end":"2030-06-30"}`), ni payé ni bloqué, sans réservation.
2. Créez le fichier **`~/.barber-staging.env`** (jamais dans le repo, jamais dans la conversation) puis `chmod 600 ~/.barber-staging.env` :
```
STAGING_CONFIRM=YES-TEST-SALONS
STAGING_A_URL=https://script.google.com/macros/s/XXXX/exec
STAGING_A_KEY=...
STAGING_F1_URL=https://script.google.com/macros/s/YYYY/exec
STAGING_F1_KEY=...
STAGING_F2_URL=https://script.google.com/macros/s/ZZZZ/exec
STAGING_F2_KEY=...
```
   A = salon parrain · F1 / F2 = deux filleuls.

## Lancer
```
node hub/tests/staging/run-staging.js           # simulation (vrai Code.gs dans un vm) : valide le script lui-même
node hub/tests/staging/run-staging.js --real    # Apps Script réel de staging
node hub/tests/staging/run-staging.js --real --restore   # (si un test a été interrompu)
```
Scénario : essai → payé, éligibilité, code Partner provisoire → code personnel, lien unique, inscription, paiement en 2 tranches (200 + 300), activation du site, commission, rejeu, salon bloqué, parrain expiré (parrainage antérieur conservé), refund partiel lié au paiement + reversal unique + rejeu, retrait (Pending → Processing → Paid).

## Après le test
Sortie attendue : `restauration X vérifiée` pour A, F1, F2 puis `Fichier de restauration supprimé`. Vous pouvez ensuite supprimer les 3 projets de test.
