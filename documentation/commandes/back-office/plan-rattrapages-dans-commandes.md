# Plan — les rattrapages vivent dans Commandes

📐 Plan du 2026-12-06, rien de bâti.

**Décidé par Hugo le 2026-12-06** : « À constater » et les gestes de
rattrapage sont des actions métier de la **commande**. Ils vivent dans
l'espace Commandes. La comptabilité garde le **pointage**.

Ce plan dit où vont les gestes et comment l'écran reste fluide. Il complète
[`plan-pointage-rapide.md`](../../comptabilite/facturation/plan-pointage-rapide.md),
qui rend rapide ce qui reste en Comptabilité. Ce que font les gestes, leurs
règles et leur validation à deux ne changent pas : ils sont décrits dans
[`le-pointage-et-les-rattrapages.md`](../../comptabilite/facturation/le-pointage-et-les-rattrapages.md).

## Partie 1 — l'explication simple

### Aujourd'hui

Tout vit sur une page de Comptabilité, « Pointage et réconciliation », en
sept onglets. Pour enregistrer un retrait oublié ou corriger ce qui a été
livré, il faut quitter les commandes, aller en Comptabilité et retrouver
la commande dans une clôture. La fiche d'une commande montre ses
rattrapages passés (`order-adjustment-card`), mais n'en propose aucun.

### Demain : on agit sans changer de page

```mermaid
flowchart LR
  L["Liste des commandes<br/>cadrage « À constater »"] -->|"un clic sur la ligne"| G1["geste direct<br/>Enregistrer le retrait"]
  L -->|"ouvrir"| F["Fiche commande<br/>menu « Rattrapage »"]
  F --> D["dialogue du geste<br/>en panneau à droite"]
  P["Pointage (Comptabilité)"] -->|"un clic sur un bon"| F
  D -->|"après le geste"| R["seule la commande touchée se relit"]
```

Trois endroits, un seul jeu de gestes :

1. **La liste des commandes** prend deux cadrages de plus, à côté
   d'« Aujourd'hui », « Demain » et « Toutes » :

   ```
   [ Aujourd'hui ] [ Demain ] [ Toutes ] │ [ À constater · 7 ] [ Rattrapages à valider · 2 ]
   ```

   « À constater » liste les commandes servies sans retrait ni livraison
   enregistrés, et les arrêts ouverts. Le geste attendu est un bouton sur
   la ligne : le cas courant se règle en un clic, sans ouvrir la fiche.

2. **La fiche d'une commande** prend un bouton **Rattrapage ▾** dans son
   en-tête. Il ne propose que les gestes possibles pour cette commande. Le
   dialogue s'ouvre en panneau à droite, et la fiche reste visible derrière
   avec ses articles et son bon remis. Une proposition en attente devient
   un bandeau sur la fiche ; celui qui valide y trouve Valider et Refuser.

3. **Le pointage**, en Comptabilité, ouvre la **même fiche** en panneau
   quand on clique un bon. Il n'a plus de dialogues à lui.

### Ce qui ne bouge pas

- les règles des gestes, la validation à deux, la trace et la cloche ;
- les noms des droits (`b2b_accounting_adjustments:*`) : ce sont des
  valeurs écrites en base ;
- les routes du serveur (`/admin/accounting/adjustments/*`) et son
  dossier (`lafoliecoffee/accounting/adjustments/`) : un contrat servi ne
  se casse pas (§ 0 du CLAUDE.md), et le déplacement du serveur est une
  décision à part (§ 2.7) ;
- l'adresse d'aujourd'hui : elle redirige vers le nouvel endroit.

## Partie 2 — la technique

### 2.1 L'état vérifié le 2026-12-06

Écran (`apps/lfd-backoffice-frontend/src/app/`) :

- La page vit à `/comptabilite/rattrapages` (`comptabilite/comptabilite.routes.ts`),
  dans l'espace Comptabilité (`COMPTABILITE_VIEWS`, clé `rattrapages`,
  droit `b2b_accounting_adjustments:read`). Elle a sept onglets, chacun
  derrière un `@if` : `to-confirm` (« À constater », par défaut),
  `closures` (Pointage), `restaurants`, `to-approve`, `mine`,
  `open-stops`, `statistics`. L'onglet se lit dans le paramètre `onglet`.
