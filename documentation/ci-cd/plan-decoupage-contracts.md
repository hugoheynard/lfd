# Plan — `@lfd/contracts` en trois paquets, un par audience

> **Statut : D0 à D5 bâtis le 2026-12-06** — chaque contrat vit dans le paquet
> de son audience : `@lfd/contracts` (`packages/contracts/shared/`, 115
> fichiers), `@lfd/shop-contracts` (`shop/`, 19), `@lfd/backoffice-contracts`
> (`backoffice/`, 206). La répartition se mesure au compilateur
> (`pnpm tool contracts:audiences`), et la porte `contracts-audiences` refuse
> un import hors audience comme un fichier rangé dans le mauvais paquet. Reste
> D6 : constater le gain en CI.

## 1. En bref

`@lfd/contracts` porte la forme de tout ce qui passe sur le fil entre l'API et
les fronts. C'est un seul paquet, donc **une ligne changée y relance tout ce qui
l'importe** : l'API, le back-office, la boutique, `b2b-ui` et `catalog-ui`.

Or les deux fronts ne lisent pas les mêmes contrats :

```mermaid
flowchart LR
  subgraph contracts["packages/contracts/"]
    shared["shared/ — @lfd/contracts<br/>ce que les deux fronts lisent"]
    shop["shop/ — @lfd/shop-contracts<br/>la boutique seule"]
    bo["backoffice/ — @lfd/backoffice-contracts<br/>l'équipe seule"]
  end
  shop --> shared
  bo --> shared
  boutique["lfc-ecommerce-frontend"] --> shop
  boutique --> shared
  backoffice["lfd-backoffice-frontend"] --> bo
  backoffice --> shared
  api["lfd-api"] --> shared
  api --> shop
  api --> bo
```

- Un changement dans `backoffice/` ne relance plus la boutique.
- Un changement dans `shop/` ne relance plus le back-office.
- Un changement dans `shared/` relance tout, comme aujourd'hui.

Le gain mesuré : **139 des 301 commits** du 2026-11-06 au 2026-12-06 qui
touchent `contracts` ne modifient aucun fichier que la boutique lit — ils
n'auraient plus relancé ni la boutique, ni son build, ni ses tests, ni son
audit d'accessibilité. Le gain inverse (`shop/` seul) n'est pas mesuré.

Le découpage tient aussi une règle : **chaque audience, son information**. Les
droits de l'équipe (`staff-access`) n'ont rien à faire dans ce que la boutique
embarque, ni les moyens de connexion du client (`login-method`) dans le
back-office.

## 2. La répartition mesurée

Méthode (`dev-toolbox/contracts-split/audiences.mjs`) : les noms que chaque front importe de `@lfd/contracts` (et de ses
sous-chemins), résolus par le vérificateur de types jusqu'au fichier qui les
déclare, puis la fermeture par les imports relatifs. Un point d'entrée (le
baril, `shop-values`…) est lu par qui l'importe, sans propager sa lecture à ce
qu'il réexporte. Les paquets embarqués comptent pour le front qui les
embarque : `b2b-ui`, `catalog-ui`, `storefront-layout` pour la boutique ;
`b2b-ui`, `catalog-ui` pour le back-office.

| Lu par                                   | Fichiers | Destination   |
| ---------------------------------------- | -------: | ------------- |
| les deux fronts (ou leurs deux routes)   |      115 | `shared/`     |
| la boutique seule (ou une de ses routes) |       18 | `shop/`       |
| le back-office seul (ou une route admin) |      205 | `backoffice/` |

Sur 338 fichiers `.ts` hors tests, `index.ts` (4 164 lignes) compris.

Exemples, pour l'authentification : `account`, `feature-access`,
`feature-access.levels` → `shared/` ; `login-method` → `shop/` ;
`staff-access`, `customer-access`, `counter-account` → `backoffice/`.

