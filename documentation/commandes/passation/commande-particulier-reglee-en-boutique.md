# La commande d'un particulier, notée au comptoir, réglée hors de notre système

> **Doc d'état, 2026-12-18.** Le mode « à régler en boutique » est bâti depuis
> le 2026-11-20 (`e30880295`) ; les trois autres modes de règlement, la fiche
> sans e-mail et la liste des applications tierces le sont depuis le
> 2026-12-18 (lots F0 à F2b) — § 8. **« Envoyer un lien de paiement » est
> décidé, pas bâti** (§ 8.6). Les décisions de Hugo sont datées ; ce qui reste
> à faire est au § 7.

## Partie 1 — en simple

Un particulier appelle, ou passe en boutique : « deux baguettes et une tarte
pour samedi, je paierai en venant ». L'équipe note la commande au comptoir ;
elle part au plan du fournil comme les autres ; samedi, le client la retire et
**paie sur la caisse de la boutique** — la caisse certifiée, celle des clients
de passage. Notre système, lui, **ne sait jamais qu'il a payé**.

L'équipe choisit, à la saisie, **comment la commande se règle** (Hugo,
2026-12-18) :

| Mode à l'écran                       | Qui encaisse, et quand                         | État                         |
| ------------------------------------ | ---------------------------------------------- | ---------------------------- |
| **Paiement boutique à la réception** | la caisse certifiée de la boutique, au retrait | bâti                         |
| **Prépaiement boutique**             | la caisse certifiée de la boutique, déjà fait  | bâti                         |
| **Prépaiement application tierce**   | une application tierce (Uber Eats…), déjà fait | bâti                         |
| **Envoyer un lien de paiement**      | nous, par carte, via un lien envoyé par e-mail | **décidé, pas bâti** (grisé) |

Un quatrième lieu, **« Facturée hors de l'application »**, existe pour la
commande d'un événement que son organisateur facture avec son propre outil. Tout
le dépôt sait le lire ; **aucun écran ne le propose encore** (§ 9).

Dans les trois premiers, notre système note seulement **où** l'argent a été ou
sera pris. Une commande d'application tierce garde le nom de l'application et,
si l'équipe la note, sa référence ; elle **n'écrit jamais au client** :
l'application tient la relation. La fiche du particulier peut se passer
d'e-mail ; on l'ajoute plus tard. Le rapport **« Commandes réglées hors
système »** dit, par mode, le chiffre d'affaires qui passe ailleurs — au prix
de la boutique, pas à celui qu'une application a facturé.

```mermaid
flowchart LR
  S["Saisie particulier"] --> M{"Mode de règlement"}
  M -->|"à la réception"| A["shop_till"]
  M -->|"prépayé boutique"| B["shop_till_prepaid"]
  M -->|"prépayé appli tierce"| C["third_party_app, nom et référence"]
  M -.->|"lien de paiement, pas bâti"| D["règlement chez nous"]
  A --> R["Retrait : encaisser X euros sur la caisse"]
  B --> R2["Retrait : déjà réglé en boutique"]
  C --> R3["Retrait : réglé par l'appli, réf."]
  A & B & C --> H["Rapport hors système, par mode"]
```

```mermaid
flowchart LR
  T["Téléphone ou boutique"] --> N["Nouvelle commande"]
  N --> C{"Deux cartes"}
  C -->|"Commande pro"| P["Saisie pro, inchangée"]
  C -->|"Commande particulier"| Q["Choisir ou créer LA personne"]
  Q --> S["Rayon du particulier, retrait, ou livraison si déjà réglée"]
  S --> O["Commande, à régler en boutique"]
  O --> F["Plan du fournil"]
  F --> R{"Retrait au comptoir"}
  R -->|"il vient"| K["Caisse certifiée de la boutique encaisse"]
  R -->|"il ne vient pas"| X["Non retirée (no-show)"]
  K -.->|"rien ne remonte"| O
```

Quatre choses ne se mélangent **jamais** (Hugo, 2026-11-20) :

| Ne pas mélanger                        | Ce qui le tient                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------- |
| deux particuliers entre eux            | l'équipe **choisit** la personne à l'écran ; aucun rattachement automatique         |
| la saisie particulier et la saisie pro | deux cartes, deux écrans, deux routes d'API                                         |
| les prix des deux clientèles           | la saisie lit le rayon d'un particulier connecté : TTC public, promotions publiques |
| les règlements                         | un lieu de règlement à lui, figé en base ; jamais « payé » chez nous                |

## Partie 2 — technique

### 1. Pourquoi c'est possible sans caisse certifiée chez nous

