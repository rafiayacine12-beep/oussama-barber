# Test d'intégration sur Google Apps Script RÉEL (staging)

Ce test exécute le **vrai Hub** (en local, avec un stockage Blob **simulé en mémoire** → aucune donnée Vercel/production touchée) contre **de vrais Apps Script de staging**.

## Garde-fous
- Aucun Apps Script de production : le test refuse de démarrer si le nom du salon (`config.salon.nom`) ne contient pas `TEST` ou `STAGING`.
- Seules les 3 URLs listées dans le fichier de secrets peuvent être appelées.
- Les secrets (URL + `masterkey`) sont lus dans un fichier **local hors Git** (`chmod 600` exigé) et **masqués** dans toute sortie.
- Aucun client réel : tous les noms/téléphones sont fictifs (`TEST …`, `06000001xx`, `065510000x`).
- Le test ne crée aucune réservation. Nettoyage final automatique : chaque salon est remis dans son état de départ (essai / payé / bloqué) via l'API maître.

## Préparation (une seule fois)
1. Créez **3 projets Apps Script de test** (copie de `backend/Code.gs`), déployés en *Web app* (accès « Tout le monde »). Dans chacun :
   - Propriétés du script → `masterkey` = une clé aléatoire différente par salon.
   - Nom du salon (config) contenant `TEST` (ex. « TEST Partner A »).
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
```
Scénario : essai → payé, éligibilité, code Partner provisoire → code personnel, lien unique, inscription, paiement en 2 tranches (200 + 300), activation du site, commission, rejeu, salon bloqué, parrain expiré (parrainage antérieur conservé), refund partiel lié au paiement + reversal unique + rejeu, retrait (Pending → Processing → Paid).

## Après le test
Le nettoyage est automatique (message `état initial restauré` par salon). Si un message `ÉCHEC` apparaît, remettre à la main via l'éditeur Apps Script : propriété `trial` (supprimer) ou `masterkey` inchangée. Vous pouvez ensuite supprimer les 3 projets de test.
