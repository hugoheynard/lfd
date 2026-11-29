# Plan — une page « Qui commande, et comment »

> **Statut : ✅ bâti le 2026-11-29**, commits locaux : C1 `6325d9581`, C2
> `09bb2eabe`, C3–C5 `f0dd82949`, C6 `147dff4a2`, C7 `0f9729cf5`, C8 (cette
> doc). Les écarts du bâti sont au § 7 ; le plan reste à réécrire en doc
> d'état.
>
> Demande de Hugo, 2026-11-29 : « un plan pour centraliser en une page les
> réglages de quelle audience et staff peuvent commander sous quelle forme,
> commence le plan par un schéma ». La commande à produire pour aujourd'hui
> par l'équipe est écartée le même jour (« on va pas faire ça »).
>
> Relu et corrigé le même jour sur trois points : les axes de la grille
> (clientèle × saisie, et non quatre « portes »), un interrupteur à un seul
> endroit, et la garantie de la grille dite à sa juste mesure. Complété ensuite
> (Hugo : « oui, ajoute ») : **« Voir pour un client »** (§ 3.7), les **autres
> façons de commander** — panier récurrent, commande offerte, reliquat
> transformé, restaurant maison (§ 2.5) — et « combien » nommé à côté de
> « qui ».
>
> **La maquette** : [`maquettes/qui-commande.html`](maquettes/qui-commande.html),
> une page d'exemple qui s'ouvre d'un double-clic. Ses cases sont inventées
> pour montrer chaque état ; elle n'est pas en fold.
>
> **Pas de `vitruve`** (CLAUDE.md § 9 bis) : la page lit et règle des
> réglages qui existent, sous leurs droits et leurs routes ; aucune règle de
> passation ne change, aucune migration, ni prix ni permission déplacée ; la lecture
> « pour un client » (§ 3.7) se lit sous le droit de la fiche client, sans
> en créer.
> Chaque affirmation sur l'existant a été ouverte le 2026-11-29 ; le chemin du
> fichier est donné à côté.

## 0. Le schéma

**Aujourd'hui** : pour savoir si un client ou l'équipe peut commander sous
une forme, il faut ouvrir cinq écrans, sous cinq droits, et connaître les
règles que le code applique sans réglage.

```mermaid
flowchart LR
  subgraph portes["Qui commande"]
    P1["Particulier en ligne<br/>(connecté ou invité)"]
    P2["Particulier, par l'équipe<br/>(noté au comptoir)"]
    P3["Pro en ligne"]
    P4["Pro, par le commercial"]
    P5["Pro, au comptoir"]
  end
  subgraph formes["Sous quelle forme"]
    F1["Programmée, retrait"]
    F2["Programmée, livraison"]
    F3["Aujourd'hui, sur stock<br/>(retrait)"]
    F4["Aujourd'hui, à produire"]
  end
  subgraph ecrans["Où ça se règle aujourd'hui"]
    E1["① ② ③ Commandes › Ouverture<br/>lfc_order_opening"]
    E2["④ Livraison › Zones<br/>delivery_availability"]
    E3["⑤ Sites › un site<br/>lfc_site_settings"]
    E4["⑥ ⑦ Commandes › Jour même<br/>lfc_order_settings"]
    E5["⑧ Comptoir › Suivi du stock<br/>lfc_order_settings"]
    E6["Droits du staff<br/>Rôles (staff)"]
  end
  P1 --> F1 & F2 & F3 & F4
  P2 --> F1
  P3 --> F1 & F2 & F3 & F4
  P4 --> F1 & F2 & F3
  P5 --> F1 & F2 & F3
  E1 -.->|"clients seulement"| P1 & P3
  E2 -.-> F2
  E3 -.-> F1 & F3
  E4 -.-> F3 & F4
  E5 -.->|"comptoir seulement"| F3
  E6 -.-> P2 & P4 & P5
```

**Demain** : une page, `Réglages › Commandes › Qui commande`, qui répond à la
question d'un coup d'œil — une grille **clientèle × saisie** en colonnes, les
formes en lignes — et qui **porte** les interrupteurs simples : chacun d'eux
n'existe plus qu'ici. Chaque réglage reste dans sa table, sous son droit et sa
route : la page **compose** la lecture, elle ne possède aucune donnée.

