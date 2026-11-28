# Plan — le dossier du jour en tableau de bord

> 📝 **Plan à valider par Hugo** (écrit le 2026-11-28). Aucune ligne n'est bâtie.
> Il touche un seul écran du back-office : `Prod manager › Prévisionnel ›
Dossier du jour` (`apps/lfd-backoffice-frontend/src/app/production/previsionnel/dossier-du-jour/`).
> Ni l'argent, ni une migration, ni la sécurité : pas de `vitruve`.

## 1. En deux mots

Aujourd'hui, la page empile tout, à pleine taille, l'une sous l'autre : la
vue par tranche, le compte à rebours, les versions du plan, puis le
récapitulatif ou les bons de commande en entier. On fait défiler longtemps
pour trouver une commande, et ce qu'on veut savoir d'un coup d'œil (« c'est
arrêté ? combien ? c'est parti chez qui ? ») n'est écrit nulle part en haut.

La page devient un **tableau de bord** : des chiffres en haut, la liste des
commandes au milieu, et le reste replié.

```mermaid
flowchart TB
  A["Barre : journée · Imprimer ⋯"] --> B["Bandeau : état du plan · commandes · pièces · 1er départ · dernier envoi"]
  B --> C["Commandes : une ligne chacune, clic = son bon"]
  C --> D["▸ À fabriquer, par poste (replié)"]
  D --> E["▸ Tranches · ▸ Compte à rebours · ▸ Versions du plan (repliés)"]
```

**Ce qui ne change pas** : le bouton « Imprimer » et son menu (bâtis le
2026-11-28, commit `4c8ef44f8`), le papier (le PDF du serveur), et toutes les
lectures — la page ne demande rien de neuf au serveur dans les lots T1 à T3.

## 2. Ce que la page montre, du haut vers le bas

### 2.1 Le bandeau (toujours visible)

Quatre ou cinq chiffres, en `fold-stat` (ou ce que fold a de plus proche,
à vérifier dans `fold-ng` avant T1) :

| Chiffre        | Exemple                                 | D'où il vient (déjà lu par l'écran)                                       |
| -------------- | --------------------------------------- | ------------------------------------------------------------------------- |
| État du plan   | « Arrêté · version 1 » / « Provisoire » | la dernière version de `app-plan-versions-section` (sinon « Provisoire ») |
| Commandes      | 15                                      | `sheets().length` (+ réassorts s'il y en a)                               |
| Pièces         | 1 012                                   | `pieces()`, « dont N de réassort »                                        |
| Premier départ | 06:00                                   | la plus tôt des fenêtres de retrait / livraison des bons                  |
| Dernier envoi  | « envoyé à 18:07 à 3 personnes »        | la version courante et ses envois (`plan-version-dispatches`)             |

⚠️ Le « Premier départ » se lit sur `fulfillment.window` des bons : à
vérifier en T1 que la fenêtre est bien remplie pour le retrait comme pour la
livraison. Si elle manque pour un mode, la case se tait plutôt que d'inventer
une heure.

### 2.2 Les commandes (le cœur de la page)

Une `fold-data-table`, une ligne par commande, triée par heure :

| Heure | Réf.   | Client       | Mode      | Pièces | Repère    |
| ----- | ------ | ------------ | --------- | ------ | --------- |
| 06:00 | ORD-58 | LES 5 FRERES | Livraison | 23     |           |
| 06:15 | ORD-59 | SPAR …       | Livraison | 30     | hors plan |

- Un clic sur une ligne ouvre **son bon** (le composant `app-fiche-production`
  actuel) dans un panneau latéral, sans quitter la liste.
- Une recherche (référence ou client) au-dessus, comme la fenêtre des parties.
- Les réassorts suivent, une ligne chacun, ouvrant `app-bon-reassort`.
- Le repère « hors plan » : l'écran ne le connaît pas aujourd'hui (il est dans
  le contenu de la version, `offPlan`, pas dans le lot `ProductionBatchView`).
  **Décision proposée** : le prendre en T3, en ajoutant `offPlan` au lot servi
  plutôt qu'en lisant une seconde fois la version. C'est le seul lot qui
  touche l'API.

### 2.3 Le compte « À fabriquer » (replié)

Le récapitulatif actuel par poste ou par rayon, tel quel, dans un
`fold-accordion` (ou `fold-disclosure`, à vérifier) fermé par défaut. Le
titre porte le total : « À fabriquer — 1 012 pièces, 6 postes ».

### 2.4 Les sections de consultation (repliées)

Tranches, compte à rebours, versions du plan : mêmes composants, chacun
replié sous son titre. On les ouvre pour consulter ; elles ne prennent plus
la page. Exception : si la version courante n'a **pas été envoyée** à tous
(papier non rangé, envoi en échec), la section des versions s'ouvre d'elle-même
et le bandeau le dit.

### 2.5 Ce qui disparaît

- Le bouton bascule « Récapitulatif / Bons » : la liste remplace les bons, le
  compte replié remplace le récapitulatif.
- L'empilement de tous les bons à pleine taille : un bon s'ouvre à la demande.

## 3. Lots

| Lot | Contenu                                                                                                                | API ? |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ----- |
| T1  | Le bandeau (2.1), sans le dernier envoi si la donnée n'est pas à portée                                                | non   |
| T2  | La liste des commandes et le bon en panneau (2.2, sans « hors plan ») ; retrait de la bascule et de l'empilement (2.5) | non   |
| T3  | Le repère « hors plan » dans le lot servi, puis dans la liste                                                          | oui   |
| T4  | Les sections repliées (2.3, 2.4), l'ouverture d'office des versions                                                    | non   |

Chaque lot garde les tests existants de l'écran verts ; ceux qui cliquaient
la bascule « Bons » sont réécrits sur la liste. Téléphone : la liste passe en
cartes (la règle des autres listes du back-office).

## 4. Questions ouvertes

1. **Le bon en panneau ou en page ?** Proposé : panneau (on garde la liste
   derrière, CLAUDE.md du back-office « Une page, ou un panneau ? » — un seul
   sujet lu de haut en bas).
2. **Le bandeau pour une journée passée** : on garde les mêmes chiffres, sans
   « premier départ » ?
3. **Les sections repliées se souviennent-elles** de leur état d'une visite à
   l'autre (stockage local) ? Proposé : non, toujours fermées.
