# NEXA
## Dossier technique
Application web de gestion de projets, de tâches et de collaboration
**Conception · Architecture · Sécurité · Validation**
Auteurs : Ousmane Kane et Alexandre Zapolski

---

## Synthèse exécutive

Nexa est une application web de gestion de projets et de tâches. Elle centralise les informations de travail dans un espace partagé : avancement, responsabilités, échéances, activité et quiz. Le projet répond au besoin de suivre plusieurs projets sans disperser les tâches et les dates limites dans des outils différents.

L’application associe une interface React, une API REST Node.js/Express et une base relationnelle PostgreSQL. Les opérations sensibles sont contrôlées côté serveur : validation des entrées, authentification par session, droits sur les projets et limitation des tentatives de connexion. En plus de l’espace avec compte, un mode démo local permet d’explorer l’interface et de jouer au quiz sans enregistrer de données.

**Résultat :** un produit fonctionnel orienté gestion d’équipe, accompagné de tests ciblés et exécutable localement avec Docker Compose. Le dépôt ne configure pas encore d’hébergement de production.

## 1. Présentation du produit

### Objectif

Nexa aide une équipe à organiser ses projets et à suivre le travail jusqu’à sa réalisation. Une tâche est rattachée à un projet, reçoit un statut et peut comporter un responsable et une échéance. Le tableau de bord synthétise l’avancement afin de rendre visibles les retards et les prochaines échéances.

### Fonctionnalités principales

- **Projets :** création, modification, suppression, échéance, description et couleur.
- **Tâches :** gestion du titre, du responsable, de la date et du statut; déplacement entre les colonnes du Kanban.
- **Collaboration :** partage d’un projet avec un compte Nexa existant et contrôle des autorisations selon le rôle.
- **Pilotage :** tableau de bord, calendrier et journal d’activité.
- **Quiz :** parties de cinq questions, limitées à trois minutes; classement hebdomadaire pour les comptes connectés.
- **Personnalisation :** préférences de présentation et raccourcis conservés localement dans le navigateur.

### Indicateurs du tableau de bord

Les chiffres sont calculés à partir des données affichées, et non de valeurs de démonstration fixes. Le tableau de bord présente le nombre de projets non terminés, le taux de tâches terminées, les tâches en retard, les tâches dont l’échéance tombe dans les sept prochains jours et la répartition des tâches selon les quatre statuts : « À faire », « En cours », « En revue » et « Terminé ». Une tâche terminée n’est comptée ni comme en retard ni comme à venir.

### Mode démo

Le mode démo fournit des projets, des tâches et une activité fictifs. Les modifications de projets et de tâches sont conservées en mémoire le temps de la visite, puis abandonnées en quittant la démo. Le quiz de découverte calcule un score local, sans appel au classement ni enregistrement sur le serveur. Le partage d’un projet et les opérations sur un compte restent réservés aux sessions authentifiées.

---

## 2. Architecture technique

### Vue logique

```mermaid
flowchart LR
  Browser["Navigateur<br/>React 19 · React Router"]
  API["API REST<br/>Node.js · Express 5<br/>Zod · autorisations"]
  DB[("PostgreSQL 17<br/>données métier")]
  Docker["Docker Compose<br/>base locale"]
  Browser -->|"HTTP / JSON<br/>cookie de session"| API
  API -->|"requêtes SQL paramétrées"| DB
  Docker -. "héberge en développement" .-> DB
```

### Rôle des composants

- **Client — React 19 et Vite 8 :** affiche les pages, gère les formulaires et présente l’état des projets. React Router organise la navigation; `@dnd-kit` permet le déplacement des tâches dans le Kanban. Le hook `useWorkspaceData` centralise le chargement et les modifications des projets, tâches et événements.
- **Serveur — Node.js et Express 5 :** expose l’API sous `/api`, authentifie les requêtes, vérifie les permissions et applique les validations avec Zod. `pg` assure l’accès à PostgreSQL.
- **Stockage — PostgreSQL 17 :** conserve les comptes, projets, tâches, partages, événements, tentatives de quiz et compteurs de limitation.
- **Environnement local — Docker Compose :** lance PostgreSQL sur le port local 5433. Le script `npm run dev` démarre la base, vérifie sa disponibilité, puis lance l’API et Vite.