```mermaid
flowchart TB
  subgraph page["Réglages › Commandes › Qui commande"]
    P["Le point<br/>tous les points, ou un seul"]
    V["Voir pour un client<br/>une société, un sous-compte,<br/>ou un particulier"]
    G["La grille<br/>2 clientèles × 3 saisies, 5 formes<br/>chaque case : ouvert, fermé, sous condition,<br/>ou règle du code, et ce qui en décide"]
    I["Les interrupteurs<br/>① ② ④ ⑥ ⑦, et ⑤ ⑧ par point<br/>leur SEUL endroit"]
    T["L'équipe<br/>quels rôles passent, offrent,<br/>remettent au comptoir, dérogent"]
    R["Les règles du code<br/>le règlement par saisie, l'heure limite<br/>en lecture, avec leur renvoi"]
  end
  P --> G
  V -->|"lecture du serveur :<br/>exemptions, crédit, zone,<br/>carte du site, maison"| G
  S1[("order_opening<br/>order_opening_exemption")] --> G
  S2[("delivery availability")] --> G
  S3[("sites : pickupAudiences, heures")] --> G
  S4[("order_cutoff_settings : jour même")] --> G
  S5[("counter_stock_setting")] --> G
  S6[("rôles du staff")] --> T
  F["orderingGridOf<br/>une fonction pure de @lfd/contracts,<br/>sur les prédicats de la passation"] --- G
  I -->|"routes existantes,<br/>droits existants"| S1 & S2 & S3 & S4 & S5
  D["Les pages de détail<br/>exemptions, zones et frais,<br/>heures et créneaux, stock du comptoir"] -.->|"renvoi"| I
```

## 1. En deux mots

La question « qui peut commander quoi » a **deux axes**, et ce sont ceux de la
demande : **la clientèle** (particulier, pro) et **qui saisit** (le client en
ligne, l'équipe, le comptoir). Ils ne se confondent pas : la livraison (④) et
le retrait d'un point (⑤) se règlent **par clientèle**, et l'équipe y est
tenue comme le client. Une colonne « Commercial » unique n'aurait pas de
réponse pour la livraison — ouverte pour un pro, fermée pour un particulier.

D'où **cinq colonnes**, parce que deux croisements n'existent pas ou se
confondent : le particulier n'a qu'une saisie de l'équipe (notée au comptoir,
`COUNTER_ENTRY`), quand le pro en a deux (le commercial, le comptoir).

| Clientèle   | En ligne | Par l'équipe                              | Au comptoir                              |
| ----------- | -------- | ----------------------------------------- | ---------------------------------------- |
| Particulier | ✓        | ✓ (notée au comptoir, réglée en boutique) | — c'est la même saisie que la précédente |
| Pro         | ✓        | ✓ (le commercial)                         | ✓ (Retrait immédiat compris)             |

Et **quatre formes** en lignes : programmée en retrait, programmée en
livraison, aujourd'hui sur la vitrine, aujourd'hui à produire.

La page ne change aucune règle. Elle **montre** la grille que les règles
produisent, en la calculant avec **les prédicats mêmes** de la passation, et
elle **porte** les interrupteurs simples, qui n'existent plus qu'ici.

## 2. L'existant, ouvert le 2026-11-29

### 2.1 Les réglages, numérotés comme dans le schéma

