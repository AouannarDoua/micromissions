# MicroMissions

Plateforme de **micro-missions rémunérées** entre étudiants et PME marocaines.

- **Côté PME**, un assistant IA transforme un besoin écrit librement (français, arabe ou darija) en fiche de mission. La fiche contient les livrables, les compétences, la durée et un prix tiré de la grille interne.
- **Côté étudiant**, un fil « Missions pour vous » classe les missions par pertinence et explique pourquoi chacune correspond au profil.

Parcours couvert par le MVP : besoin → fiche IA → mission publiée → recommandation → candidature → acceptation (dépôt simulé) → livraison → révision ou validation (libération simulée) → évaluation et score. L'administrateur vérifie les comptes, tranche les litiges et suit les transactions.

## Architecture : monolithe modulaire

| Couche | Technologies |
|---|---|
| Présentation | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Application | Server Actions et Route Handlers Next.js, validation Zod, contrôle des rôles |
| IA | Vercel AI SDK : **Gemini Flash** (sortie JSON imposée par un schéma Zod), **Mistral** en secours |
| Données | Supabase : PostgreSQL + RLS, Auth (e-mail confirmé), pgvector |
| Infrastructure | Vercel (hébergement + Cron), GitHub, Resend (e-mails) |

```
src/
  app/
    actions.ts            toutes les actions serveur (auth, missions, candidatures, livraisons, admin)
    api/ai/brief/         besoin → fiche IA (anonymisation, Gemini/Mistral, contrôle, prix)
    api/cron/reminders/   relance quotidienne des livraisons non validées
    entreprise/ etudiant/ admin/ missions/[id]/ profil/ login/ signup/
  lib/
    ai/                   schéma de la fiche, appel au modèle, anonymisation (loi 09-08)
    recommendation.ts     matching partagé du fil, des Reels et des candidatures
    workflow.ts           machine à états de la mission
    missions.ts           changeStatus() : seul point qui modifie un statut, avec journal d'audit
    payment.ts            interface PaymentProvider + fournisseur simulé
    email.ts              notifications internes + e-mails Resend
supabase/
  migrations/0001_schema.sql   tables, types, RLS, trigger de création de profil
  seed.sql                     22 compétences, 7 types de mission, grille de prix en MAD
```

**Règles de sécurité :**
- Les lectures passent par le client Supabase de l'utilisateur, donc par les règles RLS.
- Les écritures passent par les actions serveur. Chacune vérifie d'abord le rôle et la propriété, puis utilise la clé service.
- Le prix vient toujours de la grille, jamais du modèle ni du navigateur.

## Nouveautés v1.1

- **Temps réel** : les pages se mettent à jour seules (Supabase Realtime, avec un rafraîchissement de secours toutes les 30 s).
- **Notifications** : une cloche dans l'en-tête affiche le nombre de notifications non lues et la liste ; cliquer sur une notification ouvre la page concernée.
- **Import du CV** : l'étudiant dépose son PDF, Gemini en extrait la filière, l'établissement, une présentation et les compétences de la taxonomie avec un niveau. Les champs déjà remplis ne sont jamais écrasés. Le CV est stocké dans un bucket privé.
- **Reels de missions** : à chaque publication, Gemini écrit le script d'un Reel de 15 secondes (accroche, 2 ou 3 points clés, appel à postuler, voix off). L'étudiant fait défiler les missions en plein écran vertical, classées par pertinence, avec la voix du navigateur (Web Speech API, gratuite), et peut postuler sans quitter le Reel. Sans IA, un script de secours est construit à partir de la fiche.

## Nouveautés v1.2

- **Voix Gemini** : à la publication d'une mission, la scène animée est doublée par Gemini TTS (modèle `GEMINI_TTS_MODEL`, par défaut `gemini-2.5-flash-preview-tts`), avec une voix différente par personnage. L'audio est généré après la réponse (`after()`), stocké dans le bucket public `scene-audio` (`<mission>/<plan>.wav`) et son URL est enregistrée dans chaque plan. Si un fichier manque (pas de clé, quota, bucket absent), le lecteur reprend la voix du navigateur.
- **Mode BD** : la version texte de la scène devient une bande dessinée, une case par plan, avec les décors SVG et les personnages DiceBear existants, la réplique dans une bulle. Aucune image n'est générée par IA.
- **Talents (PME)** : sur `/entreprise`, un fil vertical type Reels présente les étudiants les mieux notés. Pour chacun, Gemini écrit une courte scène à partir des seuls champs publics (prénom, ville, filière, établissement, bio nettoyée, compétences, titres des missions validées). L'e-mail, le téléphone et le nom de famille ne sont jamais lus ni envoyés. Sans IA, une scène de secours est construite. Le bouton « Inviter » envoie une notification à l'étudiant pour une des missions publiées de l'entreprise.

## Nouveautés v1.4 : Reel jouable et matching par compétences démontrées