### Échange d’une requête

1. Le navigateur envoie une requête HTTP à l’API, avec le cookie de session lorsque l’action nécessite une connexion.
2. Express vérifie la session, valide le format des données et contrôle les droits applicables à la ressource.
3. Le serveur lit ou modifie les données dans PostgreSQL au moyen de requêtes SQL paramétrées.
4. L’API renvoie une réponse JSON. Le client actualise l’espace de travail pour refléter le résultat.

Au chargement d’une session valide, le client récupère le profil puis les projets, les tâches et l’activité. Les trois collections de l’espace sont chargées en parallèle.

## 3. Modèle de données et règles métier

| Entité | Rôle |
| --- | --- |
| `users` | Comptes, identifiants de connexion et version de session. |
| `projects` | Projets appartenant à un compte; informations descriptives et échéance. |
| `tasks` | Tâches rattachées à un projet, avec statut, responsable et échéance. |
| `project_members` | Partage d’un projet et rôle accordé à chaque membre. |
| `activity_events` | Historique des actions réalisées sur les projets et les tâches. |
| `quiz_attempts` | Questions attribuées, durée, score et date d’une partie authentifiée. |
| `rate_limit_buckets` | Compteurs partagés de tentatives d’authentification et de gestion du compte. |

Une tâche référence son projet. Les contraintes relationnelles assurent la cohérence entre propriétaire, projet et tâches; la suppression du compte ou du projet entraîne la suppression des données qui en dépendent. Les permissions ne sont pas uniquement visuelles : l’API vérifie à nouveau le rôle avant chaque opération protégée.

### Rôles d’un projet partagé

| Rôle | Droits principaux |
| --- | --- |
| Lecteur (`lecteur`) | Consulter le projet et ses tâches. |
| Développeur (`developpeur`) | Créer, modifier et assigner des tâches. |
| Responsable (`responsable`) | Gérer les tâches, modifier le projet et gérer ses membres. |
| Administrateur (`administrateur`) | Gérer les rôles et réaliser les opérations d’administration du projet. |

Le propriétaire conserve les droits de gestion complets. Les rôles sont contrôlés par le serveur; l’interface masque également les actions inaccessibles pour éviter de proposer des commandes inutilisables.

---

## 4. Sécurité et fiabilité

### Authentification et sessions

Les mots de passe ne sont pas conservés en clair. Le serveur dérive leur empreinte avec `scrypt` et un sel aléatoire. Après connexion, il émet un cookie signé par HMAC-SHA-256, marqué `HttpOnly` et `SameSite=Lax`, avec une durée de validité de sept jours. Le cookie contient une expiration et une version de session comparée à celle du compte en base. La déconnexion et le changement de mot de passe permettent de révoquer les sessions précédentes. En production, le cookie est aussi marqué `Secure`.

### Validation et autorisations

Zod valide les entrées reçues pour les comptes, projets, tâches, rôles et réponses de quiz. Les requêtes PostgreSQL sont paramétrées. Le middleware d’authentification protège les routes privées et les contrôles d’accès sont appliqués côté serveur avant les modifications.

Pour le quiz authentifié, le serveur choisit les questions, conserve la partie et calcule le score à partir des réponses reçues. Il contrôle l’appartenance de la partie au compte, la durée et les soumissions répétées; le navigateur ne décide donc pas du score versé au classement.

### Protection contre les tentatives répétées

Les limites sont stockées dans PostgreSQL afin d’être communes aux processus de l’API :

- connexion : 20 tentatives par adresse IP sur 15 minutes;
- inscription : 5 tentatives par adresse IP sur une heure;
- changement de mot de passe et suppression de compte : 5 tentatives par compte et adresse IP sur 15 minutes.

Une limite dépassée renvoie HTTP 429 et `Retry-After`. Les identifiants de compte ou d’adresse IP utilisés pour les compteurs sont pseudonymisés avec le secret de session. L’adresse transmise par un proxy n’est prise en compte que si ce proxy est explicitement déclaré de confiance.

### Limites actuelles