| #   | Réglage                                                  | Où il vit (table, contrat)                                                                   | Écran, droit                                    | Qui il retient                                                                                       |
| --- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| ①   | La boutique ouverte aux pros, aux particuliers           | `ordersOpenToB2b`, `ordersOpenToB2c` (`order-opening.values.ts`, `ordersOpenTo`)             | Commandes › Ouverture, `lfc_order_opening`      | les clients ; **jamais l'équipe** (Hugo, 2026-11-23, `ouverture-de-la-boutique.md`)                  |
| ②   | Le premier jour commandable, par clientèle               | `firstServiceDayB2b`, `firstServiceDayB2c` (même contrat)                                    | même écran                                      | les clients ; jamais l'équipe                                                                        |
| ③   | Les exemptions à la fermeture (une société, une adresse) | `order-opening-exemptions.ts`                                                                | même écran                                      | elles ouvrent ① et ② à un client                                                                     |
| ④   | La livraison ouverte aux pros, aux particuliers          | `openToB2b`, `openToB2c` (`delivery-availability.values.ts`, `deliveryOpenTo`)               | Livraison › Zones, `delivery_availability`      | **tout le monde**, équipe comprise (`cart-adjustments.service.ts`, `DeliveryClosedForAudienceError`) |
| ⑤   | Le retrait d'un site, par clientèle, et ses heures       | `pickupAudiences`, `opening` du site (`pickup-audiences.values.ts`, `pickupOpenTo`)          | Sites › un site, `lfc_site_settings`            | tout le monde, équipe comprise (`cart-adjustments.service.ts`)                                       |
| ⑥   | Le jour même : particuliers, pros, pros en ligne aussi   | `sameDayPublicAllowed`, `sameDayProAllowed`, `sameDayProOnline` (`order-cutoff-settings.ts`) | Commandes › Jour même, `lfc_order_settings`     | par porte (`sameDayOpenTo`, `order-cutoffs/domain/same-day-doors.ts`) — voir § 2.2                   |
| ⑦   | Le pro sans crédit sur la vitrine ; la tenue d'un lien   | `sameDayProWithoutCredit`, `shelfHoldMinutes` (même contrat)                                 | même écran                                      | l'équipe qui prend en vitrine au lien ; toute `shelf` au lien                                        |
| ⑧   | Vendre au comptoir sans le stock reçu, par site          | `immediateWithoutStock` (`counter-settings.ts`)                                              | Comptoir › Suivi du stock, `lfc_order_settings` | le Retrait immédiat seulement (`ShelfCircuit.passesWithoutStock`)                                    |

### 2.2 La grille, case par case

`sameDayDoorOf` range toute saisie de l'équipe à la porte `counter`, le
commercial compris. La saisie d'un particulier par l'équipe
(`counter-particular-order-preparation.ts`) est `COUNTER_ENTRY`, **retrait
seulement** (`ensureShopTillPickup`, `shop-till-rules.ts`), fabriquée — elle
n'a pas de vitrine — et passe outre ① ② (décidé par Hugo le 2026-11-23).

| Forme ↓ / Saisie →      | Particulier en ligne                                           | Particulier par l'équipe                    | Pro en ligne                                                         | Pro par le commercial                                                           | Pro au comptoir                                                       |
| ----------------------- | -------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Programmée, retrait     | ① ② ⑤                                                          | ⑤                                           | ① ② ⑤                                                                | ⑤                                                                               | ⑤                                                                     |
| Programmée, livraison   | ① ② ④                                                          | **règle du code** : fermé, sauf offerte (④) | ① ② ④                                                                | ④                                                                               | ④                                                                     |
| Aujourd'hui, sur stock  | ⑥ « particuliers », plan arrêté, créneau public restant, stock | **règle du code** : fermé                   | ⑥ « pros » **et** « pros en ligne », plan arrêté, fenêtre pro, stock | **toujours** (Retrait boutique sur stock), créneau à venir, stock               | **toujours** (Retrait immédiat, `handover_counter:write`), stock ou ⑧ |
| Aujourd'hui, à produire | ⑥ « particuliers », plan pas arrêté, puis l'heure limite       | l'heure limite                              | ⑥ « pros » et « pros en ligne », puis l'heure limite                 | ⑥ « pros » tant que le plan n'est pas arrêté ; l'heure limite dans tous les cas | idem                                                                  |

Sources : `ShelfCircuit.decide` et `refusalFor`
(`orders/application/services/shelf-circuit.service.ts`), `OrderPlanGate.ensureNotTooSoon`,
`OrderDrafting.ensureDayOpen`, `ensureShelfSlotAhead`, `ensureShopTillPickup`.

### 2.3 Ce que l'équipe peut faire : des droits, pas des réglages

| Geste                                                         | Droit (`staff-access.ts`)    |
| ------------------------------------------------------------- | ---------------------------- |
| Commander pour un client, pro ou particulier noté au comptoir | `b2b_place_order:write`      |
| Offrir une commande                                           | `b2b_offer_order:write`      |
| Le Retrait immédiat, au comptoir                              | `handover_counter:write`     |
| Commander au compte sur un compte ouvert au comptoir          | `b2b_counter_accounts:write` |
| Passer outre la limite d'un produit                           | `lfc_product_limit_override` |
| Accorder une dérogation à l'heure limite                      | `b2b_order_waivers`          |

