# Plan — le tableau des retraits particuliers

> **Plan validé** (2026-12-19). P1, P2 et P3 bâtis ; F1 bâti le 2026-12-19, sauf l'onglet de l'aperçu. Décisions de Hugo du
> 2026-12-19 : pas de BL imprimé pour ces commandes ; une ligne par commande, les articles en liste dans la case ;
> classé par point de retrait puis par heure ; le nom s'écrit à la main sur le
> sac ; le téléphone en entier.

## En bref

Le dossier de production sort une fiche et deux BL par commande. C'est juste
pour un client pro. Pour un particulier qui vient chercher deux bûches au
comptoir, ça fait environ trois feuilles par commande : 70 commandes donnent à
peu près 200 feuilles.

On ajoute un second format pour ces commandes : **un tableau**, une ligne par
commande. Les commandes de particuliers en retrait sortent du paquet des
fiches et entrent dans ce tableau.

| Point de retrait | Heure | Client    | Téléphone      | Commande                                   | Règlement                 | Retiré |
| ---------------- | ----- | --------- | -------------- | ------------------------------------------ | ------------------------- | ------ |
| Boutique Centre  | 09:30 | Durand P. | 06 12 34 56 78 | • 1 bûche vanille                          | À régler                  | ☐      |
| Boutique Centre  | 16:00 | Martin C. | 06 98 76 45 67 | • 2 bûche chocolat<br>• 1 pain de campagne | Prépayé Weezevent n° 8841 | ☐      |

- **Le classement :** par point de retrait, puis de l'heure la plus tôt à la
  plus tardive. Une commande sans heure passe en dernier dans son point de
  retrait.
- **La mise en page :** chaque point de retrait commence une nouvelle page.
  Une ligne n'est jamais coupée entre deux pages, et l'en-tête des colonnes
  se répète sur chaque page.
- **Le récapitulatif :** sous chaque point de retrait, un récapitulatif dit ce
  qu'il faut préparer : « Bûche chocolat ×14 · Pain de campagne ×9 ».
- **Le règlement :** la colonne Règlement dit au comptoir s'il encaisse.
  - « À régler » : paiement à la boutique au retrait.
  - « Prépayé boutique ».
  - « Prépayé <application> n° <référence> », ou « référence non notée ».
  - « Payé en ligne » : carte.
  - « Au compte ».
  - Aucun montant n'est imprimé, comme sur le reste du dossier.
- **Le format est un réglage de la maison,** dans Réglages › Production ›
  Dossier du jour. « Retraits particuliers : un bon par commande / un
  tableau ». La fenêtre d'impression permet de forcer l'autre format pour un
  tirage. Ce tirage est alors un extrait, jamais archivé, comme pour les
  exemplaires.

Avec 70 commandes de particuliers en retrait, on passe d'environ 200 feuilles
à 3 ou 4 pages par point de retrait.

```mermaid
flowchart LR
  A[Arrêt du plan] --> F[Commandes figées]
  F --> Q{Particulier en retrait et réglage tableau ?}
  Q -- oui --> T[Tableau par point de retrait, classé par heure]
  Q -- non --> B[Fiche et BL par commande]
```

## Ce qui est tranché

1. **Les BL de ces commandes — tranché par Hugo le 2026-12-19 : ils ne
   s'impriment pas.** Le format tableau existe pour sauver du papier, et les
   BL en font l'essentiel.
   - C'est une exception à « le dossier arrêté porte toujours tous les BL »
     (décidé par Hugo le 2026-11-25), limitée aux commandes que le tableau
     range.
   - Le BL continue de naître chez le commerce et reste consultable dans la
     commande. Seule l'impression saute. Le dossier n'attend donc pas ces BL
     pour se tirer.
   - La fenêtre d'impression peut toujours recocher la partie BL pour un
     tirage : c'est alors un extrait, jamais archivé.
2. **Le QR de colisage — tranché par Hugo le 2026-12-19 : pas de QR.** Aujourd'hui, la fiche porte le QR que le poste de
   colisage scanne. Deux possibilités pour le tableau :
   - un petit QR en bout de ligne : chaque ligne devient plus haute, et on
     tient environ 12 lignes par page au lieu de 20 ;
   - rien : le colisage retrouve la commande par son nom ou sa référence à
     l'écran.

   La colonne Client porte la référence courte sous le nom, pour pouvoir la
   taper.

3. **Les livraisons aux particuliers** gardent leur fiche : le livreur a besoin
   de l'adresse et du contact sur une feuille à lui. Le tableau ne concerne que
   le retrait.

## Partie technique

### Ce qui existe

Vérifié le 2026-12-19 dans le code.

- L'arrêt fige chaque commande dans `production_order`. Côté fournil, le port
  est `ProducibleOrder` + `OrderSheetDetails`
  (`apps/lfd-api/src/production/channels/commerce/day-orders.reader.ts`), et
  c'est le commerce qui l'implémente
  (`lafoliecoffee/orders/infrastructure/prisma-day-orders.source.ts`).
- `ProducibleOrder` porte déjà :
  - `clientele` (`"pro" | "public"`), `fulfillmentMethod` et `dueAt` ;
  - `siteId` (opaque) et `destination`, le nom du point de retrait déjà
    résolu.
- **Le téléphone d'un particulier n'est pas figé.** `contactOf`
  (`atelier-sheet-parts.ts`) rend le contact convenu sur la commande, sinon le
  titulaire d'une **société**. Une commande de particulier n'a pas de
  société : sans contact convenu, `contact` vaut `null`.
- **Le règlement n'est pas figé.** `orders.settlement_venue`,
  `third_party_app_name` et la référence vivent au commerce, mais rien ne
  passe au fournil.
