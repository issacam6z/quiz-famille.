# Quiz Famille

Site de quiz inspire des jeux de quiz en direct, avec comptes, creation de quiz, codes de partie et classement.

## Lancer sur ton ordinateur

Il faut Node.js.

```bash
npm start
```

Puis ouvre :

```text
http://localhost:3000
```

## Publier en vrai sur internet

Le plus simple pour ce projet est Render.

1. Cree un compte sur https://render.com
2. Mets ce dossier dans un depot GitHub
3. Sur Render, clique sur `New` puis `Web Service`
4. Choisis ton depot
5. Mets ces reglages :
   - Build Command : rien, ou `npm install`
   - Start Command : `npm start`
   - Runtime : Node
   - Environment Variable : `SITE_URL` avec l'adresse publique Render
6. Clique sur `Deploy`

Render donnera une vraie adresse du style :

```text
https://quiz-famille.onrender.com
```

Cette adresse marchera sur Google Chrome, Safari, telephone, tablette, etc.

## Apparaitre sur Google

Une fois le site publie :

1. Va sur https://search.google.com/search-console
2. Ajoute l'adresse publique de ton site
3. Demande l'indexation de la page d'accueil
4. Verifie que ces pages existent :
   - `/robots.txt`
   - `/sitemap.xml`

Google peut prendre quelques jours avant d'afficher le site dans les resultats.

## Fonctionnalites

- Creation de compte
- Connexion
- Quiz sauvegardes cote serveur
- Ajout de questions avec 4 reponses
- Lancement d'une partie avec un code
- Rejoindre une partie avec un pseudo
- Score et classement

## Note

La base de donnees est un fichier local `data/db.json`. C'est bien pour une premiere vraie version. Pour une grosse application publique, il faudra remplacer ce fichier par une vraie base comme PostgreSQL, Supabase ou Firebase.