Ils s'accordent à l'écran des rôles (`/admin/staff-roles`) ; aucune migration
ne les donne (`lint:no-role-grants-in-migrations`).

### 2.4 Ce que le code décide seul

- **Le règlement par saisie** : le particulier paie en ligne par carte ; le
  pro selon son compte ; l'équipe au compte, par lien ou offert ; le comptoir
  au compte seulement (`ensureCounterSettlement`, E4) ; le particulier noté au
  comptoir à la caisse de la boutique (`shop_till`,
  `commande-particulier-reglee-en-boutique.md`).
- **Le particulier noté par l'équipe ne se livre pas** (`ensureShopTillPickup`)
  et ne se prend pas sur la vitrine — **sauf la commande offerte** : elle se
  livre à une adresse dictée, et la livraison y est jugée pour les
  particuliers (④, code postal desservi ;
  `offered-particular-order-preparation.ts`, `la-commande-offerte.md`).
- **L'heure limite et ses dérogations** valent pour tout le monde, équipe
  comprise ([`le-verdict-de-l-heure-limite.md`](../../limites-de-commande/le-verdict-de-l-heure-limite.md)) ;
  elles disent « jusqu'à quand », pas « qui ».

### 2.5 Les autres façons de commander

La grille ne connaît d'abord que la commande saisie à l'unité. Quatre autres
chemins passent une commande ; chacun est rangé là où il répond à la question
« qui, et sous quelle forme » :

| Chemin                                | Ce qu'il est, ouvert le 2026-11-29                                                                                                                                                                                                                                                                                                            | Sa place dans la page                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Panier récurrent**, chaque échéance | Passée « sans personne devant l'écran » comme si l'acheteur la passait : porte de la boutique, ① et ② (`ensureOpenFor`, `ensureServiceDayFor`), au compte, **aucune dérogation** (`RECURRING_OCCURRENCE_POLICY`) ; un payeur public n'en a pas ; une société seulement (`unattended-order-placement.ts`, `recurring-occurrence-placement.ts`) | **une ligne de plus**, sous la colonne « Pro en ligne » seulement ; les autres cases disent « — »       |
| **Commande offerte**                  | Une saisie de l'équipe sous `b2b_offer_order:write`, au pro (même prospect, servi au prix particulier) comme au particulier — qui peut alors être **livré** (`la-commande-offerte.md`, `offered-particular-order-preparation.ts`)                                                                                                             | un **règlement**, pas une forme : la case « particulier par l'équipe × livraison » dit « sauf offerte » |
| **Reliquat transformé**               | Une saisie de l'équipe, pro ou particulier, au prix de l'origine rejoué, port offert, sans surtaxe de retard ; la dérogation d'heure limite se dépense (`backorder-placement.ts`, `backorderPolicyOf`)                                                                                                                                        | la **case de l'équipe** ; une ligne dans « Les règles du code »                                         |
| **Restaurant maison**                 | Un client marqué « maison » commande par tous les chemins, et chaque commande naît offerte, de nature `in_house` (`restaurants-maison.md`)                                                                                                                                                                                                    | un **fait du client** : « Voir pour un client » le dit (§ 3.7)                                          |

La **colonne du planificateur** partage la passation sans personne devant
l'écran (`UnattendedOrderPlacement`) ; ce qu'elle ouvre n'est pas ouvert ici
et sera lu au bâti de C2 avant de lui donner une place.

## 3. La page

### 3.1 Où, et sous quel droit

- **`/reglages/commandes/qui-commande`**, première vue de la section
  Commandes : `/reglages/commandes` y mène au lieu de l'heure limite
  (`reglages.routes.ts`).
- **Lisible avec l'un des droits de lecture** des blocs qu'elle montre
  (`lfc_order_opening`, `lfc_order_settings`, `delivery_availability`,
  `lfc_site_settings`) ; chaque bloc ne s'affiche qu'à qui a le sien, et ne se
  règle qu'à qui a son `:write`. Une case de la grille dont un réglage n'a pas
  pu être lu dit « non lu » — jamais « fermé » (« le vide qui ment »,
  CLAUDE.md du back-office).
