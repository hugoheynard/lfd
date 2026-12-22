# La matrice des allergènes

> **État : bâti et en production.** Décrit le code vérifié le 2026-12-18.
> Doc de référence des allergènes :
> [`data-model/05-allergenes-gs1-inco.md`](data-model/05-allergenes-gs1-inco.md).

## Partie 1 — l'explication simple

Un tableau, **généré depuis les fiches**, à réimprimer à chaque modification
de la gamme : chaque ligne est une **déclinaison** d'un produit, chaque colonne
une des **14 mentions de l'annexe II** du règlement INCO, puis une colonne
« Autres ». Il s'exporte en **PDF A4 paysage** (logo, date de génération,
légende, pagination) et en **tableur**, en français, anglais ou italien.

Une case dit l'un de trois états, avec un signe et un mot dans la légende,
jamais la couleur seule :

| État                   | Signe  |
| ---------------------- | ------ |
| Contient               | ●      |
| Peut contenir (traces) | ◐      |
| rien de déclaré        | (vide) |

Pour le gluten et les fruits à coque, la case nomme aussi la céréale ou le
fruit (« ● blé, seigle »), comme l'annexe II l'exige.

La **ligne** dit toujours son état, pour qu'une case vide ne se lise jamais
comme une absence qu'on n'a pas vérifiée :

- **Non renseigné** — la déclinaison n'a pas de déclaration (ni propre, ni
  suivie de la déclinaison par défaut) : aucune case n'est dessinée ;
- **Aucun allergène déclaré** — la déclaration affirme « aucun » ;
- **Déclaration à revoir** — un code déclaré n'est rangé nulle part par le
  référentiel (inconnu, ou dans une catégorie maison archivée) ;
- sinon rien : les cases parlent.

Qui la lit : la page **« Matrice des allergènes »** du back-office, entrée à
part juste sous Catalogue, ouverte par son propre droit (afficher la matrice
au comptoir n'est pas rédiger une fiche). Une matrice imprimée vieillit : la
page affiche la date de la dernière modification d'une fiche, pour savoir s'il
faut réimprimer.

## Partie 2 — technique

### Le périmètre (décisions de Hugo, 2026-10-20)

- Les déclinaisons d'un produit **publié** dans le PIM, sans condition de
  canal ; « tous les produits » (brouillons compris) en option ; les archivés
  jamais. Une déclinaison arrêtée (`isDiscontinued`) sort.
- Une ligne par déclinaison, même quand deux déclarent la même chose.
- Filtres : publiés ou tous, famille (la famille et ses sous-familles),
  inclure ou non les non renseignés.
- Tout est rangé par ordre alphabétique français, insensible à la casse et aux
  accents : familles, puis fiches ; les déclinaisons gardent l'ordre de la
  fiche (Hugo, 2026-10-26).
- Rien n'est déduit des ingrédients, et rien n'est affiché dans la boutique.

### Un seul calcul

La déclaration d'une déclinaison se résout **comme le domaine** (propre, ou
suivie de la déclinaison par défaut — `variant.ts`), puis se range par
`IncoProjector`
(`apps/lfd-api/src/pim/reference/allergens/domain/services/inco-projector.ts`)
sur le référentiel administrable, le même que lit la boutique. Jamais la table
figée de `allergen-mapping.ts`. `IncoProjector.outsideAnnex()` trie ce que
`project()` ne range pas dans l'annexe en « nommable » (colonne « Autres » :
`non_eu`, catégories maison) et « inconnu » (« Déclaration à revoir »). Une
catégorie maison archivée n'a pas de colonne, et son code tombe en inconnu :
un imprimé ne nomme pas une catégorie retirée.

### Le code

`apps/lfd-api/src/pim/catalogue/allergen-matrix/` :

- `domain/` — `allergen-matrix.ts` (la construction pure), `matrix-row.ts`,
  `other-allergen-name.ts`, `family-choices.ts`, `allergen-matrix-csv.ts`,
  `allergen-matrix-paper.ts` ; ports `allergen-matrix.source.ts` et
  `allergen-matrix.renderer.ts`.