- Les dialogues des gestes sont dans `comptabilite/rattrapages/` :
  `handover-adjustment-dialog`, `stop-adjustment-dialog`,
  `observed-cancellation-dialog`, `delivered-correction-dialog`,
  `delivered-supplement-dialog`, `substitution-dialog`,
  `reject-proposal-dialog`. `order-adjustment-gestures` les ouvre depuis
  `closures-tab`, `in-house-tab` et `offered-orders-section`.
- La liste des commandes (`/commandes`, `orders-list-page`, droit
  `b2b_orders:read`) a ses cadrages dans `orders-scope.ts`
  (`today | tomorrow | all`). Un cadrage n'y est **qu'une écriture des
  bornes de jour** (`fulfillmentFrom` / `fulfillmentTo`). Elle ouvre déjà
  des panneaux par `FoldPanelHostService`.
- La fiche (`commandes/:orderId` et `comptes-clients/:id/commandes/:orderId`)
  partage son corps, `app-order-view`, avec trois onglets (`detail`,
  `documents`, `history`). `order-adjustment-card` y affiche les
  rattrapages passés, sans aucun geste.

Serveur (`apps/lfd-api/src/lafoliecoffee/accounting/adjustments/`) :
quinze handlers de commande, dont huit sont des gestes de commande
(`record-handover-after-the-fact`, `resolve-stop-after-the-fact`,
`propose-observed-cancellation`, `propose-delivered-correction`,
`propose-delivered-supplement`, `propose-substitution`,
`save-adjustment-draft`, `abandon-adjustment-draft`) et trois appartiennent
à la validation à deux (`approve`, `reject`, `withdraw-proposal`). Les
routes de lecture utiles ici sont `GET …/unconfirmed-deliveries` (46 ms au
p50), `GET …/open-stops` et `GET …/proposals` (37 ms au p50).

### 2.2 Le partage : ce qui va où

| Onglet ou geste d'aujourd'hui        | Demain                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| « À constater », « Arrêts ouverts »  | Commandes : cadrage « À constater » de la liste                                               |
| les six gestes, depuis un bon        | Commandes : menu « Rattrapage » de la fiche                                                   |
| « À valider », « Mes propositions »  | Commandes : cadrage « Rattrapages à valider » ; bandeau fiche (décidé par Hugo le 2026-12-06) |
| « Pointage » (par date, par clôture) | reste en Comptabilité                                                                         |
| « Restaurants » (pointage maison)    | reste en Comptabilité                                                                         |
| « Statistiques » (taux par le flux)  | Commandes : panneau de statistiques de la liste (§ 2.8)                                       |

La page de Comptabilité devient **« Pointage »**, avec deux onglets :
Pointage et Restaurants.

### 2.3 Lot R1 — les gestes déménagent, sans changer

✅ Bâti le 2026-12-06.

- Douze composants passent de `comptabilite/rattrapages/` à
  `commandes/rattrapages/`, sans changer de comportement : les six dialogues
  de geste, `reject-proposal-dialog`, `order-adjustment-gestures`, et leurs
  sous-composants (`without-money-recap`, `supplement-preview`,
  `supplement-line`, `correction-preview`).
- Dix aides qui ne servent qu'aux gestes les suivent, avec leurs specs :
  `delivered-gesture`, `adjustment-pauses`, `handed-over-note`,
  `handed-over-note.service`, `keyed-preview`, `adjustment-reason-draft`,
  `adjustment-draft-session`, `substitution-lines`, `supplement-lines`,
  `delivered-correction-draft`.
- Restent en Comptabilité, parce que le pointage ou les propositions les
  lisent aussi (vérifié le 2026-12-06) : `accounting-adjustments.service`
  (le client HTTP des routes `/admin/accounting/adjustments`),
  `invoice-dossier-format`, et les formulations `adjustment-proposal-wording`,
  `without-money-wording`, `delivered-adjustment-wording`,
  `handover-adjustment-wording`. `commandes/rattrapages/` les importe. Les
  formulations des propositions suivront au lot R3, avec les propositions.