- L'entrée au menu se pose **deux fois**, au rail et aux tuiles (dette connue
  du back-office).

### 3.2 Le point, en tête

⑤ et ⑧ changent d'un point à l'autre. Un choix en tête de page — **« Tous les
points »** par défaut, puis un point par bouton — donne à la grille une réponse
nette : pour un point, la case est ouverte ou fermée ; pour tous, elle dit
« 2 points sur 3 » en condition et nomme celui qui manque.

### 3.3 La grille

Cinq colonnes (§ 1), cinq lignes : les quatre formes, et le panier
récurrent, qui n'a de case que sous « Pro en ligne » (§ 2.5). Chaque case :

- un état — **ouvert**, **fermé**, **sous condition** (le stock reçu, le
  créneau restant, une partie des points), ou **règle du code** (fermé, et
  rien ne se règle) ;
- les numéros des réglages qui en décident, cliquables vers leur
  interrupteur ;
- une phrase, au clic : « Fermé : la livraison n'est pas proposée aux
  particuliers (④). »

La grille est calculée par **`orderingGridOf`**, une fonction pure de
`@lfd/contracts`, à partir des réglages lus. Elle appelle `ordersOpenTo`,
`deliveryOpenTo`, `pickupOpenTo` et `sameDayOpenTo`, que la passation appelle
aussi. Pour cela, **`sameDayOpenTo` et `sameDayDoorOf` déménagent** de
`apps/lfd-api/src/lafoliecoffee/order-cutoffs/domain/same-day-doors.ts` vers
`@lfd/contracts` (sans zod, dans un module `*.values.ts` : la page ne doit pas
embarquer zod pour une fonction). L'API les importe de là ; leurs tests
suivent.

⚠️ **Ce que la grille garantit, et ce qu'elle ne garantit pas.** Les
**prédicats** sont partagés : une case ne peut pas lire ④ autrement que la
passation. **L'assemblage** — quels prédicats s'appliquent à quelle case, et
les règles du code qui ne sont pas des réglages (`ensureShopTillPickup`, la
vitrine toujours ouverte à l'équipe) — est écrit une seconde fois dans
`orderingGridOf`, et peut dériver de la passation. Ce qui le tient : la table
de cas de C2, qui ferme chaque réglage tour à tour, et l'e2e de C3, qui joue
contre le vrai serveur une case de chaque état. Une case que le serveur refuse
alors que la grille la dit ouverte est un bug de la grille, pas une
tolérance.

Ce que la grille ne sait pas — le stock du jour, le créneau restant à l'heure
où le client commande — elle le dit en condition, sans le calculer.

### 3.4 Les interrupteurs : ici, et nulle part ailleurs

**Un interrupteur vit à un seul endroit.** Le garder sur sa page actuelle et
l'ajouter ici ne ferait pas diverger la donnée (même route), mais ferait
revenir la question que la page veut éteindre : « où je règle ça ? ». Les
interrupteurs simples **déménagent** sur la page centrale ; les pages
actuelles gardent le détail, qui n'a pas sa place dans une grille.

| Bloc      | Ce qui vient ici                                                              | Ce qui reste sur sa page                                                | Route existante                           |
| --------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------- |
| Ouverture | ① les deux cases, ② les deux dates                                            | ③ les exemptions (liste, ajout, retrait)                                | celle de `order-opening.service.ts`       |
| Livraison | ④ les deux cases                                                              | les zones et les frais                                                  | celle de la page des zones                |
| Jour même | ⑥ les trois cases, ⑦ le pro sans crédit et la tenue                           | rien : la page Jour même disparaît du menu                              | `PATCH /admin/order-cutoff-settings`      |
| Par point | un tableau point × (retrait pros, retrait particuliers, ⑧) ; ⑤ **en lecture** | ⑤ (avec les rôles du site), les heures, les créneaux, le suivi du stock | ⑧ : `PUT /admin/counter-settings/:siteId` |

⑤ ne déménage pas : les clientèles d'un retrait s'enregistrent avec **tous
les rôles du site** (`PUT /admin/sites/:id/roles`, `siteRolesPayloadSchema`) ;
les régler d'ici obligerait à renvoyer le formulaire entier du site depuis
une autre page. La page les montre et renvoie au site (décidé au bâti, le
2026-11-29).

Chaque page de détail garde, à la place de l'interrupteur parti, une ligne
qui en dit l'état et renvoie ici (« Livraison aux particuliers : fermée —
régler dans Qui commande »). Le détail sans l'état serait un écran qui ment
par omission.