- `application/` — `get-allergen-matrix.ts`, `export-allergen-matrix-csv.ts`,
  `export-allergen-matrix-pdf.ts` (style colocalisé du PIM).
- `infrastructure/` — `repository-allergen-matrix.source.ts` ; le rendu PDF
  `allergen-matrix-pdf*.ts` sur la trousse `apps/lfd-api/src/platform/pdf/`.
  Les signes ● et ◐ sont **dessinés** (Helvetica en WinAnsi ne les a pas).
  Chaque famille commence sur une page neuve, titre en gros, paginé
  « Pains (1/2) » quand elle déborde (`allergen-matrix-pdf-titles.ts`).
- Le logo passe par le port de la marque `apps/lfd-api/src/platform/brand/`
  (`disk-brand-logo.source.ts`), que lisent aussi les papiers du commerce.

### Les routes

`allergen-matrix.controller.ts`, sous `@AdminSurface("allergen_matrix")` :
`GET /pim/allergen-matrix` (JSON), `…/allergen-matrix.csv`,
`…/allergen-matrix.pdf`. Le JSON porte `lastModifiedAt` (la dernière
modification d'une fiche, d'une déclinaison ou d'une déclaration retenue) et
`familyChoices` (les familles non archivées, mère avant filles), parce que
l'écran, ouvert au seul droit `allergen_matrix`, ne lit pas l'arbre du
catalogue. Un spécimen sert le PDF au catalogue des papiers
(`admin-allergen-matrix-specimen.controller.ts`).

**Le droit** : la ressource staff `allergen_matrix` (lecture), posée par la
migration `20261020160000_le_droit_de_la_matrice_des_allergenes`, qui n'accorde
rien ; `pim_catalog` seul n'y donne pas accès, et `allergen_matrix` seul
n'ouvre pas les fiches.

### Les mots

`ALLERGEN_MATRIX_WORDING` (`packages/pim-contracts/src/allergen-matrix.ts`),
par langue (décisions de Hugo, 2026-10-20) :

- **réglementaires**, verbatim du règlement (UE) n° 1169/2011 consolidé au
  2018-01-01 : le titre est celui de l'annexe II (« Substances ou produits
  provoquant des allergies ou intolérances ») et la présence est le mot de
  l'art. 21 (« contient ») ;
- les **traces** : « Peut contenir des traces », formule d'usage validée par
  Hugo (le règlement n'en fixe aucune) ;
- les **en-têtes courts** (`columnShortNames`) : « Gluten », « Sésame »,
  « Sulfites » ; le pied du PDF rend le nom réglementaire de chacun ;
- le reste est une traduction de libellés d'interface.

Les libellés italiens du référentiel viennent de l'annexe II italienne
(migration `20261020150000_les_allergenes_en_italien`) ; les codes hors
annexe (sarrasin, maïs, coco) affichent leur code GS1 à côté du libellé
(`official && incoCategory === null`).

### L'écran

`apps/lfd-backoffice-frontend/src/app/pim/allergen-matrix/` (page, store,
client HTTP), route `/matrice-allergenes` sous
`permissionGuard('allergen_matrix:read')`, hors du parent `pim/` gardé par
`pim_catalog:read`.

### Tests

`domain/__tests__/allergen-matrix.spec.ts`,
`application/__tests__/allergen-matrix.handlers.spec.ts` ; e2e
`apps/lfd-api/test/pim-allergen-matrix.e2e-spec.ts` et
`pim-allergen-matrix-right.e2e-spec.ts` ; front
`apps/lfd-backoffice-frontend/src/app/__tests__/allergen-matrix-entry-access.spec.ts`.

## Questions ouvertes

- Les objections sur le calcul des allergènes :
  [`../todos/todo-allergenes-objections-vitruve.md`](../todos/todo-allergenes-objections-vitruve.md).
