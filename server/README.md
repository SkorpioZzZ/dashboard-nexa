# Nexa — API et comptes

Pour les instructions destinées aux utilisateurs — démarrage, création de compte, connexion et dépannage — consulte le [README principal](../README.md).

L’API utilise PostgreSQL local et gère les comptes, les sessions, les projets et les tâches. Elle est démarrée avec l’interface par la commande `npm run dev` depuis la racine du projet.

## Routes API

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` et `POST /api/auth/logout` gèrent les comptes et les sessions.
- `/api/projects` et `/api/tasks` permettent de lire, créer, modifier et supprimer les données du compte connecté.
- `GET /api/health` vérifie que l’API répond.

Les mots de passe sont hachés avec scrypt. La session utilise un cookie signé, HttpOnly et SameSite=Lax, valable sept jours et vérifié avec la version de session stockée sur le compte. La déconnexion et le changement de mot de passe révoquent les anciens cookies. Les cookies émis avant la migration du schéma doivent être renouvelés en se reconnectant.

## Limitation des tentatives

Les compteurs sont partagés entre les processus API dans PostgreSQL. La connexion est limitée à 20 tentatives par adresse IP sur une fenêtre fixe de 15 minutes, l’inscription à 5 par IP sur une heure, et le changement de mot de passe ainsi que la suppression de compte à 5 tentatives par utilisateur et IP sur 15 minutes. Une limite atteinte renvoie `429` avec `Retry-After`. Les compteurs sont pseudonymisés avec le secret de session et les entrées expirées sont nettoyées périodiquement. Une panne de PostgreSQL bloque temporairement ces opérations avec `503`, sans révéler le détail de l’erreur. Les connexions PostgreSQL échouent au bout de cinq secondes si la base ne répond pas ; l’interface peut alors afficher une erreur et permettre de réessayer au lieu de rester bloquée.

Par défaut, Express ignore `X-Forwarded-For` et utilise l’adresse observée directement par le serveur. Si l’API est derrière un proxy, configure `TRUSTED_PROXIES` avec les adresses IP ou plages CIDR exactes des proxys de confiance, séparées par des virgules. Ne configure pas cette variable pour faire confiance à des proxys que tu ne contrôles pas.

## Migrations

Le schéma est géré par des fichiers SQL numérotés dans `server/migrations/` (`001_baseline.sql`, `002_…`). Au démarrage, l’API applique dans l’ordre ceux qui ne sont pas encore enregistrés dans la table `schema_migrations`, chacun dans sa propre transaction et sous verrou consultatif PostgreSQL. Pour modifier le schéma, ajoute un nouveau fichier `NNN_description.sql` ; ne modifie jamais une migration déjà appliquée.

## Connexion Gmail (optionnelle)

La page Email peut afficher la boîte de réception Gmail d’un utilisateur, en lecture seule (`gmail.readonly`). Sans configuration, Nexa affiche des e-mails de démonstration.

1. Dans la [console Google Cloud](https://console.cloud.google.com), crée un projet et active **Gmail API**.
2. Configure l’écran de consentement OAuth (type « Externe »). Tant que l’application est en mode « Test », ajoute les adresses autorisées dans **Utilisateurs test** (100 au maximum, autorisation à renouveler tous les 7 jours).
3. Crée un **ID client OAuth** de type « Application Web » avec l’URI de redirection `http://localhost:3000/api/mail/callback` (et celle de ton site déployé, par exemple `https://dashboard-nexa.onrender.com/api/mail/callback`).
4. Renseigne `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans `server/.env` (voir `.env.example`). `GOOGLE_REDIRECT_URI` n’est nécessaire que si l’URI de redirection diffère de celle ci-dessus.

Routes : `GET /api/mail/status`, `GET /api/mail/connect` (redirige vers Google), `GET /api/mail/callback`, `GET /api/mail/messages` (30 requêtes par minute et par utilisateur) et `DELETE /api/mail` (déconnecte et révoque l’accès). Le jeton de rafraîchissement est chiffré (AES-256-GCM) avec une clé dérivée de `SESSION_SECRET` : si ce secret change, les utilisateurs doivent reconnecter leur compte. Ne commite jamais `server/.env`.