- **Mini-défis** (`/etudiant/defis`) : un fil vertical de défis de 20 à 30 secondes, tous tirés de missions ouvertes (vote, quiz, bug, graphique) en Design, Développement, Marketing, Data et Rédaction. Après la réponse : correction, statistiques des autres participants, puis mission réelle associée (description, entreprise, rémunération, durée) et candidature.
- **Chronomètre et correction côté serveur** : une seule tentative par défi ; la bonne réponse n'est jamais envoyée avant la réponse de l'étudiant.
- **Score démontré**, par domaine et par compétence (`src/lib/challenges.ts`) : 80 points pour la bonne réponse et jusqu'à 20 pour la rapidité, pondérés par la difficulté (1 / 1,5 / 2) et ramenés vers 40 quand il y a peu de réponses.
- **Talents recommandés** (`/entreprise`, `src/lib/talents.ts`) : 60 défis sur les compétences de la mission + 15 score du domaine + 5 compétences déclarées + 10 réputation + 10 disponibilité. Il faut au moins 3 défis joués et un score de 50 dans le domaine. L'entreprise peut inviter un profil à postuler ; l'étudiant peut refuser d'être recommandé.
- **Origine des défis** : à la publication (ou à la demande pour une mission existante), Gemini en écrit jusqu'à 3 à partir de la fiche ; l'entreprise les relit avant leur mise en ligne. Elle peut aussi écrire les siens. Un défi quitte le fil quand sa mission n'est plus ouverte.

## Installation

1. **Supabase.** Créez un projet gratuit sur [supabase.com](https://supabase.com). Dans **SQL Editor**, exécutez dans l'ordre `supabase/migrations/0001_schema.sql`, `supabase/seed.sql`, puis les migrations suivantes de `supabase/migrations/` dans l'ordre (`0002` à `0005`). `0005_scene_audio_bucket.sql` crée le bucket `scene-audio` (lecture publique, écriture réservée à la clé service). Vous pouvez aussi le créer à la main dans Storage : bucket public nommé `scene-audio`, type MIME `audio/wav`, 5 Mo maximum.
2. **Auth.** Dans Supabase → Authentication → URL Configuration, mettez `http://localhost:3000` comme Site URL et ajoutez `http://localhost:3000/auth/callback` aux Redirect URLs. Ajoutez aussi l'URL Vercel après le déploiement.
3. **Clés.** Copiez `.env.example` en `.env.local` et remplissez :
   - les 3 clés Supabase ;
   - `GOOGLE_GENERATIVE_AI_API_KEY`, à créer sur [Google AI Studio](https://aistudio.google.com) ;
   - en option : `MISTRAL_API_KEY`, `RESEND_API_KEY`, `CRON_SECRET`, `GEMINI_TTS_MODEL` (modèle de voix, par défaut `gemini-2.5-flash-preview-tts`).
4. **Lancer :**
   ```bash
   npm install
   npm run dev
   ```
   Ouvrez http://localhost:3000.
5. **Créer un administrateur.** Inscrivez-vous normalement, puis exécutez dans le SQL Editor :
   ```sql
   update profiles set role = 'admin' where email = 'votre@email.ma';
   ```

## Déploiement sur Vercel

1. Importez le dépôt GitHub sur [vercel.com](https://vercel.com).
2. Ajoutez les mêmes variables d'environnement, avec `NEXT_PUBLIC_SITE_URL` égal à l'URL Vercel.
3. Déployez. La tâche planifiée de `vercel.json` relance chaque jour les entreprises dont une livraison attend depuis plus de 3 jours.

## Démo du parcours complet

1. **Entreprise** : inscrivez-vous, générez une fiche, corrigez-la si besoin, puis publiez-la.
2. **Étudiant** : dans une autre fenêtre de navigation privée, inscrivez-vous, ajoutez vos compétences dans le profil, puis postulez depuis « Missions pour vous ».
3. **Entreprise** : acceptez le candidat (le dépôt est simulé).
4. **Étudiant** : déposez le lien de la livraison.
5. **Entreprise** : validez la livraison, puis évaluez l'étudiant (son score et ses badges évoluent).
6. **Admin** : consultez les transactions, le journal IA, et les litiges s'il y en a.

## Tests

```bash
npm test        # recommandation, machine à états, anonymisation, prix, voix (TTS), scènes talents, défis, matching des talents, maquettes
npm run build   # vérification TypeScript et compilation
```

## Limites du MVP

- **Paiement** : simulé (séquestre fictif). Pour passer en réel, implémentez `PaymentProvider` avec CMI ou Payzone, après validation du statut juridique des étudiants.
- **Messagerie** : simple, sans temps réel, conformément au cahier des charges.
- **Recommandation** : Le classement utilise les vecteurs disponibles dans pgvector et fonctionne aussi sans vecteurs.
- **Interface** : en français, structure prête pour l'arabe (RTL).

## Matching MicroMissions

Le moteur hybride classe le fil, les Reels, les candidatures et les talents présélectionnés. Les résultats des défis, la couverture des compétences et les projets validés contribuent à une note expliquée. Les préférences de l’étudiant restent privées. Un glissement à droite indique son intérêt, un glissement à gauche masque l’offre. Les deux gestes sont réversibles.

La migration 0006 ajoute le journal des interactions après les migrations existantes. Le modèle LambdaMART entraîné sur simulation est disponible en comparaison locale facultative.

- [Rapport XAI et comparaison des méthodes](RAPPORT_XAI_MATCHING.md)
- [Installation et protocole reproductible](ranking/README.md)
