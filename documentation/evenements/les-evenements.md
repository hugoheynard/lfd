# Les événements et leurs fiches de fonction

> ✅ **Doc d'état. En production depuis le 2026-11-25** ; les événements de
> plusieurs jours, le client (§ 7), les commandes (§ 8), le devis et la procédure
> (§ 9), le client sans compte, les entités du groupe et les lignes (§ 10), les bons
> (§ 11) aussi, constaté le 2026-12-29. Mise en service : accorder la ressource
> `events` à l'écran `/admin/staff-roles`, et créer les entités du groupe.

# Partie 1 — En simple

La production a un circuit parallèle : pour un **événement** (un ou plusieurs
jours d'event), une **fiche de fonction** décrit le déroulé de la journée et ce qu'il
faut produire. Le back-office a :

1. une entrée **Événements** dans le menu principal : la table des événements
   et un bouton « Créer un événement » qui ouvre un popover (nom, premier et dernier jour) ;
2. une page **détail** d'un événement où l'on dépose, remplace et retire ses
   fiches de fonction (en PDF) ;
3. ces fiches **imprimées avec le dossier de production du jour** de
   l'événement, à la fin, derrière un intercalaire.

```mermaid
flowchart LR
  E["Événement : nom, jours, client, règlement"] --> C["Commandes<br/>autant qu'il en faut"]
  C --> Q["Un devis libre<br/>puis une seule facture"]
  E --> F["Fiches de fonction en PDF<br/>chacune pour un jour"]
  F --> D["Dossier de production de ce jour"]
```

Les événements sont transverses : ils vivent **dans leur propre bloc et leur
propre schéma**, et chaque événement **dit quelles applications il concerne**
— aujourd'hui `lafoliecoffee` seule.

Une fiche se dépose en **PDF** (Excel → « Exporter en PDF ») : décidé par
Hugo le 2026-11-24. Un événement dure **un ou plusieurs jours** (Hugo,
2026-12-26), et chaque fiche vaut pour **un** de ces jours. Si quelqu'un dépose
une version plus récente d'une fiche, c'est elle qui part dans le dossier suivant
(Hugo, 2026-11-24).

Un événement a **un seul client et un seul règlement**, et autant de commandes
qu'il faut : un petit-déjeuner livré à l'hôtel le mardi, un brunch retiré en
boutique le mercredi, deux remises le même jour au même endroit. Si deux clients
paient, on crée deux événements.

La page se suit **comme une procédure**, en cinq étapes (Hugo, 2026-12-26) :
l'événement (interne ou pour un client), le client et ses conditions, les
commandes, les fiches de fonction, le devis et la facturation.

# Partie 2 — Technique

## 1. Le bloc `events/` et le schéma `events`

Un bloc de premier niveau, sans clé étrangère qui sort
(`apps/lfd-api/src/events/`) :

```
src/events/
├── event/            l'agrégat Event (fiches comprises), ses routes /admin/events
├── function-sheet/   dépôt, remplacement, retrait, téléchargement d'une fiche
├── supplier/         la liste des fournisseurs, ses routes /admin/event-suppliers
├── channels/
│   └── production/   l'implémentation du port que le fournil déclare
└── events.module.ts  EventsBlockModule
```

Le module s'appelle `EventsBlockModule` : `EventsModule` existe déjà dans
`platform/events`. Le style de fichiers est celui du commerce (une commande
et son handler dans deux fichiers, `application/commands/`,
`application/queries/`).

Tables (`apps/lfd-api/prisma/schema/events.prisma`) :

| Table                      | Colonnes                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `events.event`             | `id`, `name`, `event_date` (`date`, le premier jour), `end_date` (`date`, le dernier ; nul pour un seul jour), `kind` (`internal`, `customer`, ou nul), `quote_id` (le devis rattaché, unique), `applications` (`text[]`, `CHECK` sur les valeurs connues, non vide), `archived_at`, `created_by`, `created_at`, `updated_at` |
| `events.function_sheet`    | `id`, `event_id` (FK interne au schéma), `file_name`, `storage_key`, `content_type`, `size_bytes`, `position`, `service_day` (nul : le premier jour), `replaces_sheet_id`, `uploaded_by`, `uploaded_at`, `archived_at`                                                                                                        |
| `events.event_order_terms` | le client et le règlement, une ligne au plus par événement (§ 7)                                                                                                                                                                                                                                                              |
| `events.event_contact`     | le client sans compte, une ligne au plus par événement (§ 10)                                                                                                                                                                                                                                                                 |
| `events.supplier`          | les fournisseurs (§ 10)                                                                                                                                                                                                                                                                                                       |
| `events.event_line`        | les lignes d'une commande (§ 10)                                                                                                                                                                                                                                                                                              |
| `events.purchase_order`    | les versions des bons, et `purchase_order_counter` leur dernier rang (§ 11)                                                                                                                                                                                                                                                   |
| `events.event_order`       | les commandes (§ 8)                                                                                                                                                                                                                                                                                                           |

- **`end_date` et `service_day` nuls** veulent dire « un seul jour » et « le
  premier jour ». Les lignes d'avant n'ont donc rien à réécrire, et le code
  d'avant peut encore déplacer un événement d'un jour : ses fiches le suivent.
- **`applications`** : un `text[]` plutôt qu'une table, il n'y a rien à dire
  d'une application ici que son nom. L'écran ne les choisit pas : la création
  pose toutes celles connues, soit `lafoliecoffee`.
- **Pas de DELETE** : un événement et une fiche s'archivent. Seule exception, le
  client sans compte, une donnée personnelle qui s'efface (§ 10). La fiche
  remplacée reste en base et au stockage.
- Le rang n'est unique que parmi les fiches en vigueur : index unique partiel
  `function_sheet_active_position_key` sur `(event_id, position) WHERE
archived_at IS NULL`, posé en SQL.
- Pas de journal (`@sans-journal`) : l'auteur est gardé sur la ligne
  (`created_by`, `uploaded_by`).

## 2. L'agrégat `Event`

`apps/lfd-api/src/events/event/domain/entities/event.ts` porte l'événement,
ses fiches et ses commandes (`function-sheet-book.ts` et `event-order-book.ts` à
côté ne sont pas des agrégats de plus) :

| Geste                                     | Ce que l'agrégat refuse                                                                                     |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `Event.declare(…)`                        | un nom vide, une date invalide, un dernier jour avant le premier, une liste d'applications vide ou inconnue |
| `rename`                                  | un événement archivé (`EventArchivedError`, 409)                                                            |
| `reschedule`                              | un événement archivé ; des dates qui laisseraient dehors une commande ou une fiche                          |
| `archive`                                 | rien : rejouable                                                                                            |
| `depositSheet`                            | un événement archivé, un jour hors de l'événement (le PDF est vérifié avant, par son value object)          |
| `replaceSheet(id, dépôt)`                 | un événement archivé, une fiche inconnue ou déjà retirée                                                    |
| `setSheetDay`                             | un événement archivé, une fiche inconnue ou retirée, un jour hors de l'événement                            |
| `archiveSheet`                            | un événement archivé, une fiche inconnue ; une fiche déjà retirée ne bouge pas                              |
| `setOrderTerms`                           | un événement archivé (§ 7)                                                                                  |
| `addOrder`, `reviseOrder`, `archiveOrder` | § 8                                                                                                         |

**Changer les jours** (`reschedule`) suit une règle :

- **la durée ne change pas** : l'événement se déplace, ses commandes et ses
  fiches se décalent d'autant. Envoyer le premier jour seul fait cela ;
- **la durée change** : chacune garde son jour. Si l'une resterait dehors, le
  geste se refuse en la nommant (`EventPeriodLeavesOutError`, 409).

`replaceSheet` archive l'ancienne fiche et donne **son rang et son jour** à la nouvelle,
qui porte `replaces_sheet_id`. Un dépôt qui n'est pas un PDF, ou trop lourd, est refusé
par le value object de la fiche, avec le geste de sortie : « Exportez la fiche en PDF depuis Excel »
(`FunctionSheetNotPdfError`, `domain/errors/event-errors.ts`).

## 3. La frontière

- `events` n'importe que `staff` (autorisation) et `platform`. Seule la
  racine l'importe.
- **`production` DÉCLARE** `production/channels/events/` :
  `EventFunctionSheetsReader` (les fiches à joindre au dossier de ce jour :
  nom de l'événement, fiches dans l'ordre, octets lus au stockage) et
  `InForceFunctionSheetsReader` (la même chose sans les octets, pour la
  fenêtre d'impression). `events` les implémente
  (`events/channels/production/`), `appBootstrap/wiring/production/events-feed.module.ts` les
  relie. Le filtre « concerne `lafoliecoffee` » est dans l'implémentation.
  `production → events` reste interdit : le fournil ne sait pas qui lui
  fournit des fiches.
- Les portes connaissent le bloc : `context-boundaries`,
  `prisma-schema-layout`, `prisma-model-ownership`.

## 4. Les droits et les routes

Ressource `StaffResource.events`, **sans droit accordé par migration** : elle
s'accorde à l'écran. Lire = voir la table et le détail ; écrire = créer,
renommer, déplacer, archiver, déposer, remplacer, retirer.

| Route                                                         | Ce qu'elle fait                                                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /admin/events`                                           | la table : à venir du plus proche au plus lointain, puis passés du plus récent ; archivés exclus |
| `POST /admin/events`                                          | `{ name, date, endDate? }` → id (`@IntentKey`)                                                   |
| `GET /admin/events/:id`                                       | le détail et ses fiches                                                                          |
| `PATCH /admin/events/:id`                                     | nom, premier jour, dernier jour                                                                  |
| `DELETE /admin/events/:id`                                    | archive l'événement (pas d'effacement), rejouable                                                |
| `POST /admin/events/:id/function-sheets`                      | dépôt d'un PDF (multipart, champ `day` facultatif, `@IntentKey`), rangé au stockage              |
| `POST /admin/events/:id/function-sheets/:sheetId/replacement` | dépôt d'une version plus récente (multipart, `@IntentKey`)                                       |
| `GET /admin/events/:id/function-sheets/:sheetId`              | sert le fichier                                                                                  |
| `PATCH /admin/events/:id/function-sheets/:sheetId`            | change le jour de la fiche                                                                       |
| `DELETE /admin/events/:id/function-sheets/:sheetId`           | archive la fiche                                                                                 |

Contrôleurs : `events/event/http/admin-events.controller.ts`,
`events/function-sheet/http/admin-event-function-sheets.controller.ts`.
Contrat : `packages/contracts/backoffice/src/admin-events.ts`.

## 5. L'impression dans le dossier du jour

- Une fiche s'imprime avec le dossier de **son** jour, et celui-là seulement.
- La fenêtre d'impression du dossier a une partie **Fiches de fonction**,
  cochée par défaut quand le jour a un événement.
- Le dossier est un PDF tiré par le serveur ; les fiches y sont **ajoutées à
  la fin**, précédées d'un intercalaire « Événement : <nom> — fiches de
  fonction ». La fusion passe par `platform/pdf/embedded-pdf.ts` (`pdf-lib`,
  consommateur unique). Lecture côté fournil :
  `production/plan/application/services/dossier-function-sheets-reading.service.ts`.
- Les fiches ne sont **pas figées à l'arrêt** : chaque tirage — provisoire,
  dossier, retirage, extrait — lit les fiches en vigueur à cet instant. Un
  dossier déjà archivé garde la version qu'il a imprimée ; une version plus
  récente sort au tirage suivant, et la fenêtre d'impression signale « fiche
  de fonction remplacée depuis l'impression #N ».
- Un `events` muet (panne) laisse partir le dossier **sans les fiches et non
  archivé**, comme un commerce muet pour les BL ; le pied le dit.

## 6. Le back-office

`apps/lfd-backoffice-frontend/src/app/evenements/` — entrée de menu
**Événements** (`/evenements`), sous Commercial dans le menu principal :

- `events-page/` : table fold (nom, jours, applications, nombre de commandes et
  de fiches) ; « Créer un événement » ouvre un popover (nom, jours) puis mène au détail ;
- `event-page/` : les onglets, le nom et les jours modifiables, l'archivage ;
- `event-client-card/`, `event-orders-card/`, `event-order-panel/` : le client et
  les commandes (§ 7 et § 8) ;
- `function-sheets-card/` : liste des fiches (télécharger, remplacer,
  retirer), zone de dépôt.

## 7. Le client et le règlement

> ✅ **En production** (constaté le 2026-12-28). Demandé par Hugo le
> 2026-12-26 : partir de l'événement pour intégrer ses commandes au plan.

L'événement dit **pour qui** il est et **comment** il se règle, une fois pour
toutes ses commandes.

```mermaid
flowchart LR
  L["Client de la liste"] --> T["Client et règlement"]
  N["Nouveau client<br/>(compte en attente)"] --> T
  T --> R["Virement · lien · au compte · interne<br/>acompte facultatif"]
  T --> C["Commandes : jour, heure, retrait ou livraison"]
```

- **L'agrégat** : `Event` porte un `EventOrderTerms` facultatif, posé d'un bloc
  par `setOrderTerms` ; un événement archivé le refuse.
- **La table** `events.event_order_terms`, une ligne au plus par événement
  (clé `event_id`, FK interne), sans clé étrangère vers le commerce : le client
  et l'acheteur sont des identifiants opaques, leurs noms sont figés à
  l'enregistrement.
- **Le canal** `events/channels/commerce/`, DÉCLARÉ par `events` et implémenté
  par le commerce : `EventCustomers` (le client servi, ses acheteurs, ce que
  son payeur permet) et `EventPickupPoints` (le nom d'un point, pour § 8).
  `events → lafoliecoffee` reste interdit ; `lafoliecoffee → events` ne passe
  que par ce canal.
- **La règle de règlement** est celle de la passation, lue et non réécrite :
  un payeur maison est `in_house` et rien d'autre ; `account` demande un
  crédit ; un payeur public ne règle pas par lien. La passation la rejugera.
- **Le virement et l'acompte** (Hugo, 2026-12-26) : `transfer` est ouvert à
  tout client, sans crédit accordé. Avec `transfer` ou `link`, un acompte
  facultatif se convient : une somme fixe (centimes TTC) ou un pourcentage
  entier du total TTC de l'événement. Il est **noté, pas encaissé** : aucune
  facture d'acompte n'est émise.
- **Un nouveau client** s'ouvre par un formulaire propre à l'événement, en
  compte **en attente**, sans crédit et sans e-mail (`b2b_companies:write`).
  Le canal sert donc les comptes actifs, ouverts au comptoir et en attente.
- **La route** `PUT /admin/events/:id/order-terms`, sous `events:write`,
  remplace l'ensemble.
- **La liste des clients** reprend celle du comptoir, sous son droit
  (`b2b_counter:read`) : `events` n'ouvre pas l'annuaire des clients.

## 8. Les commandes

> ✅ **En production** (constaté le 2026-12-28). Rien ne part encore au
> fournil : chaque commande prépare une vraie commande liée.

Une commande de l'événement dit **ce qu'on remet, un jour, à un endroit**. Il y
en a autant qu'il faut, le même jour et au même endroit compris. Chacune a un
nom, un de ses jours, une heure souhaitée facultative, un retrait à un point ou
une livraison à une adresse.

- **La table** `events.event_order`, plusieurs lignes par événement. Le point est
  un identifiant opaque dont le nom est figé. Les `CHECK` tiennent l'un ou
  l'autre acheminement, le format de l'heure et la présence du nom.
- **Ce que l'agrégat refuse** : une commande sans client enregistré (les points
  et les adresses proposés sont les siens), un jour hors de l'événement, un
  événement archivé. Une commande retirée s'archive et ne se modifie plus.
- **Changer de client** garde les commandes et leurs adresses ; l'écran dit de
  les vérifier.
- **L'écriture** : le dépôt charge l'événement sous le verrou de sa ligne et
  n'écrit que les commandes touchées. Deux ajouts simultanés passent tous deux.
- **Les routes**, sous `events:write` : `POST /admin/events/:id/orders`
  (`@IntentKey`), `PUT` et `DELETE /admin/events/:id/orders/:orderId`. La liste
  est servie avec le détail de l'événement, par jour puis par heure.
- **L'écran** : une table à l'étape 3, avec Modifier,
  Dupliquer et Retirer. Ajouter ou modifier lit le client avec le droit du
  comptoir ; sans lui, on peut seulement retirer.

## 9. La procédure, le type et le devis

> ✅ **En production** (constaté le 2026-12-28).

```mermaid
flowchart LR
  A["1. Événement<br/>interne ou client, jours"] --> B["2. Client et conditions"]
  B --> C["3. Commandes"]
  C --> D["4. Fiches de fonction"]
  D --> F["5. Devis et facturation"]
```

- **L'état d'une étape se lit**, il ne se coche pas : `event-steps.ts` le déduit de
  ce qui est enregistré. Aucune étape n'est fermée ; les commandes et le devis
  disent qu'ils attendent le client. Sans `?onglet=`, la page s'ouvre sur la
  première étape à remplir. La zone de danger est un onglet à part.
- **Le type** (`event.kind`) : `internal`, pour une de nos maisons et sans
  facture, ou `customer`. Nul sur les événements d'avant, et tant que personne ne
  l'a dit. `EventPurpose` tient l'accord avec le client : interne veut une maison
  (`in_house`), « pour un client » n'en veut pas. Changer de type n'efface pas le
  client : l'étape 2 redevient à remplir.
- **Le devis** (`event.quote_id`) est un **devis libre** de la comptabilité
  ([`plan-facture-libre.md`](../comptabilite/facturation/plan-facture-libre.md)),
  qui couvre toutes les commandes et devient **une seule facture**. Ses lignes sont
  libres : un produit hors catalogue y entre.
- **Le canal** : `EventQuotes`, déclaré par `events`, implémenté par la
  comptabilité (`ManualQuoteEventQuotes`). Il rend le numéro et l'état, **sans
  montant** : le montant se lit sur le devis, sous `manual_invoices`.
- **Ce qui se refuse** : un devis au nom d'un autre client, déjà rattaché
  ailleurs, ou sur un événement interne ; changer de client ou passer en interne
  avec un devis rattaché. La base tient l'unicité et l'interne sans devis.
- **La route** `PUT /admin/events/:id/quote` (`{ quoteId }`, nul pour détacher),
  sous `events:write`. Le type passe par `PATCH /admin/events/:id`.
- **Créer le devis** ouvre la saisie du devis libre
  (`/finance/devis/nouveau?evenement=…`), préremplie : le client, les jours, un
  groupe par commande. Enregistrer le rattache et revient à l'étape 5. Cela
  demande `manual_invoices:write` et `company_finance:read`. Un devis s'envoie et
  se facture depuis sa propre page.
- **Le lien de paiement** n'existe pas sur un devis libre : un événement réglé par
  lien y est annoncé en virement.

## 10. Le client sans compte, les fournisseurs et les lignes

> ✅ **En production depuis le 2026-12-29** : le lot E1 de
> [`plan-bons-de-commande.md`](plan-bons-de-commande.md).

L'événement dit **quoi, combien et qui le fournit**. Aucun prix ; la part de l'atelier
se commande depuis son bon (§ 12).

- **Le client sans compte** (`EventContact`) : un nom, un téléphone et un e-mail
  facultatifs. Il est facturé hors de l'application. `EventCustomerFile` tient la
  règle : un client enregistré **ou** un client sans compte, poser l'un efface
  l'autre. Refusé sur un événement interne ou avec un devis rattaché. Si une API
  d'avant a laissé les deux, l'écran demande lequel garder.
- **L'effacer** (`DELETE …/contact`) retire la ligne pour de bon et garde les
  commandes, dont l'adresse de livraison s'efface aussi (`address_erased_at`) : elle est
  à ressaisir pour émettre un bon. Remplacé par un client enregistré, seules les
  commandes retirées la perdent. C'est, avec l'annulation d'un bon, le seul geste
  admis sur un événement archivé. Aucune durée de
  conservation n'est décidée : rien ne s'efface tout seul (à fixer, Q5 du plan).
- **Les entités du groupe** (`EventSupplierList`, l'écran « Entités du groupe ») : elles
  fournissent, organisent, ou les deux. Un atelier (`workshop`) au plus en
  vigueur, et d'autres entités (`external`). Nom unique, archivés compris ; nature
  figée. L'API sait encore rattacher un compte maison à l'atelier ; aucun
  écran ne le propose, la commande part au nom du client (§ 12).
- **Les lignes** (`EventLineBook`, portées par la commande) s'enregistrent d'un
  bloc, dans l'ordre, avec la révision lue. Une révision périmée est refusée (409)
  et la saisie reste à l'écran. Une ligne retirée s'archive.
- **Un produit du catalogue** se confie à l'atelier seul, et prend son unité de
  vente (`EventArticles`, déclaré par `events`, implémenté par le catalogue). Retiré
  du catalogue depuis, il ne bloque pas les autres lignes.

| Route                                         | Ce qu'elle fait                                    |
| --------------------------------------------- | -------------------------------------------------- |
| `PUT` et `DELETE /admin/events/:id/contact`   | noter, effacer le client sans compte               |
| `PUT /admin/events/:id/orders/:orderId/lines` | enregistrer les lignes (`@IntentKey`)              |
| `GET` et `POST /admin/event-suppliers`        | lire, ajouter                                      |
| `PUT` et `DELETE /admin/event-suppliers/:id`  | modifier, archiver                                 |
| `POST /admin/event-suppliers/:id/restore`     | rétablir                                           |
| `GET /admin/event-articles`                   | les produits du catalogue qu'une ligne peut nommer |

Toutes sous `events`. Ce droit lit aussi les points de retrait
(`GET /admin/pickup-addresses`), pour remettre une commande sans client enregistré.

**À l'écran** : l'étape 2 propose un client avec ou sans compte ; le bouton
« Produits » d'une commande ouvre `/evenements/:id/commandes/:orderId/produits` ; les
fournisseurs sont à `/evenements/fournisseurs`, depuis la table des événements.

## 11. Les bons de commande

> ✅ **En production depuis le 2026-12-29** : le lot E2 de
> [`plan-bons-de-commande.md`](plan-bons-de-commande.md).

Un **bon** dit à un fournisseur ce qu'il prépare pour une commande de l'événement.
Sans prix, il « ne vaut pas facture ». L'application ne l'envoie pas : on le
télécharge et on le transmet.

- **Un bon par commande et par fournisseur** (`PurchaseOrderFile`,
  `events/purchase-order/`), numéroté `BC-<année>-<rang>`. Le rang vient d'un
  compteur verrouillé (`purchase_order_counter`).
- **Figé à l'émission** : un déclencheur refuse de le modifier, de l'effacer ou de le
  rouvrir. Un changement fait une **version** de plus, même numéro ; l'ancienne
  devient `replaced`. Émettre à l'identique se refuse.
- **L'organisateur** (`event.organizer_id`, étape 1) est une entité du groupe, simple
  information sans compte. Le bon dit « Commandé par … » ; en changer met les bons en
  retard. Le logo La Folie Coffee ne figure que sur le bon de l'atelier.
- **Refusé** : aucun organisateur, adresse effacée, aucune ligne, une ligne à compléter, pas d'heure de remise, des lignes
  enregistrées entre-temps.
- **Les écarts** se calculent : contre la version précédente (`changes`, repris sur le
  PDF) et contre l'événement d'aujourd'hui (`pendingChanges`, « À réémettre »).
  Réordonner les lignes n'est pas un écart.
- **Annuler** laisse le bon lisible, barré « ANNULÉ ». Une commande qui a un bon en
  vigueur ne se retire pas.
- **La personne livrée** vit hors du contenu figé, dans des colonnes qui ne peuvent
  que se vider. Effacer le client sans compte la retire de tous les bons ; l'adresse
  de la commande suit (§ 10). Un client remplacé par un autre reste, lui, sur les bons
  déjà partis, jusqu'à l'effacement.
- **Tout geste sur un bon verrouille d'abord l'événement**, par `EventRepository.load`.

| Route                                                    | Ce qu'elle fait                                |
| -------------------------------------------------------- | ---------------------------------------------- |
| `POST /admin/events/:id/orders/:orderId/purchase-orders` | émettre, ou la version suivante (`@IntentKey`) |
| `POST /admin/events/:id/purchase-orders/:bonId/cancel`   | annuler                                        |
| `GET /admin/events/:id/purchase-orders/:bonId/pdf`       | le PDF, tiré du contenu figé                   |

**À l'écran**, la carte « Bons de commande » est sous les produits de la commande.

## 12. Commander à l'atelier

> 🟦 **Bâti le 2026-12-29, pas encore en production.** Demande que le premier
> déploiement (la valeur `billed_outside` et ses lecteurs) soit passé.

Depuis le bon de l'atelier, « Commander » ouvre la commande particulier préremplie :
jour, lieu, articles, note. L'équipe choisit ou crée la fiche du client, puis valide. La
commande suit alors le plan, le colisage, le retrait ou la livraison comme les autres.

```mermaid
sequenceDiagram
  participant S as Équipe
  participant E as Événement
  participant C as Commerce
  S->>E: « Commander » depuis le bon
  E-->>S: brouillon, et les lignes à transmettre à la main
  S->>C: fiche du client, heure, confirmation
  C->>E: juge le bon, puis rattache la commande, même transaction
  E-->>S: numéro, état et jour de la commande sur le bon
```

- **Les deux noms** : la commande est au nom du client ; la note et sa fiche disent
  l'événement, le bon et l'organisateur (`EventOrderOrigins`).
- **Rien n'est réclamé** : elle est « Facturée hors de l'application »
  ([`commande-particulier-reglee-en-boutique.md`](../commandes/passation/commande-particulier-reglee-en-boutique.md),
  § 9), et aucun e-mail ne part au client.
- **Ce qui ne part pas** : une ligne sans produit du catalogue, ou dont le produit n'est
  pas au rayon public. L'écran la liste, avant et après l'envoi : **à transmettre au
  fournil à la main**.
- **Une seule commande vivante** par commande d'événement et par fournisseur, toutes
  versions du bon confondues (`events.supply_order`). Annulée, on peut commander de
  nouveau.
- **Refusé** (`assertSuppliable`) : un bon qui n'est pas celui de l'atelier ou plus en
  vigueur, un client enregistré, aucun client, un autre jour, une commande encore vivante.
- **Tant qu'elle vit**, l'événement ne se déplace pas et ne s'archive pas : le refus
  nomme la commande à annuler.
- **Une version 2 du bon ne change pas la commande** : elle se modifie depuis sa fiche.
- **Les droits** : `events:write` et `b2b_place_order:write`, les deux.

| Route                                                 | Ce qu'elle fait                                               |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| `GET /admin/events/:id/purchase-orders/:bonId/supply` | le brouillon : lignes, lignes à la main, refus s'il y en a    |
| `POST /admin/counter/particular-orders`               | passer la commande, lieu `billed_outside` et bon de l'atelier |

**La livraison** suit le réglage de l'équipe pour les particuliers et les zones desservies
([`livraison-par-clientele.md`](../livraisons/clientele/livraison-par-clientele.md)).

## Reste à faire

Les questions ouvertes et la suite :
[`plan-bons-de-commande.md`](plan-bons-de-commande.md), § 7 et § 8.

- **Commander pour un client enregistré** : refusé aujourd'hui (§ 12). Son devis se
  facture dans l'application, et la commande ne doit pas l'être en plus.
- **Encaisser l'acompte** : la facture d'acompte, l'exigibilité de sa TVA et sa
  déduction de la facture finale attendent l'avis du cabinet
  ([`../payment/feuille-de-route.md`](../payment/feuille-de-route.md)). Il porte
  sur le total de toutes les commandes.
- **La commande réglée par virement** : la passation de l'équipe ne connaît
  que `account`, `link` et `offered` ; le virement s'y ajoute au lot des produits.
- **Le devis d'un client sans compte** : il se facture hors de l'application (§ 10).
