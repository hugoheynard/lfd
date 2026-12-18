# Plan — les rattrapages vivent dans Commandes

> **État (vérifié le 2026-12-18)** : R1 à R4 bâtis et commités — `commandes/rattrapages/` (dialogues, menu « Rattrapage », cadrages) et les redirections des anciennes adresses (`comptabilite/legacy/`) ; le détail par lot n'est pas vérifié.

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

✅ Bâti le 2026-12-06.

**Le serveur.** `GET admin/accounting/adjustments/orders/:orderId/adjustment-state`
(`GetOrderAdjustmentStateQuery`, droit `b2b_accounting_adjustments:read`)
rend `OrderAdjustmentStateView` : la date de réception de la commande, son
pointage vivant, et la proposition qui vit (en attente ou en exécution),
écrite comme dans « Rattrapages à valider ». Trois lectures ensemble
(`OrderReceivedOnReader`, `LivePointagesReader`, `AdjustmentProposalsReader`
filtré sur la commande), une quatrième nomme la proposition. Les noms d'une
proposition se calculent par `proposalPageNamesOf`, partagé avec la liste des
propositions. 404 sur une commande inconnue.

**La règle des gestes** est celle du pointage (`order-adjustment-gestures`) :
le droit d'écrire, une commande ni pointée ni sous une proposition vivante ;
« Corriger le livré », « Des articles en plus » et « Un article remplacé »
demandent en plus une commande remise. L'état n'ouvre un geste que pour le
proposer : **l'aperçu du geste a le dernier mot**, et son refus se lit dans le
dialogue, comme depuis le pointage.

**L'écran.** `OrderAdjustmentMenu` (`commandes/rattrapages/order-adjustment-menu/`) :

- sur la route de la commande, dans la bande de tête, à côté de « Modifier »
  (`[compact]="true"`) ; dans le panneau de la liste et sous la fiche d'un
  compte, sous l'en-tête. L'onglet « Détail » n'en reçoit rien : il ne porte
  rien en pleine largeur au-dessus de ses colonnes ;
- un `fold-dropdown` « Rattrapage » ; les dialogues s'empilent (`stack`), la
  fiche ouverte en panneau reste dessous ; une proposition faite se dit et le
  menu se relit ;
- une proposition vivante remplace le menu : un badge « Rattrapage à valider »
  dans la bande de tête, la carte de la proposition (`ProposalCard`) sous
  l'en-tête. Les deux mènent à `/commandes/rattrapages-a-valider`, où
  vivent Valider et Refuser — la validation ne se duplique pas sur la fiche.

**Ce que la fiche ne fait pas.**

- « Constater l'annulation » d'un **doublon** : la commande gardée se choisit
  parmi les autres bons du client, que la fiche ne liste pas. Le dialogue le
  dit (`keptScope: 'order'`) et renvoie à « À constater » ou à la clôture.
- « Enregistrer le retrait » et « Constater l'arrêt » restent sur leurs lignes
  de « À constater » : ils ne sont pas des propositions, et leur état (servie
  sans retrait, sur une tournée) n'est pas dans cette lecture.

### 2.5 Lot R3 — deux onglets de plus dans la liste des commandes

✅ Bâti le 2026-12-06 : `AdjustmentQueues` (les comptes), `ToConfirmView` (la
table puis les arrêts), `OrderSheetPanel` (la fiche en panneau, son onglet
tenu par `ORDER_VIEW_TAB_STATE`), dans `commandes/rattrapages/`. Non vérifié
dans un navigateur branché à l'API : le serveur de dev lancé à côté n'est pas
autorisé par le CORS, et celui de la pile de Hugo servait une construction
antérieure. Vérifié par les specs (35 fichiers) et le build AOT.

**Décidé par Hugo le 2026-12-06** : « À constater » garde les colonnes de la
table d'aujourd'hui, **sans flèches de mois** (tout ce qui attend, le plus
ancien en tête), et **le numéro de commande ouvre la fiche en panneau**, sans
quitter la liste.

**Où.** La page Commandes a déjà des onglets qui ne sont pas des listes de
commandes : « Brouillons de l'équipe », « Paniers en cours ». Les deux vues
s'y ajoutent : ni filtres de commande, ni cadrage, ni `GET /admin/orders`.
Chacune a son chemin (lot R4).

| Onglet                    | Adresse                            | Ce qu'il rend                                                |
| ------------------------- | ---------------------------------- | ------------------------------------------------------------ |
| À constater · 7           | `/commandes/a-constater`           | la table « À constater », puis « Arrêts ouverts » en dessous |
| Rattrapages à valider · 2 | `/commandes/rattrapages-a-valider` | la liste des propositions à valider, avec Valider et Refuser |

Les deux onglets n'existent qu'avec `b2b_accounting_adjustments:read` ; sans
lui, ils sont absents et leurs comptes ne partent pas.

**La table « À constater ».** Elle déménage dans
`commandes/rattrapages/unconfirmed-deliveries-tab/`, et la page de
Comptabilité la lit de là jusqu'au lot R4 : une seule table, la même dans les
deux pages.