**Un contrat qu'aucun front n'importe suit l'audience de sa route** (décidé par
Hugo le 2026-12-06). Huit fichiers décrivent une route servie qu'un front
appelle sans en importer le type, ou pas encore : `billing-cycle`,
`order-alerts-query`, `order-packing`, `packing-bag-labels` (routes `admin/…`),
`my-invoices-archive`, `order-preflight`, `pay-link` (routes du client),
`product-audience` (une route de chaque côté). Les rapatrier dans l'API
graverait l'écart. `dev-toolbox/contracts-split/route-audiences.json` les
nomme, chacun avec sa route ; la porte `api-types` tient désormais que tout
appel des fronts est typé par le contrat, et cette liste se videra à mesure
que les fronts importeront leurs types.

**Ce qui n'était pas un contrat est rentré dans l'API** (D1) : `weekly-clock`
(l'heure murale de Paris, lue par les promotions, les suggestions et les
commandes) vit dans `lafoliecoffee/shared/weekly-clock/` ; `catalog-pricing`
(le couple prix + taux d'une ligne facturable, lu par le port de l'historique
des prix) dans `lafoliecoffee/catalog/domain/`.

## 3. Les règles

1. **Le sens unique.** `shop/` et `backoffice/` importent `shared/` ; jamais
   l'un l'autre, jamais `shared/` vers eux. Une porte neuve
   (`contracts-audiences`) le tient.
2. **Une audience par front.** La boutique et les paquets qu'elle embarque
   n'importent jamais `@lfd/backoffice-contracts` ; le back-office n'importe
   jamais `@lfd/shop-contracts`. Même porte.
3. **Un fichier qui devient commun déménage.** Quand le back-office a besoin
   d'un contrat de `shop/`, le fichier passe dans `shared/` par un commit à
   part. La porte le dit en clair au lieu de laisser un import croisé
   s'installer.
4. **`@lfd/contracts` garde son nom** pour `shared/` : les ~400 imports de la
   boutique vers le baril ne bougent pas pour ce qui reste commun.
5. **Les sous-chemins sans zod restent.** La boutique importe des valeurs par
   `@lfd/contracts/shop-values`, `/content-values`, `/product-path`… pour ne
   pas embarquer zod dans son paquet initial (budget Cloudflare). Chaque
   sous-chemin suit son fichier dans son nouveau paquet ; aucun ne devient un
   import du baril.

## 4. Les lots

Chaque lot est un commit (ou une courte série), vert seul, poussable seul.
Aucun ne casse un contrat servi : ce sont des déplacements de code, pas de
forme.

