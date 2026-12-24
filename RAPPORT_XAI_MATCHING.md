# MicroMissions | Explicabilité du classement réciproque

École Nationale de l’Intelligence Artificielle et du Digital (ENIAD) · IA3-A · Ateliers d’IA avancée · 23 décembre 2026

## Résultat principal

Le moteur hybride explique chaque note en points. Sur 80 classements simulés tenus à l’écart de l’entraînement, LambdaMART ordonne mieux les dix premiers résultats en moyenne dans les deux sens. Son avantage sur le moteur hybride atteint 0,0415 de NDCG côté étudiant et 0,0312 côté entreprise. Ces écarts mesurent la capacité à retrouver les préférences du simulateur. Ils ne permettent pas de prédire le taux de réussite d’une mission réelle.

Le moteur hybride reste actif par défaut. Le modèle appris permet une comparaison expérimentale séparée. La sélection finale appartient aux utilisateurs.

## Une recommandation expliquée

Une mission de six jours exige le machine learning et SQL. L’étudiant dispose de sept jours, déclare un niveau confirmé en ML et a obtenu une note de 80/100 sur six défis liés au ML. Il a aimé une offre de ce domaine. Aucun portfolio validé, historique de réputation ou vecteur exploitable n’est disponible.

| Critère | Points obtenus | Maximum pour ce profil |
|---|---:|---:|
| Compétences | 27,2 | 54,4 |
| Défis techniques | 8,9 | 11,1 |
| Disponibilité | 21,3 | 21,3 |
| Niveau par compétence | 10,8 | 10,8 |
| Intérêts | 2,4 | 2,4 |
| **Total** | **70,6** | **100,0** |

Le moteur reconnaît ML comme synonyme de machine learning. SQL manque au profil. Le côté entreprise obtient 65,5 et le côté étudiant 76,5. Leur moyenne harmonique calculée avant arrondi vaut 70,6. Cette note indique une compatibilité estimée. Elle ne signifie pas que le candidat a 70,6 % de chances d’être recruté.

**Explication contrefactuelle.** Si l’étudiant renseignait SQL au niveau débutant en conservant toutes les autres données, le moteur calculerait 95,2, soit un gain de 24,6 points. Cette simulation met aussi en évidence une limite. Une simple déclaration peut avoir un effet important. Avant toute décision sensible, l’entreprise devrait examiner une réalisation ou un défi SQL. Le gain simulé ne prouve aucune acquisition de compétence.

## Comment la note est construite

Les contraintes explicites bloquent les incompatibilités certaines, par exemple une échéance ferme impossible à tenir. Le schéma courant ne renseigne pas toutes les contraintes optionnelles. Une disponibilité courte réduit donc généralement la note sans éliminer le profil.

Le moteur calcule deux moyennes pondérées. Les coefficients suivants sont des choix de conception à valider avec des évaluateurs externes. Chaque colonne est renormalisée sur les signaux disponibles.

| Signal | Entreprise | Étudiant |
|---|---:|---:|
| Couverture des compétences | 30 | 20 |
| Proximité sémantique | 15 | 25 |
| Défis liés aux compétences | jusqu’à 25 | jusqu’à 5 |
| Meilleure mission validée | 20 | 10 |
| Disponibilité | 5 | 15 |
| Niveau par compétence déclarée | 5 | 5 |
| Réputation positive connue | 5 | 0 |
| Préférences privées | 0 | jusqu’à 10 |
| Même ville si présence exigée | 0 | 5 |

Une compétence d’importance 1 pèse 0,4 contre 1 pour les autres. Les défis sont pondérés par la fraction n/(n+3), où n désigne le nombre de tentatives. Un essai apporte un quart du poids théorique de la compétence, six essais en apportent deux tiers. Un défi absent ne vaut pas un échec. La rubrique de prospection « Talents recommandés » conserve cependant son filtre de consentement et son seuil de trois essais avec au moins 50/100 dans le domaine. Cette règle ne bloque pas une candidature spontanée.

Dans le fil privé, un intérêt exprimé ajoute 1 par compétence et un passage retire 0,35. Seule la dernière décision par mission est comptée dans les 500 dernières décisions. Une annulation neutralise le vote. Une vue n’exprime aucune préférence. La fonction tangente hyperbolique limite le poids des répétitions. L’entreprise ne reçoit pas les votes privés. Sa vue utilise une estimation générique du côté étudiant. Une candidature indique un intérêt explicite, mais la note ne modélise pas encore le budget souhaité ni la préférence pour le télétravail.

Pour les deux scores E et S, le résultat est H = 2ES/(E+S), avec H = 0 si les deux sont nuls. Une faible adéquation d’un côté limite donc le résultat. Pour répartir les points, on multiplie les contributions de E par S/(E+S) et celles de S par E/(E+S). Les dixièmes gagnés et manquants sont arrondis séparément en répartissant les restes. Les lignes affichées reconstituent le total. Ces contributions décrivent le calcul local. Elles ne représentent pas des effets causaux.

## Protocole de comparaison

Le simulateur déterministe crée 400 groupes indépendants de 20 candidats ou offres, avec une graine initiale de 412. Une requête côté étudiant conserve le même profil sur les vingt offres. Une requête côté entreprise conserve la même mission. Les 320 premiers groupes servent à entraîner 60 arbres LambdaMART avec LightGBM. Les 80 derniers groupes évaluent 40 requêtes dans chaque sens. Aucune paire d’un même groupe n’est partagée entre entraînement et test.