Le dépôt décrit un environnement de développement local, pas une mise en production : il ne fournit pas de déploiement cloud, de sauvegardes externes ni de configuration complète d’exploitation. La page Email contient des exemples, et les préférences, raccourcis et fiches du carnet d’équipe restent dans le navigateur. Les réglages de notification ne déclenchent pas encore de notifications réelles.

---

## 5. Quiz, démonstration et expérience utilisateur

Une partie authentifiée présente cinq questions tirées au hasard parmi les questions de la catégorie choisie. Le temps maximal est de trois minutes et chaque bonne réponse rapporte 100 points. Le classement retient le meilleur score hebdomadaire par compte; en cas d’égalité, le temps le plus court départage les résultats. Le classement est calculé par l’API à partir des tentatives terminées.

La démo reproduit le parcours du quiz dans le navigateur : choix d’une réponse, progression, compte à rebours et résultat. Elle ne contacte pas les routes de quiz et son score n’est pas soumis au classement. Cette séparation permet d’essayer l’expérience sans créer de faux compte ni écrire de données fictives dans la base.

L’interface inclut également des états vides explicites, des libellés accessibles pour les actions du quiz, des confirmations de suppression et des adaptations pour les écrans étroits et les préférences de réduction des animations.

## 6. Vérification et lancement

### Vérifications réalisées

À la date de ce rapport, la suite de tests du client réussit : **38 tests sur 38**. Oxlint ne signale pas d’erreur et la compilation de production Vite aboutit. Les tests couvrent notamment l’authentification de l’interface, le tableau de bord, les formulaires et les parcours du quiz, dont la partie locale en démo.

Le serveur dispose aussi de tests Jest et Supertest, notamment pour les permissions, les sessions, les quiz et la limitation de débit. Ils utilisent une base PostgreSQL de test distincte; ils ne sont pas comptés dans les 38 tests du client ci-dessus.

### Démarrage en local

Prérequis : Node.js conforme à la version indiquée dans le README, npm et Docker Compose disponibles.

1. Installer les dépendances : `npm ci --prefix client` puis `npm ci --prefix server`.
2. Créer `server/.env` depuis `server/.env.example` et définir un `SESSION_SECRET` aléatoire d’au moins 32 caractères.
3. À la racine du dépôt, exécuter `npm run dev`. Docker Compose démarre PostgreSQL; le script attend sa disponibilité avant de démarrer le client et l’API.
4. Ouvrir `http://127.0.0.1:5173`. L’interface de développement utilise Vite; l’API écoute sur le port 3000 et expose `GET /api/health`.

Les données de développement sont conservées dans le volume Docker PostgreSQL nommé `nexa-postgres`. Le supprimer avec l’option `-v` efface les données locales.

## 7. Pistes d’évolution

1. **Déploiement contrôlé :** définir l’environnement de production, gérer les secrets hors du dépôt, activer TLS, configurer les sauvegardes et documenter la restauration.
2. **Collaboration enrichie :** ajouter des commentaires de tâche, des pièces jointes et des notifications réellement distribuées.
3. **Qualité continue :** exécuter les tests du client et du serveur dans une intégration continue, puis ajouter des tests de bout en bout sur les parcours principaux.
4. **Données et pilotage :** permettre l’export de rapports et faire évoluer les indicateurs en fonction des besoins utilisateurs.

Ces propositions constituent une feuille de route; elles ne sont pas présentées comme des fonctions déjà livrées.

## Conclusion

Nexa réunit une interface de suivi, une API protégée et un stockage relationnel dans une architecture claire, adaptée au développement local. Les projets, les tâches, les rôles et les événements s’appuient sur des données cohérentes; les contrôles importants sont appliqués côté serveur. Le mode démo et le quiz local facilitent la présentation du produit, tandis que les tests, le lint et le build attestent de l’état vérifié du client. L’étape suivante est de valider les besoins de remise, puis de planifier l’hébergement et l’exploitation avant toute mise en production.

### Références techniques du dépôt

`client/src/App.jsx` · `client/src/hooks/useWorkspaceData.js` · `client/src/pages/DashboardPage.jsx` · `client/src/pages/QuizPage.jsx` · `server/src/server.js` · `server/src/db.js` · `server/src/rateLimit.js` · `docker-compose.yml` · `README.md`