- Les specs ont suivi sans modification, sauf leurs chemins d'import.

### 2.4 Lot R2 — le menu « Rattrapage » de la fiche

- `order-masthead` prend un `fold-dropdown`, « Rattrapage ». Il
  n'apparaît qu'avec `b2b_accounting_adjustments:write`.
- **Quels gestes, sur quelle commande** : c'est le serveur qui le dit, pas
  l'écran. Aujourd'hui, les marques « pointable », « proposé » et
  « brouillon » arrivent avec la ligne d'un bon dans une clôture. La fiche
  n'a pas ce contexte. Il faut donc une lecture nommée
  `GET adjustments/orders/:orderId/gestures`, une `Query` et son handler
  dans `accounting/adjustments`, qui rend les gestes ouverts sur une
  commande et pourquoi les autres sont fermés. Elle compose les mêmes
  règles qu'aujourd'hui (`LiveDrafts`, `PendingProposalsReader`, l'état
  remis ou non), **sans** passer par le tableau des clôtures. ⚠️ À
  vérifier au bâti : que chaque règle d'ouverture d'un geste, aujourd'hui
  appliquée dans `order-adjustment-gestures` côté écran, a bien un
  équivalent côté serveur. Ce qui n'en a pas s'y écrit, avec un test.
- Le dialogue s'ouvre par `FoldPanelHostService`, `side: 'right'` (en
  feuille du bas sur téléphone, comme les statistiques de la liste).
- Après le geste : la fiche relit sa vue (`AdminOrderView`) et ses gestes.
  Rien d'autre n'est attendu.
- Une proposition en attente : un `fold-callout` en tête de la fiche, avec
  Valider et Refuser pour qui a `b2b_accounting_adjustments_approval:write`
  (et le droit de valider les siennes, s'il en est l'auteur). Il réutilise
  `reject-proposal-dialog`.

### 2.5 Lot R3 — les cadrages de la liste

- `OrdersScope` reste une écriture des bornes de jour : « À constater »
  n'en est pas une. On ajoute à côté un **mode de liste** dans l'adresse
  (`?vue=a-constater`, `?vue=a-valider`). Le mode change le corps de la
  page, pas les filtres :
  - `a-constater` rend la table de « À constater » (lecture
    `unconfirmed-deliveries`, puis `open-stops` en dessous), avec le geste
    attendu en bouton sur la ligne ;
  - `a-valider` rend la liste des propositions (lecture `proposals`), et
    chaque ligne ouvre la fiche en panneau, son bandeau en tête.
