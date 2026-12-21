# Intégration XAI locale
Copier le dossier src dans la racine du projet (fusion, aucun fichier existant n'est remplacé si les chemins sont nouveaux). Le client src/lib/ml/client.ts existant est requis. ML_API_URL=http://127.0.0.1:8000 dans .env.local. Lancer les deux serveurs.
- /missions/<UUID>/xai : entreprise propriétaire ou étudiant assigné, mission en_cours uniquement.
- /admin/xai : rôle admin selon requireRole existant. Données synthétiques seulement.
- POST /api/ml/simulate : recalcul serveur des features, modification hypothétique du délai uniquement, aucune écriture.
- Vérifier la compilation : npx tsc --noEmit. Tester avec les deux rôles et un compte tiers.
- Ajouter des liens dans les pages existantes après avoir inspecté leurs variables. Aucun remplacement des pages existantes.
- Les prédictions utilisent les valeurs courantes, pas un snapshot à l'attribution ; ne pas interpréter comme un modèle dynamique du retard restant. Vérifier la sémantique de on_time dans actions.ts. Le modèle n'est pas validé sur données réelles.
- Sécurité existante : la migration 0001 accorde UPDATE sur profiles aux utilisateurs authentifiés, avec une politique sur leur propre ligne. Vérifier que les migrations suivantes empêchent une modification de role avant exposition publique. Ne pas appliquer de changement SQL sans audit de l'équipe.
- FastAPI doit rester privé et accessible depuis Next.js uniquement. localhost ne fonctionne pas entre deux hébergements distincts.