```
 Pour le ▲  Mode       Client                       Commande   Total HT   Actions
 02/12      Retrait    **Le Fournil du Port**       #10482     184,20 €   [Enregistrer le retrait]
                       Boulangerie du Port SARL                           Constater l'annulation
                       Voir la fiche
```

- Les colonnes suivent l'ordre de la liste des commandes : Pour le, Mode,
  Client, Commande, Total HT, puis Actions.
- Le client garde ses trois lignes (enseigne, raison sociale, « Voir la
  fiche ») et le badge du sous-compte. Les actions ne changent pas.
- Plus de flèches de mois : la table montre tout ce qui attend. Le compte de
  l'onglet est donc celui de la table.
- Le numéro ouvre la fiche (`app-order-view`) dans un panneau à droite
  (`OrderSheetPanel`). Fermer le panneau relit la table. Dans le panneau,
  l'onglet ouvert de la fiche (Détail, Documents, Historique) est tenu en
  mémoire, pas dans l'adresse : celle de la liste ne change pas.
- La recherche du bandeau filtre la table et les arrêts, par enseigne ou
  raison sociale, comme dans la page de Comptabilité.

**Les comptes des onglets.** « À constater » compte la liste que rend
`unconfirmed-deliveries`. « Rattrapages à valider » compte les propositions
en attente (`proposals`, `pageSize: 1`, le total), comme la pastille de la
page de Comptabilité. Un geste fait dans l'onglet relit son compte.

**Ce que R3 ne fait pas.** Le bandeau d'une proposition sur la fiche et le
menu « Rattrapage » sont le lot R2. La liste des propositions est celle de la
Comptabilité, importée telle quelle ; elle déménage au lot R4 avec ses
formulations.

### 2.6 Lot R4 — la page de la Comptabilité se réduit au pointage

✅ Bâti le 2026-12-06.

**Des adresses qui disent où l'on est** (décidé par Hugo le 2026-12-06) :

| Écran                                 | Adresse                              |
| ------------------------------------- | ------------------------------------ |
| Commandes › À constater               | `/commandes/a-constater`             |
| Commandes › Rattrapages à valider     | `/commandes/rattrapages-a-valider`   |
| Comptabilité › Pointage               | `/comptabilite/pointage`             |
| Comptabilité › Pointage › Restaurants | `/comptabilite/pointage/restaurants` |

Les deux onglets de Commandes sont des routes à elles, déclarées avant
`commandes/:orderId`, qui portent la vue en donnée (`adjustmentsView`) et
cumulent le droit des commandes et celui des rattrapages. Le pointage porte
son onglet de la même façon (`pointageTab`). Les filtres restent des
paramètres : `?vue=cloture`, `?jour=`, `?client=` au pointage, `?q=` dans
Commandes.

**L'ancienne page** `/comptabilite/rattrapages`, en production, n'est plus
qu'une redirection (`legacyAdjustmentsRedirect`) : chaque `?onglet=` mène à sa
nouvelle place, le client cherché suit, et le jour et la vue suivent le
pointage. La cloche des propositions menait déjà à la fiche de la commande,
qui porte désormais la proposition : rien n'y change.

**Ce qui a déménagé.**

- La page de la Comptabilité garde « Pointage » et « Restaurants ». Son entrée
  du menu s'appelle « Pointage ».
- « Rattrapages à valider » montre aussi « Mes propositions », dessous : l'auteur
  n'a souvent pas le droit de valider, et y lit le sort des siennes.
- Le taux « Passées par le flux » s'ouvre en panneau (`FlowRatePanel`), depuis
  les statistiques de la liste des commandes et depuis la tuile du tableau de
  bord de la Comptabilité.
- Dans le pointage (`closures-tab`, `in-house-tab`, `offered-orders-section`),
  le numéro d'un bon ouvre sa fiche en panneau.

**Écart au plan, assumé.** Les gestes de rattrapage **restent sur les lignes
du pointage** : la clôture sait ce que la fiche ne sait pas — les autres bons
du client pour la commande gardée d'un doublon, une offerte ou un restaurant
maison qui n'acceptent que les gestes du livré. Les retirer aurait fait perdre
des gestes réels en production. La fiche les offre en plus, pas à la place.

**Le rangement** (2026-12-06, sans changement d'écran) : les propositions
(`proposals-to-approve-tab`, `my-proposals-tab`, `proposal-card`), les arrêts
(`open-stops-tab`), le taux (`flow-rate-card`, `flow-rate-curve`,
`flow-rate-detail`) et leurs formulations (`adjustment-proposal-wording`,
`without-money-wording`, `delivered-adjustment-wording`, `flow-rate-wording`,
`flow-rate-chart`) vivent sous `commandes/rattrapages/`. Restent sous
`comptabilite/` ce que le pointage lit aussi : `handover-adjustment-wording`,
`pointage-wording`, `client-search`, et le client HTTP
`accounting-adjustments.service`, qui parle aux routes
`/admin/accounting/adjustments` du serveur.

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