[`pas-de-logiciel-de-caisse.md`](../../comptabilite/caisse/pas-de-logiciel-de-caisse.md)
§ 4 : un seul paiement enregistré hors carte en ligne fait tomber la tolérance
du BOFiP. **La commande est notée, le paiement ne l'est jamais** (Hugo,
2026-11-20). Tout est structurel :

- aucun champ, aucune route, aucun bouton ne dit « encaissé », un montant reçu
  ou un moyen de paiement pour ces commandes ;
- `paid_at` et `stripe_payment_intent_id` restent `NULL`, et la base le tient
  (§ 4.3) ;
- le retrait remet sans rien demander sur l'argent ; il affiche seulement le
  montant à encaisser sur l'autre caisse.

La question au cabinet est au § 5 (point 4) de la doc caisse. Hugo la pose
lui-même ; l'écran est ouvert d'ici là (décidé par Hugo le 2026-11-20).

### 2. L'entrée : « Nouvelle commande », deux cartes

L'onglet du comptoir **« Nouvelle commande »** ouvre deux cartes
(`comptoir/order-kind-choice-page/`) : **Commande pro** (`nouvelle-commande/pro`,
la saisie d'un compte, qui continue sous `nouvelle-commande/:id`) et
**Commande particulier** (`nouvelle-commande/particulier`). Toutes sous
`COUNTER_ORDER_GUARDS` (Hugo, 2026-11-20 : mêmes droits que la saisie pro).

La saisie particulier (`comptoir/particular-order-page/`) :

- **la personne** (`particular-picker/`) — § 3 ;
- **les articles** : le rayon du particulier (`particular-shelf.ts`), à son TTC,
  promotion publique barrée ; sans rayon, la page ne s'ouvre pas. Le catalogue
  admin (`/admin/catalog/sellable`) n'y sert qu'à décrire les rangées (famille,
  unité, pas) ;
- **le panier** (`particular-cart/`) : l'acheminement est celui de la saisie pro
  (`AcheminementCommande`), réglé pour une personne : point de retrait (par défaut
  celui du comptoir), créneaux publics seuls, adresse dictée avec son complément,
  secteur et frais ; puis le jour et la note ; devis par `/estimate` ; la mention
  choix du mode de règlement (§ 8) ; aucun champ de montant reçu ni de moyen
  de paiement ;
- **la confirmation** : numéro, total TTC, lien vers la fiche.

L'onglet « Modèles de réassort » n'est plus dans la barre du comptoir : la page
Réassort y mène, sous `resupply_templates:read` (demande de Hugo, 2026-11-20).

### 3. La personne — ne jamais mélanger deux particuliers

Le registre des invités de la boutique (`PrismaGuestBuyerRegistrar`) retrouve
un invité par son e-mail sans le dire. Au comptoir ce serait la faute : une
adresse mal entendue au téléphone rattacherait la commande à quelqu'un
d'autre. Cette surface ne l'emploie donc pas.

- **Chercher, puis choisir** : `GET /admin/counter/particulars?q=` (2
  caractères minimum, 10 fiches), par téléphone (`+33` et `0` rapprochés),
  prénom ou e-mail. Est particulier toute fiche non désactivée sans aucune
  adhésion à une société, en attente comprise — comptes connectables et
  invités. La carte montre prénom, nom s'il y en a, e-mail et téléphone en
  partie masqués, « compte » ou « invité », et le nombre de commandes non
  retirées. L'équipe **clique**, même sur un résultat unique.
- **Ou créer** : `POST /admin/counter/particulars` (clé d'intention), avec
  **prénom et téléphone obligatoires**, nom de famille et e-mail facultatifs
  (Hugo, 2026-12-18 ; § 8.5). La
  création refuse (409 `account.counter_particular.contact_taken`) un e-mail
  ou un téléphone normalisé déjà pris par un particulier, en nommant le prénom
  de la fiche. L'enveloppe d'erreur ne publie aucun identifiant : **l'écran
  relance la recherche** avec le contact saisi, et la fiche apparaît à
  choisir. `email` et `phone` n'ont aucune unicité en base : deux comptoirs
  qui créent la même personne à la même seconde font deux fiches, et le
  doublon se voit à la recherche suivante.
- **Le propriétaire est `account`** (il possède `users`) : il déclare et
  implémente `ParticularFinder`, `ParticularRegistry` et
  `ParticularStandingReader`, que `orders` appelle. La création n'écrit aucun
  fait au journal : `user.registered` crédite le bonus de bienvenue et
  rattache aux prospects ; l'auteur et l'instant sont sur la fiche
  (`invited_by`, `created_at`).
- Un compte connectable choisi n'ouvre aucun accès à l'équipe : elle commande
  **pour** lui ([`commande-passee-par-l-equipe.md`](commande-passee-par-l-equipe.md) § 1).

### 4. Le règlement — ne pas mélanger

#### 4.1 Le modèle : `not_required` et un lieu de règlement

`PaymentStatus` dit où en est l'argent **chez nous** ; « à la caisse de la
boutique » dit **où** il sera encaissé. Une commande à régler en boutique a
donc `payment_status = 'not_required'` (rien n'est attendu chez nous) et
`settlement_venue = 'shop_till'` (enum `SettlementVenue`, `NULL` pour toute
autre commande). Une valeur de plus dans `PaymentStatus` aurait cassé en
silence une vingtaine de lecteurs (`vitruve`, 2026-11-20) : retrait refusé
(`isSettled`), commande dite « payée » (`settlementRegimeOf`), accusé non
envoyé, contrat `paymentStatusSchema` fermé.

Ce qui fait juste sans rien lire de plus : le retrait (`isSettled`), l'accusé
de commande (`settlementDecidedAtPlacement`), le prélèvement
(`billable-order-criterion.ts` exige une société), la facture carte
(`card-invoicing.ts` exclut le public), le remboursement (il vise `paid`).

#### 4.2 Ce qui lit le lieu

- **Le régime** : `settlementRegimeOf(paymentStatus, totalCents, venue)` rend
  `shop_till` ; la fiche et la liste staff (`settlementStatusLabel`,
  `@lfd/b2b-ui`), l'espace client (`payShopTill`) et l'accusé
  (`totalLabel.shopTill`) disent « À régler en boutique ».
- **Le retrait** : `OrderHandoverView.settleAtShopTill = { totalCents }`, seul
  montant qui traverse `HandoverSubject` ; le comptoir affiche « encaisser sur
  la caisse de la boutique — X € TTC ». Une information, aucun geste.
- **L'annulation** lit `shop_till` comme un total nul (`free`) : rien
  d'encaissé, rien à facturer. L'e-mail dit « Rien ne vous sera facturé ».
- **La révision** : l'équipe garde la révision des quantités après l'arrêt du
  plan, comme pour une commande au compte ; une révision vers une livraison
  est refusée à `shop_till` (`orders.revision.shop_till_delivery`), par le
  service puis par l'agrégat, et permise à une commande déjà réglée.
- **Le chiffre d'affaires web ne la compte pas** (Hugo, 2026-11-20) :
  `REVENUE_SETTLEMENT_VENUE = null` (`revenue-scope.ts`), écrit « le lieu est
  nul » et non « ≠ `shop_till` » à cause du `NULL`, traduit une fois par
  `revenueWhere` et `madeToOrderLinesFrom`. La comptent : la production, les
  habitudes, les co-achats et les audiences — c'est ce que la personne achète.
- **Le rapport à part** (Hugo, 2026-11-20) : `GET /admin/growth/shop-till-orders?from=&to=`
  sous `b2b_growth`, écran Analytics › Commandes réglées hors système
  (`analytics/a-regler-en-boutique/`), ventilé par mode depuis le 2026-12-18
  (§ 8.4). Par **jour de retrait** et par point :
  TTC commandé, remis (`fulfilled`) et non retiré, avec leurs nombres, sur 366
  jours au plus. « Commandé », « remis » — jamais « encaissé », et aucun total
  ne l'additionne au CA web.
- **La fidélité** : aucun point (`COMPLETED_WHERE` exige `settlementVenue: null`) —
  on ne sait pas que la commande est payée.

#### 4.3 Ce que la base tient

- `20261120130000_le_lieu_de_reglement` : le type et la colonne, nullable.
- `20261120130100_la_forme_du_reglement_en_boutique` :
  - `CHECK orders_shop_till_shape` : `settlement_venue IS NULL OR (payment_status
= 'not_required' AND clientele IS NOT NULL AND clientele = 'public' AND
entry_origin IS NOT NULL AND entry_origin = 'counter' AND company_id IS
NULL AND paid_at IS NULL AND stripe_payment_intent_id IS NULL)` — les
    `IS NOT NULL` ferment le trou du `NULL` (`clientele` et `entry_origin`
    sont nullables) ;
  - le déclencheur `orders_settlement_venue_frozen` refuse toute modification
    du lieu après la passation, et qu'une ligne `shop_till` quitte
    `not_required`. L'agrégat ne suffirait pas : des écritures nues posent
    `failed` à l'annulation d'une commande non réglée. Annuler reste permis :
    le statut de la commande change, pas celui du règlement.
- Le déclencheur et le no-show couvrent les trois lieux depuis
  `20261226120100_la_forme_du_reglement_hors_systeme` (§ 8.3).
- Seul l'agrégat `Order` pose le lieu, à la passation.
- Retours arrière dans `apps/lfd-api/prisma/rollback/`.

#### 4.4 Ce qui ne bouge pas

`StaffSettlement` (contrat `admin-order.ts`) ne connaît que `account` et
`link` : la surface particulier a son propre contrat, sans champ de règlement.
Le lieu y est implicite, donc inexprimable autrement.

### 5. Prix et règles — ne pas mélanger

La commande est calculée **comme si le particulier la passait dans son
espace** pour le **prix** et les **promotions** : même composition que toutes
les passations, sans société, audience publique résolue par le serveur. Les
articles proposés viennent de `GET /admin/counter/particular-orders/shelf-prices`,
qui rend `RecognisedShelf.read(null)` — le rayon, la clé et le cache d'un
particulier connecté (`/shop/catalogue/mine`), sans recalcul. Ni article
réservé à une société, ni promotion des pros ne l'atteignent (e2e
`counter-particular-shelf-prices`). Chaque article y porte les options proposées
aux particuliers (tranchage), jamais celles des pros.

- `POST /admin/counter/particular-orders/estimate` (le devis) et
  `POST /admin/counter/particular-orders` (clé d'intention, rejouable), sous
  `b2b_place_order:write`, surface du comptoir. La préparation est partagée
  (`counter-particular-order-preparation.ts`) : le devis n'annonce pas un total
  que la validation refuse.
- `clientele = public`, `entryOrigin = counter`, `buyerKind = registered` —
  même pour une fiche invitée (`orders_buyer_kind_guest_shape` interdit `guest`
  avec un auteur de l'équipe) : une promotion « invités seulement » ne
  l'atteint pas.
- **À payer au retrait, retrait seulement** (`orders.shop_till.not_pickup`), au
  point choisi ; par défaut celui du comptoir (Hugo, 2026-11-20). **Déjà réglée,
  elle se livre aussi**, à une adresse dictée (Hugo, 2026-12-29) :
  [`livraison-par-clientele.md`](../../livraisons/clientele/livraison-par-clientele.md),
  « La livraison d'un particulier par l'équipe ». Un membre de société est refusé
  comme acheteur (409).
- Les **gestes du comptoir** sont ceux de la saisie pro : créneau jugé côté
  équipe, jour même par la porte du comptoir, plan arrêté → hors plan. Aucune
  dérogation d'heure limite : elles sont tenues par société. L'exception d'un
  particulier passe par le « hors plan ».
- Aucun bon de fidélité dépensé, aucun point crédité.
- Le rayon de la boutique ne dépend ni du point ni du jour : celui de la
  saisie non plus. Le jour et le point sont jugés par le devis.

### 5 bis. Le client ne vient pas : un no-show

Une commande produite et jamais retirée n'est ni annulée (personne ne l'a
décidé) ni refusée (rien n'a été payé) : c'est un **no-show**, état terminal à
lui (Hugo, 2026-11-20).

- **La base** : `OrderStatus.no_show`, seul dans son dossier
  (`20261120160000_la_commande_non_retiree` — Postgres refuse d'utiliser une
  valeur d'enum dans la transaction qui l'ajoute), puis
  `20261120160100_la_trace_de_la_commande_non_retiree` : quatre colonnes
  (`no_show_at`/`_by_staff_id`, `no_show_notice_requested_at`/`_by_staff_id`)
  et trois `CHECK` — `no_show` seulement sur un lieu hors système
  (`orders_no_show_outside_us`, § 8.3), déclaration posée si
  et seulement si `no_show`, demande d'e-mail seulement sur une `no_show`.
- **« Le client n'est pas venu »** : `POST /admin/counter/particular-orders/:id/no-show`
  (clé d'intention, `b2b_place_order:write`), sur la fiche commande
  (`commandes/order-no-show/`) et au rail du retrait
  (`handover-shop/handover-no-show/`). L'agrégat `OrderNoShow` refuse hors
  d'un lieu qui l'admet (`allowsNoShow`), une livraison, une commande annulée, retirée (même en partie), déjà déclarée,
  ou **avant la fin du créneau** — sans créneau, 23:59 le jour du retrait.
  Pas d'automate : un client en retard d'un jour vient encore chercher son
  pain.
- **Effets** : sortie de la file du comptoir, retrait refusé, rangée avec les
  annulées en Supervision, BL annulé, ni annulable ni modifiable. Fait durable
  `order.no_show` au journal. Libellé « Non retirée ». Ligne « non retirées »
  du rapport à part. La fiche du particulier compte ses no-shows
  (`ParticularNoShowCountsReader`, déclaré et implémenté par `orders`, composé
  par la recherche d'`account`, relié par `appBootstrap/wiring/lafoliecoffee/particular-no-show-counts.module.ts`) ;
  aucune règle ne le bloque.
- **L'e-mail se décide par un superviseur** (Hugo, 2026-11-20) : le no-show
  n'en envoie aucun. « Prévenir le client » (`POST …/:id/no-show-notice`,
  `b2b_supervision:write`, sur la fiche commande) envoie
  `customer.order-not-collected` (fr, en, it ; sans montant ni moyen de
  paiement) par `mail.send`, une fois par commande. La fiche dit qui a
  déclaré, qui a **demandé** l'e-mail, et quand — « demandé », jamais
  « envoyé ».

### 5 ter. Le brouillon : mettre la saisie de côté

« Enregistrer le brouillon », sur la carte de la personne, garde la saisie telle
qu'elle est, même incomplète. Elle se reprend depuis n'importe quel poste : les
brouillons en attente s'affichent avant la recherche, et choisir la personne
suffit. L'onglet « Brouillons » des commandes les montre aussi, mêlés à ceux des
pros, avec une colonne « Type » ; une ligne ouvre la saisie de la personne
(`?brouillon=`). Ils n'y sont demandés qu'à qui peut ouvrir cette saisie
(`b2b_counter:read` et `b2b_place_order:write`).

- **Un par personne, partagé par l'équipe** ; la dernière écriture gagne, et
  l'écran dit quand et par qui.
- **Jamais un panier écrasé** : sur un panier vide le brouillon s'ouvre ; sinon
  l'écran le propose. Une réponse arrivée après un changement de personne est
  jetée.
- **Aucun prix repris** : le total TTC affiché à l'enregistrement est gardé pour
  l'onglet seul (HT pour un pro) ; la reprise relit le rayon du jour, et nomme les
  articles qui n'y sont plus. Un point de retrait fermé depuis se rechoisit.
- **Passer la commande efface** le brouillon repris ; un brouillon resté en
  attente, non repris, demeure.
- **Pas pour un bon de l'atelier** (§ 9) : le bon garde déjà sa commande.

Table `particular_order_drafts` (`buyer_user_id` unique, contenu validé par
`particularOrderDraftPayloadSchema`) ; routes
`/admin/counter/particular-order-drafts` (`GET` liste, `GET`, `PUT`, `DELETE`
par personne), sous le droit de la saisie, `b2b_place_order:write`. Le mur est
celui de la passation (`ensureParticular`) ; la liste écarte une fiche qui n'est
plus celle d'un particulier. Un article cité par un brouillon compte comme
utilisé (`PrismaSaleReferenceUsage`).

### 6. Les tests qui le tiennent

| Suite e2e                          | Ce qu'elle prouve                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| `order-shop-till-shape`            | la base refuse une forme fausse, la modification du lieu, le passage à `failed`      |
| `counter-particulars`              | deux Jean distingués, contact pris refusé sous une autre graphie, un pro exclu       |
| `counter-particular-order`         | passation, devis, livraison refusée, membre de société refusé, rejeu de la même clé  |
| `counter-particular-order-readers` | régime affiché, montant au retrait, hors CA web, rapport, pas de points, révision    |
| `counter-particular-shelf-prices`  | parité SKU par SKU avec la boutique, article et promotion des pros absents           |
| `counter-particular-no-show`       | trop tôt refusé, déclaré après le créneau, sorti du retrait, e-mail sous supervision |
| `counter-particular-prepaid`       | les deux modes prépayés : passation, régime, retrait, référence complétée une fois   |
| `counter-particular-without-email` | fiche sans adresse, ajout de l'adresse, aucun e-mail demandé sans adresse            |
| `admin-particular-order-drafts`    | brouillon gardé et remplacé, liste masquée, inconnu et membre de société refusés     |
| `third-party-apps`                 | la liste réglable : doublon refusé sans casse, archivage, « Autre » déjà listé       |

### 7. Ce qui reste

- **Le bon PDF** ne dit ni « À régler en boutique » ni « Non retirée » : la
  feuille transporte déjà le régime, le rendu (`order-sheet*.ts`) reste à faire.
- **Les commandes passées et les habitudes** d'un particulier ne sont pas
  proposées dans sa saisie : aucune lecture admin n'existe pour une fiche
  sans société.
- **La date de dernière commande** n'est pas sur la carte de recherche :
  `orders` doit la publier comme il publie le compte des no-shows.
- **Le cabinet** : la question du § 1, que Hugo pose lui-même.
- **Envoyer un lien de paiement** : décidé, pas bâti (§ 8.6).

### 8. Les modes de règlement (Hugo, 2026-12-18)

#### 8.1 Le modèle : des lieux, une seule famille

`SettlementVenue` (`orders/domain/value-objects/settlement-venue.ts`) est **le
lieu** du règlement hors de chez nous : `shop_till` (à la caisse, au retrait),
`shop_till_prepaid` (à la caisse, déjà fait), `third_party_app` (par une
application tierce, déjà fait). Un quatrième, `billed_outside`, ne dit rien du
paiement (§ 9). `payment_status` reste `not_required` pour tous. Deux valeurs d'enum plutôt qu'une colonne « moment » : `shop_till` est
lu avec le sens « l'argent est à prendre au retrait », et un « déjà payé » posé
à côté ferait mentir chaque lecteur qui ne lit pas la seconde colonne.

On ne compare pas un lieu à une valeur ; on lui pose une question nommée :

- `isSettledOutsideUs(venue)` — vrai pour tous : révision
  après l'arrêt, hors CA web et fidélité ;
- `collectsAtHandover(venue)` — `shop_till` seul : le montant à encaisser au
  comptoir (`settleAtShopTill`), et donc le retrait seulement ;
- `customerMailsAllowed(venue)` — faux pour `third_party_app` (§ 8.7) et
  `billed_outside` ;
- `allowsNoShow(venue)` — vrai pour les trois lieux du comptoir, faux pour
  `billed_outside` ;
- `customerRevisesOnline(venue)` — faux pour `billed_outside` seul.

`settlementRegimeOf` rend un régime par lieu (`regimeOfVenue`, `switch`
exhaustif) : `shop_till`, `shop_till_prepaid`, `third_party_app`. À la saisie,
le mode choisi se traduit par `counter-outside-settlement.ts` ; la saisie
(`comptoir/particular-settlement/`) montre quatre cartes, la quatrième grisée.

#### 8.2 L'application tierce : un nom, une référence

**Une liste réglable, et « Autre »** : un nom libre seul donnerait « Uber
Eats », « UberEats », « uber », et un rapport illisible. Réglages › Commandes ›
Applications tierces (`reglages/commandes/applications-tierces`) tient la liste
`third_party_apps` (id, nom, archivée) — contexte
`lafoliecoffee/third-party-apps/`, routes `admin/third-party-apps` sous
`lfc_order_settings` (la lecture aussi sous `b2b_place_order:write`, pour la
saisie). L'agrégat `ThirdPartyAppList` refuse deux noms égaux sans casse ni
espaces, archivées comprises (409), et n'efface rien (archiver, désarchiver) ;
la base le tient aussi (index unique sur `lower(btrim(name))`). `orders` ne la
lit que par la lecture nommée `ThirdPartyAppChoices`.

À la saisie : une application de la liste, ou « Autre » avec un nom libre,
**refusé s'il est celui d'une application non archivée** de la liste (dès le
devis). Trois colonnes nullables sur `orders` :

- `third_party_app_id` — l'application choisie, `NULL` pour « Autre » ; pas de
  clé étrangère (une application archivée reste lisible) ;
- `third_party_app_name` (1–60) — obligatoire pour `third_party_app` : le nom
  du moment copié à la passation, ou le nom libre ;
- `third_party_order_reference` (≤ 80) — facultative mais demandée en évidence ;
  la fiche commande signale son absence.

Value object `ThirdPartySettlement`. Les trois colonnes sont **figées** comme le
lieu, sauf la référence, qui **se complète une fois** si elle était vide :
`POST /admin/counter/particular-orders/:id/third-party-reference` (clé
d'intention, `b2b_place_order:write`), agrégat `OrderThirdPartyReference`, fait
`order.third_party_reference_recorded` au journal de la commande. Une
référence posée ne se réécrit pas.

#### 8.3 Ce que la base tient

- `20261226120000_les_lieux_de_reglement_hors_systeme` — seule dans son
  dossier : `ALTER TYPE "SettlementVenue" ADD VALUE` des deux lieux.
- `20261226120100_la_forme_du_reglement_hors_systeme` (validée par
  `…120110`) :
  - les trois colonnes, et `CHECK orders_third_party_shape` : nom posé **si et
    seulement si** `settlement_venue = 'third_party_app'`, id et référence
    seulement là, jamais blancs ;
  - `orders_shop_till_shape` couvre les trois lieux tel quel
    (`settlement_venue IS NULL OR (…)`) ;
  - le déclencheur `orders_settlement_venue_frozen` est recréé sur la fonction
    `orders_settlement_outside_us_frozen`, qui écoute aussi les trois colonnes :
    lieu figé, `not_required` jamais quitté par une commande hors système,
    application figée, référence seulement de `NULL` à une valeur ;
  - `orders_no_show_outside_us` remplace `orders_no_show_shop_till` : **un
    no-show prépayé n'est pas remboursé** (Hugo, 2026-12-18).
- `20261226120200_les_applications_tierces` — la table et son index unique.
- `20261226120300_la_fiche_sans_adresse` (validée par `…120310`) — § 8.5.
- Retours arrière dans `prisma/rollback/`. Une valeur d'enum ne se retire pas :
  dès la première commande prépayée en production, la migration n'a plus de
  retour arrière.

#### 8.4 Ce que disent les lecteurs

| Lecteur                         | `shop_till`          | `shop_till_prepaid`       | `third_party_app`                        |
| ------------------------------- | -------------------- | ------------------------- | ---------------------------------------- |
| régime                          | `shop_till`          | `shop_till_prepaid`       | `third_party_app`                        |
| retrait (comptoir)              | encaisser X € TTC    | déjà réglé en boutique    | réglé par {appli}, réf. ou « non notée » |
| accusé de commande (si e-mail)  | à régler en boutique | déjà réglée en boutique   | aucun e-mail (§ 8.7)                     |
| annulation                      | `free`               | `shop_till_prepaid`       | `free`, sans e-mail                      |
| CA web, fidélité                | exclus               | exclus                    | exclus                                   |
| taux d'écoulement (`flow-rate`) | `shop_till`          | `shop_till` (même caisse) | `third_party_app`                        |

**Le rapport « Commandes réglées hors système »** (`GET /admin/growth/shop-till-orders`,
`get-shop-till-orders-report.handler.ts`) ventile en `groups` par mode, et par
application (regroupée par nom normalisé, `lower(btrim(name))` : la même
application choisie et saisie en « Autre » tombe sur la même ligne). `rows`
garde le seul `shop_till`, le sens que lit le front déjà servi. Des montants
**commandés, au prix de la boutique** — jamais encaissés, et pour une
application, pas le prix qu'elle a facturé, que nous ne connaissons pas.

Le retrait et la fiche commande lisent le règlement
(`commandes/order-third-party-settlement-card/`, `OrderHandoverView`) ; la
fiche dit qui a noté la commande et, pour une application, « l'application
tierce prévient le client ».

#### 8.5 La fiche particulier : e-mail facultatif, nom de famille

- **`users.email` reste `NOT NULL` ; l'absence est la chaîne vide `''`**, comme
  `first_name` et `phone` (Hugo, 2026-12-18 : une colonne nullable aurait
  touché tous les sites d'envoi, la recherche d'invités, le rattachement et
  Auth0).
- **La base** : `users.counter_registered_at` (nullable), posée par
  `ParticularRegistry.register` seulement, et `CHECK users_email_absent_shape` —
  `email <> ''` OU `auth0_sub IS NOT NULL` OU `counter_registered_at IS NOT NULL`.
  Deux formes ont le droit d'être sans adresse : la fiche ouverte au comptoir,
  sans connexion, et le compte d'une personne inscrite elle-même dont le jeton
  ne portait pas d'adresse (elle la renseigne dans son profil). Une ligne sans
  connexion ni fiche de comptoir, elle, n'a personne à qui écrire : refusée.
- **Le canal `mail`** saute une demande au destinataire vide : `mail.send` rend
  `requestId: null`, rien n'est demandé — un seul point pour tous les envois.
- **Les rapprochements par adresse** prennent un `EmailAddress`, qui refuse le
  vide : `''` est inexprimable dans un `where`. Deux fiches sans adresse ne se
  confondent jamais.
- `ParticularIdentity` porte `email: EmailAddress | null` et `lastName` nullable.
- **Ajouter l'e-mail** : `POST /admin/counter/particulars/:userId/email` (clé
  d'intention, `b2b_place_order:write`, écran `comptoir/particular-email-add/`),
  seulement sur une fiche particulier sans adresse ; refusé (409) si l'adresse
  est celle de n'importe quelle autre fiche, invités compris, ou si la fiche
  en a déjà une. Sans index unique sur `users.email`, la lecture puis
  l'écriture se font sous `pg_advisory_xact_lock` sur l'adresse normalisée
  (`prisma-email-address-holders.ts`).

#### 8.6 Envoyer un lien de paiement — décidé, pas bâti

Décision de Hugo, 2026-12-18 : documenté, pas fait pour le moment. La carte
est grisée à la saisie.

- Seul mode qui fait encaisser **chez nous** : `payment_status = 'pending'` puis
  `paid` par le bloc `payment` ([`les-liens-de-paiement.md`](../../payment/les-liens-de-paiement.md)),
  `settlement_venue = NULL`, donc **compté dans le CA web** et la fidélité.
- Grisé tant que la fiche n'a pas d'e-mail (Stripe refuse une adresse vide).
- À trancher le jour où on le bâtit : que fait le retrait si le lien n'est pas
  payé le jour J — refus, comme toute commande non réglée, ou bascule vers la
  caisse de la boutique, ce qui serait un changement de lieu, interdit par la
  base aujourd'hui.

#### 8.7 L'application tierce n'écrit jamais au client

Une commande `third_party_app` **n'envoie aucun e-mail au client**, adresse ou
non : ni accusé, ni annulation, ni non-retrait, ni retard, ni modification.
La règle vit dans le domaine (`customerMailsAllowed`), lue par chaque endroit
qui écrit au client (annulation, commande prête, manquants, relances,
no-show). **Annulation permise**, sans e-mail ni geste chez nous : le
remboursement éventuel se fait dans l'application. **Révision des quantités
permise**, avec l'avertissement « écart de X € à régler dans l'application »
(`modifier-commande/outside-settlement-gap.ts`) ; rien d'enregistré chez nous.

#### 8.8 La commande prépayée en boutique : annuler et modifier

Annulation et révision permises, comme toute commande réglée hors système : le
plan du fournil doit dire juste. L'argent ne bouge pas chez nous.

- **Révision** : « écart de X € à régler à la caisse de la boutique », en plus
  ou en moins ; rien d'enregistré.
- **Annulation** : régime `shop_till_prepaid`, jamais `free`. Si la fiche a une
  adresse, l'e-mail dit « le remboursement se fait à la caisse de la
  boutique », sans montant — jamais « Rien ne vous sera facturé ».
- Le reliquat d'un particulier (`BACKORDER_PARTICULAR_VENUES`) ne change pas.

### 9. « Facturée hors de l'application » — `billed_outside`

La commande d'un événement que l'organisateur facture avec son propre outil
([`plan-bons-de-commande.md`](../../evenements/plan-bons-de-commande.md), § 5).
Le lieu **ne dit rien du paiement** : jamais « réglée », « payée » ni « à
encaisser ». Un seul mot partout, « Facturée hors de l'application ».

🔴 **Aucune passation ne le crée.** Le contrat du comptoir le refuse (400), et le
type que l'agrégat reçoit (`OutsideSettlement`) ne sait pas l'exprimer. Un code
qui ne connaît pas la valeur échoue sur toute requête qui la rencontre : les
lecteurs se déploient donc avant le geste qui l'écrit.

```mermaid
flowchart LR
  O["Commande facturée ailleurs"] --> F["Fournil, colisage, tournée : comme une autre"]
  O --> P["Bon et bon de livraison : quantités seules"]
  O --> C["Client : ni montant, ni e-mail, ni geste en ligne"]
  O --> A["Notre argent : hors CA, facture, fidélité, VE3"]
```

| Question                     | Réponse                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| retrait, livraison           | les deux ; rien à encaisser (`collectsAtHandover` : non)                                          |
| bon, bon de livraison        | aucun prix ni total (`isPricedPaper`), et « Facturée hors de l'application. »                     |
| e-mails au client            | aucun, relances comprises ; le refus nomme l'organisateur (`noCustomerMailReasonOf`)              |
| « le client n'est pas venu » | refusé : la commande s'annule                                                                     |
| annulation par l'équipe      | régime `free`, rien ne bouge chez nous                                                            |
| le client, en ligne          | ni annulation, ni modification, ni demande : « adressez-vous à lui » (code `billed_by_organizer`) |
| livré corrigé, supplément    | refusés, comme toute commande dont l'argent se règle ailleurs                                     |
| reliquat                     | offert ou abandonné, jamais « à régler en boutique » (`orders.backorder.billed_outside`)          |
| tableau des retraits         | son libellé, sous le genre `account` : rien à encaisser, rien de dit du paiement                  |
| taux des rattrapages         | son propre règlement, `billed_outside`                                                            |
| rapport « hors système »     | exclue : aucune caisse ni application ne la prend                                                 |
| export des ventes            | servie avec `settlementVenue: "billed_outside"`, `countsAsRevenue: false`                         |

**Ce que le client reçoit.** Nos montants à côté de la facture de l'organisateur
se contrediraient : le serveur ne les envoie pas (`customerReadsAmounts`), dans
la liste, le détail et la feuille JSON. Le contrat exige des nombres ; ils valent
**zéro**, parce qu'un champ devenu `null` casserait un écran déjà en ligne. La
boutique écrit « Facturée hors de l'application » à leur place. L'équipe, elle,
lit la valeur de la commande.

Les suites : `billed-outside-readers` (passation refusée, espace client, argent)
et `billed-outside-workshop` (plan, tournée, papiers, reliquat). La commande y
est fabriquée par `apps/lfd-api/test/billed-outside-order.ts`, **provisoire** tant qu'aucune
passation ne la crée.
