# Barber Junior — Réservation en ligne

Site de réservation (une seule page) pour Barber Junior, Tabriquet, Salé.

- `index.html` : le site. Toute la configuration (services, prix, coiffeurs, horaires, WhatsApp) est dans l'objet `CONFIG` en haut du fichier.
- `backend/Code.gs` : backend Google Apps Script relié à la Google Sheet « Réservations Barber Junior ».

Pour annuler une réservation : écrire `annulé` dans la colonne `statut` de la Sheet.

## Code.gs v12 (déc. 2026)
Nouveautés : spécialité + coiffeur favori, avant/après, commission par coiffeur, acompte optionnel, liste « clients à relancer » (admin).
Le backend doit être mis à jour (Apps Script → nouveau déploiement) pour activer spécialité, commission, avant/après et acompte ; sans mise à jour, l'admin affiche un message et le reste du site fonctionne comme avant.