| Lot       | Ce qu'il fait                                                                                                                                                                                                                                                                                                                                                                                                                              | Rayon          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| **D0**    | Refaire la répartition au compilateur (`ts.createProgram` sur chaque front et ses paquets, symboles résolus jusqu'au fichier de déclaration). Écrire le résultat dans un fichier de répartition (à créer sous dev-toolbox/, lu par D5 et par la porte).                                                                                                                                                                                    | outil seul     |
| **D1** ✅ | Ranger par sa route chaque contrat qu'aucun front n'importe ; rapatrier dans `apps/lfd-api` ce qui n'est pas un contrat (`weekly-clock`, `catalog-pricing`).                                                                                                                                                                                                                                                                               | API            |
| **D2** ✅ | Le paquet vit dans `packages/contracts/shared/` (nom inchangé) ; `packages/contracts/*` est dans `pnpm-workspace.yaml` ; les chemins écrits en dur sont repointés, et ce qui énumérait `packages/` sur un niveau descend dans un dossier de regroupement (§ 5).                                                                                                                                                                            | config, portes |
| **D3** ✅ | `@lfd/shop-contracts` (97 noms, 3 sous-chemins) et `@lfd/backoffice-contracts` (1 739 noms, 4 sous-chemins) RÉEXPORTENT `@lfd/contracts` ; leurs barils se dérivent (`pnpm tool contracts:barrels`), chaque nom rangé selon le fichier qui le DÉCLARE. La porte `contracts-audiences` refuse sans exception qu'un front lise l'autre audience, et compte par fichier les noms encore pris à `@lfd/contracts`.                              | paquets neufs  |
| **D4** ✅ | Les fronts et l'API prennent chaque contrat d'audience à son paquet (118 fichiers de la boutique, 1 295 du back-office, 1 651 de l'API), réécrits à l'outil et jugés par le compilateur ; la dette de `contracts-audiences` est tombée à zéro. Les fichiers qu'une autre session avait en cours sont restés de côté — aucun n'était en dette.                                                                                              | fronts, API    |
| **D5** ✅ | 289 fichiers (specs comprises) ont déménagé au même chemin relatif dans `shop/` ou `backoffice/` ; chaque nom du baril suit le fichier qui le déclare ; les sous-chemins (`shop-values`, `journal-facts`…) suivent leur entrée ; quatre noms internes de `shared` lus par l'équipe sont exportés. Les deux paquets ont leur Jest (822 tests, comme avant), et `audiences.mjs` refuse un fichier rangé dans le paquet d'une autre audience. | paquets        |
| **D6**    | Mesurer sur la CI : un commit `backoffice/` seul ne lance plus `front-platform-*`. Passer ce plan en doc d'état.                                                                                                                                                                                                                                                                                                                           | doc            |

L'ordre D3 → D4 → D5 (réexporter, basculer, déménager) évite le grand soir :
à chaque étape, l'ancien et le nouveau chemin d'import marchent tous les deux.

## 5. Ce qui lit `packages/` sans passer par le compilateur

Un paquet qui descend d'un niveau ne casse aucune compilation : ce qui le
manque se tait. D2 a repointé, le 2026-12-06 :

- **l'image de l'API** — `apps/lfd-api/Dockerfile` construit `./packages/**`
  (un `./packages/*` laissait `contracts` hors de l'image : l'API ne démarrait
  pas en production) ;
- **le cache CI des paquets** — `.github/actions/paquets-construits/action.yml`
  garde et hache aussi `packages/contracts/*/` (sans quoi un contrat changé
  resservait un vieux `dist`) ;
- **les énumérations d'un niveau** — `catalog-shared-deps`, `import-cycles`,
  `log-no-email`, `fold-local` et la pile de dev (`api-dev.mjs`) passent par
  `dev-toolbox/gates/lib/workspace-packages.mjs`, qui descend dans un dossier
  sans `package.json` ;
- **les `watch`** de `lint/lint-backend.json` qui disaient `packages/*/src/**` ;
- **les chemins écrits** — `packages/contracts/src/…` est devenu
  `packages/contracts/shared/src/…` partout hors des `migration.sql` (281
  occurrences, portes, outils et documentation) ; les `jest.config.cjs` de
  `b2b-ui` et `catalog-ui` ;
- **le lockfile** — seuls ses sept chemins changent ; un `pnpm install` libre
  y avait aussi résolu à nouveau des pairs, retirés.

Sur un poste déjà installé, les liens de `node_modules` du paquet déplacé
gardent leur ancienne profondeur (`@types/node` introuvable) : supprimer
`packages/contracts/shared/node_modules` et relancer `pnpm install`.

Après D5, chaque portée qui vise `packages/contracts/shared/src/**` visera
`packages/contracts/*/src/**`. `dev-toolbox/ci/root-scope.mjs` n'a rien à
changer : tout reste sous `packages/`, donc jugé par turbo.

## 6. Risques

- **`index.ts` fait 4 167 lignes** et réexporte tout. Le scinder à la main
  laisserait passer un nom oublié ; D5 le dérive du fichier de répartition de D0.
- **Un contrat partagé par erreur.** Si D0 range dans `shop/` un fichier que
  le back-office lit par un chemin indirect, D4 casse sa compilation — c'est
  voulu : le compilateur est le juge, pas la mesure.
- **Le build AOT du back-office** ne lit pas ses gabarits avec `tsc` : D4 se
  valide par `ng build`, pas seulement par `tsc --noEmit`.
- **Les tests de `contracts`** (`src/__tests__/`) suivent leur fichier ; un
  spec qui teste deux audiences se coupe en deux.

## 7. Décisions ouvertes

- **Noms des paquets** : `@lfd/shop-contracts` et `@lfd/backoffice-contracts`,
  bâtis au lot D3 et basculés au lot D4.