- Les pastilles comptent sans rien charger d'autre : `unconfirmed-deliveries`
  rend déjà sa liste (le compte s'en déduit), et `proposals` avec
  `pageSize: 1` rend un total, comme la pastille d'« À valider »
  aujourd'hui (`countAwaiting`). Elles ne partent **qu'avec le droit**
  `b2b_accounting_adjustments:read` : sans lui, les deux cadrages sont
  absents, sans erreur.
- La recherche de la liste filtre ces deux vues comme elle filtre
  aujourd'hui les onglets (enseigne ou raison sociale).
- Un geste fait sur une ligne relit **cette** vue seule. La liste des
  commandes, si on y revient, se relit par le cran de `CompanyWrites` :
  `plan-pointage-rapide.md`, lot 4.

### 2.6 Lot R4 — le pointage ouvre la fiche, et la page se réduit

- Dans `closures-tab`, `in-house-tab` et `offered-orders-section`, un clic
  sur un bon ouvre `app-order-view` en panneau à droite
  (`FoldPanelHostService`, `width: 'lg'`). Le menu « Rattrapage » de la
  fiche porte les gestes. `order-adjustment-gestures` sort de ces trois
  écrans. Après un geste, le panneau se ferme sur la relecture du jour ou
  de la clôture, comme aujourd'hui.
- La page de Comptabilité perd « À constater », « Arrêts ouverts »,
  « À valider », « Mes propositions » et « Statistiques ». Son entrée du menu devient
  « Pointage ». Son onglet par défaut devient Pointage.
- **Les adresses d'aujourd'hui continuent de marcher.**
  `/comptabilite/rattrapages?onglet=<a-constater|arrets-ouverts>`
  redirige vers `/commandes?vue=a-constater`, et `onglet=<a-valider|mes-propositions>`
  vers `/commandes?vue=a-valider`. La cloche des rattrapages et celle des
  propositions pointent vers ces nouvelles adresses. ⚠️ À vérifier au
  bâti : les liens que les notifications **déjà écrites en base** portent.
  S'ils visent l'ancienne adresse, la redirection les couvre ; elle ne se
  retire pas tant qu'il en reste.
- L'entrée « Rattrapages » de la recherche globale et de la documentation
  intégrée suit le même chemin.

### 2.7 Ce qui reste à décider après coup : le serveur

Le serveur reste où il est dans ce plan. Le jour où l'usage confirme le
partage, le serveur peut suivre : les gestes iraient dans un contexte des
commandes, et le pointage resterait dans `accounting`. C'est un vrai
découpage de bounded context. Il touche les propriétaires des tables
(`accounting_adjustment`, les propositions, les brouillons), les portes
`prisma-model-ownership` et `context-boundaries`, et les routes servies
(une nouvelle route s'ajoute, l'ancienne se déprécie, en trois
déploiements). Il demande son propre plan, et `vitruve`, puisqu'il touche
à l'argent. On ne le fait pas ici.

### 2.8 Décisions et question restante

1. **La validation à deux suit les gestes** dans Commandes (décidé par Hugo
   le 2026-12-06) : cadrage « Rattrapages à valider » de la liste, bandeau
   sur la fiche.
2. **Les Statistiques vont du côté des Commandes, en tableau de bord**
   (décidé par Hugo le 2026-12-06). Vérifié le 2026-12-06 : l'espace
   Commandes n'a **pas** de tableau de bord. La tuile « Passées par le
   flux » vit sur celui de la Comptabilité (`comptabilite/tableau-de-bord/`,
   `FlowRateTile`), et la liste des commandes a un panneau de statistiques
   du cadrage (`orders-stats-panel`). Le plan place la carte détaillée
   (`flow-rate-card`) dans ce panneau, au lot R4, avec le même droit
   `b2b_accounting_adjustments:read`, et laisse la tuile de la Comptabilité
   en place. ⚠️ Si Hugo voulait un vrai tableau de bord des Commandes,
   c'est un écran neuf, hors de ce plan.
3. **Reste à décider : les droits.** Qui, dans l'équipe des commandes,
   reçoit `b2b_accounting_adjustments:write` à l'écran des rôles ? Aucune
   migration ne l'accorde. On peut seulement reformuler le libellé de la
   ressource à l'écran, en « Rattrapages de commande ».

### 2.9 L'ordre, et ce qui prouve chaque lot

| Lot | Ce qu'il livre                                                    | Preuve                                                                  |
| --- | ----------------------------------------------------------------- | ----------------------------------------------------------------------- |
| R1  | les dialogues sous `commandes/rattrapages/`                       | specs existantes vertes sans modification ; build AOT                   |
| R2  | le menu « Rattrapage » et le bandeau de la fiche                  | e2e de la lecture des gestes ouverts ; specs du menu et du bandeau      |
| R3  | les cadrages « À constater » et « Rattrapages à valider »         | specs de la liste ; aucune lecture sans le droit ; porte axe sur la vue |
| R4  | le pointage ouvre la fiche ; la page se réduit ; les redirections | specs des redirections, une par ancienne adresse ; liens de la cloche   |

R1 d'abord : il ne change rien et rend les trois autres possibles. R2 et R3
sont indépendants l'un de l'autre. R4 vient en dernier, une fois que la
fiche sait tout faire : on ne retire un chemin qu'après avoir ouvert le
suivant.

Le plan du pointage rapide et celui-ci se touchent en un point : le
`PointageStore` (`plan-pointage-rapide.md`, lot 4) ne garde plus que le
jour, le mois et les clôtures. « À constater » n'y entre pas.
