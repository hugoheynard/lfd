# Plan — `@lfd/contracts` en trois paquets, un par audience

> **Statut : D0 et D1 bâtis le 2026-12-06** — la répartition se mesure au
> compilateur (`pnpm tool contracts:audiences`, écrite dans
> `dev-toolbox/contracts-split/audiences.json`) ; les non-contrats sont rentrés
> dans l'API. D2 à D6 restent à bâtir.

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

| Lot       | Ce qu'il fait                                                                                                                                                                                                                                           | Rayon          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| **D0**    | Refaire la répartition au compilateur (`ts.createProgram` sur chaque front et ses paquets, symboles résolus jusqu'au fichier de déclaration). Écrire le résultat dans un fichier de répartition (à créer sous dev-toolbox/, lu par D5 et par la porte). | outil seul     |
| **D1** ✅ | Ranger par sa route chaque contrat qu'aucun front n'importe ; rapatrier dans `apps/lfd-api` ce qui n'est pas un contrat (`weekly-clock`, `catalog-pricing`).                                                                                            | API            |
| **D2**    | Créer `packages/contracts/` comme dossier : déplacer le paquet actuel dans `packages/contracts/shared/` (nom inchangé), ajouter `packages/contracts/*` aux globs de `pnpm-workspace.yaml`, repointer les chemins en dur (§ 5).                          | config, portes |
| **D3**    | Créer `shop/` et `backoffice/` **vides de code** : leur `index.ts` réexporte depuis `@lfd/contracts` les noms qui leur reviennent. Armer la porte `contracts-audiences` en mode compté (dette = imports des fronts encore sur le mauvais paquet).       | paquets neufs  |
| **D4**    | Basculer les imports : le back-office d'abord (201 fichiers, imports mécaniques), puis la boutique. La dette de la porte décroît jusqu'à zéro.                                                                                                          | fronts, API    |
| **D5**    | Déménager les fichiers : la source passe dans `shop/` ou `backoffice/`, le réexport s'inverse, `index.ts` de `shared/` perd les lignes qui partent. La porte passe en mode strict.                                                                      | paquets        |
| **D6**    | Mesurer sur la CI : un commit `backoffice/` seul ne lance plus `front-platform-*`. Passer ce plan en doc d'état.                                                                                                                                        | doc            |

L'ordre D3 → D4 → D5 (réexporter, basculer, déménager) évite le grand soir :
à chaque étape, l'ancien et le nouveau chemin d'import marchent tous les deux.

## 5. Ce qui cite `packages/contracts` en dur

Relevé le 2026-12-06 (`git grep "packages/contracts"` dans `lint/`,
`dev-toolbox/`, `.github/`) — à repointer en D2 :

- `lint/lint-backend.json` — trois `watch`/portées (`packages/contracts/src/**`) ;
- `dev-toolbox/gates/mail-status-honest.mjs` — `CONTRACTS` et cinq fichiers nommés ;
- `dev-toolbox/gates/no-shelf-literals.mjs` — une portée ;
- `dev-toolbox/shop-copy/load-ts.mjs` — l'alias `@lfd/contracts` vers `src/index.ts` ;
- `dev-toolbox/audits/rib-holder-legal-form.mjs` — un `import()` du `dist` compilé ;
- `dev-toolbox/__tests__/mail-status-honest.test.mjs` — un chemin de test ;
- commentaires seulement : `ci.yml`, `affected.mjs`, `last-green-base.mjs`,
  `rgaa-follow-up.mjs`.

Après D5, chaque portée qui visait `packages/contracts/src/**` vise
`packages/contracts/*/src/**`.

`dev-toolbox/ci/root-scope.mjs` n'a rien à changer : `packages/contracts/shared/…`
reste sous `packages/`, donc jugé par turbo.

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

- **Noms des paquets** : `@lfd/shop-contracts` et `@lfd/backoffice-contracts`
  (proposés). `staff` ou `internal` ont été évoqués pour le second ; le
  dossier reste `backoffice/` dans tous les cas.
