# Classement et évaluation

Les commandes PowerShell partent de la racine du dépôt. Python 3.12 et Node 26 ont servi aux tests. Le jeu simulé est généré localement. Les fichiers temporaires de ranking/private sont ignorés par Git.

## Reproduire le modèle et le rapport

```powershell
npm.cmd ci
python -m venv ranking/.venv
.\ranking\.venv\Scripts\python.exe -m pip install -r ranking/requirements.txt
$env:MATCH_SIMULATE="1"
npm.cmd test -- --maxWorkers=2
.\ranking\.venv\Scripts\python.exe ranking/train.py
npm.cmd run build
```

La génération écrit 400 groupes dans `ranking/private/simulation.json`. L’entraînement remplace uniquement `ranking/metrics.json` et `ranking/simulation.lgb`. Les contributions TreeSHAP sont calculées par LightGBM avec `pred_contrib=True`. La dernière colonne est la valeur de base. Les données absentes utilisent −1 dans les caractéristiques numériques, avec 0,5 pour un intérêt inconnu.

## Comparaison locale facultative

```powershell
.\ranking\.venv\Scripts\python.exe -m uvicorn ranking.service:app --host 127.0.0.1 --port 8765
```

Dans le terminal de l’application Next.js, définir `$env:MATCH_SHADOW="1"` avant `npm.cmd run dev`. Le service local reçoit huit valeurs numériques par paire. Le panneau expérimental montre un classement séparé des cinq premiers. Les votes privés sont utilisés uniquement sur le fil de leur auteur. Aucun score de simulation ne remplace le résultat hybride.

Pour les tests BGE, installer `sentence-transformers` avec PyTorch dans l’environnement du service et fournir les chemins locaux de BAAI/bge-m3 et BAAI/bge-reranker-v2-m3 dans `BGE_ENCODER_DIR` et `BGE_RERANKER_DIR`. Activer `MATCH_BGE=1` côté Next.js. Le service compare les libellés de compétences aux titres, résumés et compétences des offres, puis réévalue les vingt meilleurs textes. Cette option est réservée au fil étudiant et aux Reels. Les deux modèles ne sont pas fournis. En cas de délai dépassé ou d’indisponibilité, le moteur conserve le cosinus des vecteurs enregistrés ou retire le critère. Les vecteurs BGE ne sont jamais mélangés aux colonnes Gemini de dimension 768.

## Base de données

Le schéma cible exige les migrations 0001 à 0005 du dépôt Doua puis 0006_match_events.sql. Le service d’écriture vérifie le rôle et la publication de la mission. Les vues et décisions sont des événements privés. Une préférence ne dépose aucune candidature. En l’absence de la migration, le classement par règles reste utilisable mais l’enregistrement d’un vote échoue et affiche un message.

Pour répéter le test isolé des rôles, utiliser une base PostgreSQL en mémoire.

```powershell
npm.cmd install --prefix ranking/private --ignore-scripts @electric-sql/pglite@0.6.4
node ranking/check-privacy.mjs
```

Le test crée les rôles et tables minimaux en mémoire, applique deux fois la migration, vérifie l’accès propriétaire et refuse la lecture anonyme ainsi que l’écriture directe par un étudiant. Il n’ouvre aucune connexion vers Supabase.

## Limite de l’expérience

La simulation sert à vérifier le classement et la fidélité des explications. L’historique de votes ajuste immédiatement les intérêts après rechargement du fil. Aucun réentraînement automatique ne transforme les interactions réelles en étiquettes. Pour un entraînement réel, conserver un instantané des caractéristiques avant décision, valider les résultats avec l’entreprise et l’étudiant, puis séparer les requêtes par date et par utilisateur.