La pertinence simulée dépend de l’aptitude latente, du goût du candidat, de sa disponibilité, de sa fiabilité, de la difficulté et d’un bruit aléatoire. Les niveaux de pertinence vont de 0 à 3. Les observations déclarées et les similarités sont bruitées. Aucun modèle de langue réel n’a produit ces similarités. La référence Doua reproduit sa formule initiale sur les entrées simulées. Les profils écartés par les références sont placés en fin de liste. Le scénario des défis seuls est défavorisé quand les essais sont rares.

La précision à 5 mesure la fraction pertinente des cinq premiers. Le rappel à 10 mesure la fraction de tous les résultats pertinents retrouvée parmi les dix premiers. Le seuil de pertinence vaut 2. La NDCG à 10 tient compte des quatre grades et de leur position. Le MRR est la moyenne de l’inverse du rang du premier résultat pertinent. Une requête sans résultat pertinent contribue zéro.

### Étudiant vers missions

| Méthode | P@5 | Rappel@10 | NDCG@10 | MRR |
|---|---:|---:|---:|---:|
| Doua | 0,575 | 0,7378 | 0,8099 | 0,8208 |
| MicroMissions initial | 0,570 | 0,7697 | 0,7971 | 0,7633 |
| Défis seuls | 0,415 | 0,5838 | 0,6029 | 0,5900 |
| Hybride | 0,595 | 0,7826 | 0,8159 | 0,7790 |
| LambdaMART | **0,615** | **0,8084** | **0,8574** | **0,8417** |

### Entreprise vers étudiants

| Méthode | P@5 | Rappel@10 | NDCG@10 | MRR |
|---|---:|---:|---:|---:|
| Doua | 0,530 | 0,7466 | 0,7674 | **0,8642** |
| MicroMissions initial | 0,515 | 0,8104 | 0,7942 | 0,7484 |
| Défis seuls | 0,345 | 0,5039 | 0,5957 | 0,6815 |
| Hybride | 0,525 | 0,8442 | 0,8105 | 0,7484 |
| LambdaMART | **0,545** | **0,8478** | **0,8417** | 0,7842 |

Si une entreprise ne lit que la première candidature pertinente, le MRR donne un avantage à la méthode Doua. Si elle examine une liste de dix, LambdaMART obtient la meilleure NDCG. Il faut donc choisir la métrique selon l’usage. Une seule graine et quarante requêtes par sens ne justifient aucune conclusion de supériorité statistique.

## Explication du modèle appris avec TreeSHAP

LightGBM calcule une contribution signée par variable et une valeur de base. Pour les 1 600 observations de test, le script vérifie que leur somme reproduit la prédiction brute à la tolérance numérique près. Une valeur positive augmente le score de classement par rapport à la base. La moyenne des valeurs absolues décrit l’ampleur moyenne des variations, sans indiquer leur sens.

| Variable | Moyenne absolue TreeSHAP |
|---|---:|
| Disponibilité | 0,75882 |
| Compétences | 0,36903 |
| Niveau | 0,27106 |
| Similarité | 0,24225 |
| Défis | 0,19749 |
| Portfolio | 0,12711 |
| Intérêts | 0,05285 |
| Réputation | 0,03409 |

La disponibilité domine dans cet échantillon. Le simulateur l’utilise directement dans la création des étiquettes. Ce résultat peut donc refléter le protocole. Les valeurs TreeSHAP sont exprimées dans l’unité brute du modèle appris et ne doivent pas être confondues avec les points sur 100 de l’interface hybride.

## Validation et limites

- Sur la copie locale des cinq étudiants et des 25 missions de démonstration, le spécialiste attendu arrive premier dans les 25 cas. Chaque étudiant retrouve les cinq offres de son domaine en tête. Les catégories ont été construites pour correspondre. Ce contrôle détecte les régressions évidentes.
- La migration des préférences a été testée sur une base PostgreSQL embarquée avec des rôles simulés. Une connexion à la base Supabase cible reste nécessaire pour vérifier le parcours complet.
- Les vecteurs Gemini existants sont utilisables lorsqu’ils sont disponibles. L’extension locale BGE-M3 et le reclassement des vingt meilleurs textes par BGE Reranker sont optionnels. Le téléchargement des modèles n’a pas abouti pendant ce test.
- Le fil et les Reels examinent respectivement les 200 et 100 dernières offres publiées. Les mesures comparent le classement de listes fournies, sans valider le rappel à l’échelle d’un catalogue plus grand.
- Les classements de profils peuvent avantager les personnes disposant d’un historique. Il faut suivre séparément les nouveaux inscrits, mesurer l’exposition des profils sans défi et évaluer plusieurs langues. Les votes reflètent les offres affichées et sont sensibles au biais de position.

## Décision avant mise en production

Conserver le moteur explicable par défaut. Recueillir des jugements indépendants côté étudiant et entreprise, enregistrer les caractéristiques disponibles au moment de chaque impression et relier les résultats ultérieurs sans fuite temporelle. Évaluer sur une période plus récente avec des profils inconnus, plusieurs graines et des intervalles de confiance par requête. Mesurer également les acceptations mutuelles, les missions terminées et les délais de réponse. Le modèle appris ne doit influencer le classement réel qu’après cette validation.

Les résultats lisibles par machine figurent dans [metrics.json](ranking/metrics.json). Le [protocole reproductible](ranking/README.md) précise les commandes et les options.