- Les parties du dossier sont dans `DOSSIER_PARTS` (`day-dossier-selection.ts`) :
  cover, recap, calendar, orders, deliveryNotes, resupplies, functionSheets,
  crates. Les exemplaires et les parties retirées se règlent sur
  `production_display_settings`. L'ordre des fiches se règle par
  `dossier_sheet_order` (`compareDossierSheets`).
- La mise en page vit dans `day-dossier-pdf.ts` (`DOSSIER_LAYOUT_VERSION = "v18"`),
  sur `paper-pdf-kit.ts`.

### Lot P1 — figer ce que le tableau imprime (API, additif) — bâti le 2026-12-19

- Ajout à `OrderSheetDetails` de deux champs, résolus par le commerce.
  - `customerPhone: string`. C'est le téléphone du contact convenu, sinon
    celui de l'acheteur sur une commande sans société, sinon celui du
    titulaire de la société, sinon `""`.
  - `settlement: SheetSettlement | null`. C'est un libellé déjà composé,
    `{ kind, label }` :
    - `kind` vaut `to_collect`, `prepaid`, `online` ou `account` ;
    - `label` est le texte de la colonne Règlement ;
    - le fournil met en page, il ne choisit rien.
- Une migration **additive** ajoute deux colonnes nullables à
  `production.production_order` (`sheet_customer_phone`, `sheet_settlement`
  en jsonb).
  - Elles sont rangées par `production-order-sheet.columns.ts`.
  - Une commande figée avant cette migration rend `""` et `null`, et le
    tableau omet ces cases au lieu de les deviner.
  - Une commande offerte, interne ou à total nul n'a pas de règlement
    (`null`) : la case reste vide.
  - Le rollback supprime les colonnes ; le code qui les lit tolère `null`.
- Un retirage fige les nouvelles commandes de la même façon.
- Tests :
  - unitaires : la résolution côté commerce, chaque mode de règlement, le
    particulier sans contact convenu ;
  - e2e : l'arrêt fige ces deux champs, et une commande d'avant la migration
    reste lisible.

### Lot P2 — le réglage et la partie (API) — bâti le 2026-12-19

- Une nouvelle partie `pickupTable` dans `DOSSIER_PARTS`, entre `orders` et
  `deliveryNotes`, avec son nombre d'exemplaires (1 par défaut).
- Le réglage `dossier_public_pickup_layout` (`sheets` | `table`, défaut
  `sheets`) sur `production_display_settings`, servi par
  `PUT admin/production/settings/display`.
  - Avec la valeur `table`, les commandes `clientele = public` et
    `fulfillmentMethod = pickup` sortent des parties `orders` et
    `deliveryNotes` (la question 1), et entrent dans
    `pickupTable`.
  - Un dossier déjà archivé garde son format, comme pour les autres réglages.
- La fenêtre d'impression peut forcer le format : `?layout=sheets|table`.
  Un tirage qui diverge du réglage est un extrait, jamais archivé.
- La sélection « depuis #N » et les commandes choisies une à une s'appliquent
  aussi au tableau : il ne liste que les commandes retenues, et l'empreinte de
  chaque commande reste la même.
- L'attente des BL (le tirage, et `DossierAwaitsDeliveryNotesError` à
  l'envoi) ne compte plus les commandes rangées dans le tableau.
- `DOSSIER_LAYOUT_VERSION` passe en `v19`.

### Lot P3 — la mise en page (API) — bâti le 2026-12-19

- Un nouveau fichier « day-dossier-pickup-table », à créer (le classement et le
  récapitulatif, en fonctions pures).
- Un nouveau fichier « day-dossier-pickup-table-pdf », à créer (le dessin, sur
  `paper-pdf-kit.ts`).
- **Le classement :**
  - d'abord le point de retrait, par `destination` puis par `siteId` ;
  - puis `dueAt` croissant, sans heure en dernier ;
  - puis le nom du client, puis la référence, pour un ordre stable.
- **La page :**
  - en-tête du dossier, avec pour titre « <point de retrait> — retraits
    particuliers » ;
  - en-tête des colonnes répété à chaque page ;
  - une ligne jamais coupée ; si une ligne est plus haute qu'une page, elle
    est coupée et marquée « (suite) ».
  - les options d'un article sous lui (« dont tranché ») ;
  - la note du client en italique sous les articles ;
  - le récapitulatif des produits en bas du point de retrait.
- Tests :
  - unitaires : le classement, le récapitulatif, et des articles au poids
    écrits avec leur unité ;
  - golden PDF : une page et un débordement ;
  - e2e : le dossier arrêté avec le réglage `table`, un extrait forcé, et
    « depuis #N ».

### Lot F1 — l'écran (back-office) — bâti le 2026-12-19, sauf l'aperçu

- Réglages › Production › Dossier du jour : le choix « Retraits
  particuliers », et la partie « Tableau des retraits » dans la carte
  « Parties et exemplaires ».
- Fenêtre d'impression : la case de la partie, et le choix du format pour ce
  tirage.
- L'aperçu à l'écran (onglet Bons) : un nouvel onglet « Retraits
  particuliers » montre le même tableau. **Pas fait** : un onglet neuf et sa
  lecture, hors de ce qui était trivial.

### Ce que le plan ne fait pas

- Aucun changement au colisage, au retrait ni à la livraison.
- Aucun montant sur le papier.
- Pas de format tableau pour les pros ni pour les livraisons.

### Documentation

Une fois bâti, ce plan devient une section de
[`dossier-prod-du-jour.md`](dossier-prod-du-jour.md) (« Le tableau des
retraits particuliers »), puis il est supprimé.