### 3.5 L'équipe

Un tableau **rôle × geste** (§ 2.3), en lecture, lu sur les rôles ; le lien
« Modifier dans Rôles ». Affiché seulement à qui lit les rôles du staff.

### 3.6 Les règles du code

Un encadré, en lecture : le règlement par saisie (§ 2.4), le particulier
noté par l'équipe en retrait seulement sauf offerte, le panier récurrent
sans dérogation, le reliquat au prix d'origine et port offert (§ 2.5), et
l'heure limite du moment (« la veille, 23 h, rattrapage 1 h »), avec le lien
vers sa page. Rien ne s'y règle : ce sont des décisions, pas des réglages.

### 3.7 Voir pour un client

La grille répond « qui peut commander quoi, en principe ». La question qu'on
pose au téléphone est autre : « **pourquoi ce client ne peut pas** ? ». Un
champ en tête de page, à côté du point, choisit une société, un sous-compte
ou un particulier ; la grille se recalcule **pour lui**, case par case, avec
sa raison, et un encadré dit ce qui ne vaut que pour lui.

Ce qui ne vaut que pour un client, et que la grille générale ne peut pas
dire :

| Fait du client                        | Ce qu'il change                                                                                     | Où il vit                                  |
| ------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| une **exemption** (③)                 | ouvre ① et ② à ce client                                                                            | `order-opening-exemptions.ts`              |
| le **crédit** (`grantedTerms`)        | au compte ou par lien ; la vitrine tenue au lien (⑦)                                                | la société (`account`)                     |
| un **payeur public**                  | pas de panier récurrent                                                                             | `UnattendedOrderPlacement.buyerRefusal`    |
| la **nature maison**                  | chaque commande naît offerte, `in_house`                                                            | `payer_in_house` (`restaurants-maison.md`) |
| la **carte du site** d'un sous-compte | **quoi**, pas **sous quelle forme** : une ligne qui la résume (« tout sauf Pâtisserie »)            | `carte-des-sites.md`, `isOrderable`        |
| ses **adresses de livraison**         | la livraison ouverte à la clientèle, mais ce code postal desservi ou non                            | `CartAdjustments.deliveryRoute`            |
| le **statut** de la société           | sa clientèle : pro si active, suspendue ou en attente ; particulier si close ou ouverte au comptoir | `audienceOf`, `CustomerAudiences`          |

**« Combien » à côté de « qui ».** Le minimum d'achat et les limites de
produit ne ferment aucune case (Q4) ; mais l'encadré du client les nomme, avec
leur renvoi : ce sont eux qui bloquent un panier au téléphone.

**Les faits sont au serveur, l'assemblage reste unique.** Ces faits vivent
dans `account` et l'ouverture ; les recopier dans le front ferait une seconde
passation. `GetClientOrderingFactsQuery` (`GET
/admin/ordering-grid/companies/:companyId` et `/particulars/:userId`, sous
`b2b_companies` en lecture, le droit de la fiche client) rend
`ClientOrderingFactsView`, chaque fait tiré de la garde qui le juge à la
passation : `OrderIntake.standingFor` (clientèle, ouverture, exemptions,
premier jour — il accepte une société sans acheteur, que seule une exemption
de la société couvre), `OrderGuardReader` (statut, payeur public, règlement
au compte), `InHousePayerReader`, `SubAccountMenuReader`. Le `client` de la
vue entre tel quel dans `orderingGridOf` : la grille garde son seul
assemblage, et une exemption y ouvre, un payeur public y ferme le panier
récurrent. Elle n'écrit rien (CQRS).

**Pas encore dans l'encadré** (2026-11-29) : les adresses de livraison
desservies, le minimum d'achat et les limites de produit. Chacun demande une
lecture publiée par son propriétaire (le carnet d'adresses du compte, les
zones, le catalogue) ; aucune n'existe sous une forme qu'on puisse composer
sans recopier une règle.

### 3.8 La maquette

