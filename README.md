# WOD Athletic Club → Strava

Ajoute automatiquement le WOD du jour de l'Athletic Club à tes séances Strava.

| Activité sur la montre (type Strava) | Programme du club | Titre sur Strava | Type après |
| --- | --- | --- | --- |
| HIIT | CrossTraining | CrossTraining Athletic Club | CrossFit |
| Entraînement | Spé Hybrid | Spé Hybrid Athletic Club | Entraînement |

La description reçoit le WOD du jour et le lien vers la page du club. Les autres séances ne sont jamais modifiées.

## Installation en 3 étapes

### 1. Créer ton application API Strava
Sur [strava.com/settings/api](https://www.strava.com/settings/api) : nom au choix, catégorie « Autre »,
site web et domaine du rappel : `localhost` pour l'instant. Note l'**ID du client** et le **secret du client**.

### 2. Installer le script sur Cloudflare
Clique sur le bouton (crée d'abord un compte Cloudflare gratuit si besoin) :

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/TON-UTILISATEUR/wod-strava)

Cloudflare crée tout seul le script, son stockage et l'exécution toutes les 15 minutes.
Il te demande trois valeurs :
- `STRAVA_CLIENT_ID` : l'ID du client Strava
- `STRAVA_CLIENT_SECRET` : le secret du client Strava
- `SETUP_KEY` : une clé que tu inventes (au moins 20 lettres et chiffres), à noter

À la fin, note l'adresse de ton script, du type `wod-strava.ton-nom.workers.dev`.

### 3. Relier ton compte Strava
1. Dans les réglages API de Strava, clique sur **Modifier** et mets l'adresse de ton script
   (sans `https://`) dans **Domaine du rappel pour l'autorisation**.
2. Ouvre `https://wod-strava.ton-nom.workers.dev/auth?key=TA_CLE` et clique sur **Autoriser**.

C'est tout. Pour tester sans attendre : `https://wod-strava.ton-nom.workers.dev/run?key=TA_CLE`.

## Réglages facultatifs
Dans Cloudflare (Workers et Pages > wod-strava > Paramètres > Variables), pour les séances HIIT :
`PROGRAM` (`crosstraining` par défaut), `ACTIVITY_NAME`, `STRAVA_SPORT` (`Crossfit` par défaut).