[`maquettes/qui-commande.html`](maquettes/qui-commande.html) montre la page
entière : le point, « Voir pour un client » (deux clients d'exemple), la
grille et ses cinq lignes, les interrupteurs, l'équipe et les règles du
code. Les cases y sont inventées pour montrer chaque état ; la page bâtie
est en fold et suit les conventions du back-office.

## 4. Ce que la carte révèle — à trancher, pas à corriger en douce

1. **Pour l'équipe, ⑥ « pros » ne garde qu'une forme que l'heure limite ferme
   déjà.** Il ne s'applique plus qu'à la commande programmée du jour par
   l'équipe, que l'heure limite refuse dès qu'elle est passée — toute la
   journée avec une limite « la veille ». La case le dira : « ouvert par ⑥,
   fermé par l'heure limite ». Simplifier ⑥ est une autre décision.
2. **`same_day_allowed` est une colonne morte** (Hugo, 2026-11-02) : la page
   ne la montre pas.
3. **`ouverture-de-la-boutique.md` se contredit** : son en-tête dit l'équipe
   soumise au premier jour commandable « depuis le 2026-11-03 », son § plus
   bas qu'elle ne l'est jamais « depuis le 2026-11-23 ». Le code suit la
   seconde ; la phrase de l'en-tête est à corriger (lot C8).
4. **L'index donne `plan-premier-jour-commandable.md` pour 📝 doc-first**,
   alors que les colonnes et la passation existent
   (`first_service_day_b2b`, `order-opening/domain/order-admission.ts`). À
   remettre d'aplomb dans le même lot.
5. **La commande du jour à produire d'un particulier noté par l'équipe suit
   ⑥ « pros »** : `OrderDrafting.ensureDayOpen` prend la porte
   `sameDayDoorOf(companyId, byStaff)`, et toute saisie de l'équipe est
   `counter`, société ou non (`order-drafting.service.ts`, ouvert le
   2026-11-29). Couper « pros » ferme donc aussi ce particulier-là ; la grille
   le dit. Le corriger serait une décision sur ⑥, pas une correction de la
   page.

## 5. Les lots

| Lot    | Contenu                                                                                                                                       | Tests                                                                                                                                                                                                                                   |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **C1** | `sameDayOpenTo` et `sameDayDoorOf` dans `@lfd/contracts` ; l'API les importe de là                                                            | les tests existants suivent, inchangés ; `pnpm test` à la racine (`packages/` bouge)                                                                                                                                                    |
| **C2** | `orderingGridOf` : la grille, pure, cinq colonnes, avec ses raisons, pour un point ou pour tous                                               | une table de cas : chaque réglage fermé tour à tour, et la case qu'il ferme ; chaque ligne du § 2.2 ; les règles du code, l'exception de l'offerte comprise ; la ligne du panier récurrent ; un réglage « non lu » ; « 2 points sur 3 » |
| **C3** | la page en lecture : le point, la grille, l'équipe, les règles du code ; la route, les droits, le menu (deux fois)                            | specs de la page (chaque bloc absent sans son droit, « non lu » sur un échec) ; un e2e qui joue une case de chaque état contre le serveur ; ESLint, build AOT                                                                           |
| **C4** | les interrupteurs sur la page, par les services existants                                                                                     | specs : un geste appelle la route existante, la grille se recalcule, un refus du serveur s'affiche sans rien appliquer                                                                                                                  |
| **C5** | les interrupteurs quittent leurs pages : une ligne d'état et un renvoi à leur place ; la page Jour même sort du menu, son adresse renvoie ici | specs des pages allégées : plus d'interrupteur, l'état lu et le renvoi ; un ancien lien vers Jour même aboutit ici                                                                                                                      |
| **C6** | `GetOrderingGridForClientQuery` et sa route : les écarts d'un client à la grille, et les faits de l'encadré (§ 3.7)                           | unitaire du handler, ports doublés : chaque fait du § 3.7 tour à tour ; e2e : une société exemptée, un sous-compte à carte, un particulier hors zone, le mur (un staff sans le droit de la fiche client est refusé)                     |
| **C7** | « Voir pour un client » sur la page : le champ, la grille recalculée, l'encadré                                                               | specs : le choix d'un client applique les écarts, l'effacer rend la grille générale, un échec de la lecture dit « non lu »                                                                                                              |
| **C8** | docs : la page dans `ouverture-de-la-boutique.md`, `jour-meme-sur-stock.md` § 10 ; les deux corrections du § 4                                | `pnpm gate doc-references`, `doc-orphans`, `mermaid`                                                                                                                                                                                    |

Deux lots touchent le serveur : C1, qui déplace une fonction sans la changer,
et C6, une lecture qui n'écrit rien. C4 précède C5 : un interrupteur n'est
retiré de sa page qu'une fois réglable ici. C6 et C7 viennent après C3 : la
page générale est utile seule, « pour un client » s'y ajoute.

## 6. Questions à Hugo — chacune avec ce que le plan fait sans réponse

| #      | Question                                                                                                               | Sans réponse, le plan fait                                                                                             |
| ------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Q1** | La grille montre-t-elle « aujourd'hui, à produire », que l'heure limite ferme presque toujours ?                       | oui : une ligne fermée qui dit pourquoi vaut mieux qu'une forme qu'on cherche sans la trouver                          |
| **Q2** | Les interrupteurs quittent-ils leurs pages actuelles ?                                                                 | oui (§ 3.4) : un interrupteur, un endroit ; les pages gardent le détail et une ligne d'état qui renvoie ici            |
| **Q3** | Le règlement par saisie doit-il devenir un réglage (ex. : le lien de paiement au comptoir) ?                           | non : il reste une règle du code, affichée en lecture                                                                  |
| **Q4** | L'heure limite et les limites de produit ont-elles leur place dans la grille, ou seulement en renvoi ?                 | en renvoi : elles disent « jusqu'à quand » ; les mettre dans la grille la ferait dépendre de l'heure et du panier      |
| **Q5** | Un réglage « par audience » de la saisie de l'équipe (ex. : le commercial n'offre pas la livraison aux particuliers) ? | non : l'équipe suit les clients sur ④ et ⑤, passe outre ① ② ; un réglage propre à l'équipe serait un passe-droit       |
| **Q6** | Le panier récurrent a-t-il sa ligne dans la grille, ou seulement une mention dans les règles du code ?                 | sa ligne, sous « Pro en ligne » seulement : c'est une façon de commander qu'on règle par ①, ②, ④ et ⑤                  |
| **Q7** | « Voir pour un client » se cherche-t-il aussi par adresse de livraison (un prospect sans compte) ?                     | non : une société, un sous-compte ou un particulier existant ; une adresse seule n'a ni exemption, ni crédit, ni carte |

## 7. Écarts du bâti (2026-11-29)

- **⑤ reste sur la page du site** (§ 3.4) : les clientèles d'un retrait
  s'enregistrent avec tous les rôles du site. La page « Qui commande » les
  montre et renvoie au site.
- **Les numéros d'une case ne sont pas des liens** vers leur interrupteur
  (§ 3.3) : un clic sur la case dit pourquoi, sans ancre vers la carte.
- **La carte du jour même lit son réglage elle-même** : avec la lecture de la
  page, deux `GET /admin/order-cutoff-settings` à l'ouverture. Elle émet
  `saved` pour que la grille se recalcule.
- **L'e2e de l'accord grille ↔ passation** vit dans
  `apps/lfd-api/test/ordering-grid.e2e-spec.ts` avec celui de C6, et ne joue
  qu'une case (la livraison fermée aux pros) contre le serveur ; la table de
  cas de `orderingGridOf` tient les autres.
- **« Un particulier » demande plus de droits que « Une société »** : la
  recherche des particuliers est celle du comptoir (`b2b_counter`, et
  `b2b_place_order:write`), quand la lecture d'un client demande
  `b2b_companies` en lecture. Sans les premiers, on ne voit que pour une
  société.
- **Pas de sélecteur de société réutilisable** : celui de « Voir pour un
  client » recompose la recherche du panneau d'exemption
  (`AdminCompaniesService`, `matchesCompanySearch`). Le sélecteur de
  particulier du comptoir gagne deux entrées (`allowCreate`, `chooseVerb`),
  sans rien changer par défaut.
- **L'encadré ne lit pas encore** les adresses desservies, le minimum
  d'achat ni les limites de produit (§ 3.7), et le dit à l'écran.
- **`fold-data-table` parle anglais** dans ses textes d'interface : l'app ne
  fournit pas `provideFoldDataTableLabels`, pour aucun de ses tableaux.
