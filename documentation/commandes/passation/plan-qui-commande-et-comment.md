# Plan — une page « Qui commande, et comment »

> **Statut : 📝 plan, 2026-11-29. Rien n'est bâti.**
>
> Demande de Hugo, 2026-11-29 : « un plan pour centraliser en une page les
> réglages de quelle audience et staff peuvent commander sous quelle forme,
> commence le plan par un schéma ». La commande à produire pour aujourd'hui
> par l'équipe est écartée le même jour (« on va pas faire ça »).
>
> **Pas de `vitruve`** (CLAUDE.md § 9 bis) : la page lit et règle des
> réglages qui existent, sous leurs droits et leurs routes ; aucune règle de
> passation ne change, aucune migration, ni prix ni permission déplacée.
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
    P2["Pro en ligne"]
    P3["Commercial<br/>(saisie de l'équipe)"]
    P4["Comptoir<br/>(saisie au point)"]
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
  P2 --> F1 & F2 & F3 & F4
  P3 --> F1 & F2 & F3
  P4 --> F1 & F2 & F3
  E1 -.->|"clients seulement"| P1 & P2
  E2 -.-> F2
  E3 -.-> F1 & F3
  E4 -.-> F3 & F4
  E5 -.->|"comptoir seulement"| F3
  E6 -.-> P3 & P4
```

**Demain** : une page, `Réglages › Commandes › Qui commande`, qui répond à la
question d'un coup d'œil — une grille **porte × forme** — et règle sur place
les interrupteurs simples. Chaque réglage reste dans sa table, sous son droit
et sa route : la page **compose**, elle ne possède rien.

```mermaid
flowchart TB
  subgraph page["Réglages › Commandes › Qui commande"]
    G["La grille<br/>4 portes × 4 formes<br/>chaque case : ouvert, fermé, ou sous condition,<br/>et le réglage qui en décide"]
    I["Les interrupteurs<br/>① ② ④ ⑥ ⑦ réglés sur place<br/>⑤ ⑧ par point, en tableau"]
    T["L'équipe<br/>quels rôles passent, offrent,<br/>remettent au comptoir, dérogent"]
    R["Les règles du code<br/>le règlement par porte, l'heure limite<br/>en lecture, avec leur renvoi"]
  end
  S1[("order_opening<br/>order_opening_exemption")] --> G
  S2[("delivery availability")] --> G
  S3[("sites : pickupAudiences, heures")] --> G
  S4[("order_cutoff_settings : jour même")] --> G
  S5[("counter_stock_setting")] --> G
  S6[("rôles du staff")] --> T
  F["orderingGridOf<br/>une fonction pure de @lfd/contracts,<br/>les prédicats mêmes de la passation"] --- G
  I -->|"routes existantes,<br/>droits existants"| S1 & S2 & S4 & S5
```

## 1. En deux mots

La question « qui peut commander quoi » a quatre portes (le particulier en
ligne, le pro en ligne, le commercial, le comptoir) et quatre formes
(programmée en retrait, programmée en livraison, aujourd'hui sur la vitrine,
aujourd'hui à produire). La réponse est éparpillée : l'ouverture d'un côté,
la livraison de l'autre, le retrait sur chaque site, le jour même sur sa page,
le comptoir sur la sienne, et ce que l'équipe peut faire dans les rôles. Une
partie de la réponse n'est même pas un réglage : le code décide seul que le
comptoir ne règle qu'au compte, ou que l'équipe passe outre l'ouverture.

La page ne change aucune règle. Elle **montre** la grille que les règles
produisent, en la calculant avec **les mêmes fonctions** que la passation —
elle ne peut donc pas dire « ouvert » d'une case que le serveur refuse — et
elle **règle** ce qui se règle d'un clic.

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

### 2.2 Le jour même, porte par porte

`sameDayDoorOf` range toute saisie de l'équipe à la porte `counter`, le
commercial compris. Ce que ⑥ ouvre, et ce qui reste fermé malgré lui :

| Porte                | Aujourd'hui, sur stock                                                            | Aujourd'hui, à produire                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Particulier en ligne | si ⑥ « particuliers », plan du jour arrêté, créneau public restant, stock         | si ⑥ « particuliers », plan pas encore arrêté — puis l'heure limite du jour, fermée dès qu'elle est passée                 |
| Pro en ligne         | si ⑥ « pros » **et** « pros en ligne », plan arrêté, fenêtre pro non finie, stock | même règle que le particulier, sous ⑥ « pros » et « pros en ligne »                                                        |
| Commercial           | **toujours** (« Retrait boutique sur stock »), créneau à venir, stock             | ⑥ « pros » tant que le plan n'est pas arrêté, l'équipe reçue hors plan ensuite ; l'heure limite la ferme dans les deux cas |
| Comptoir             | **toujours** (« Retrait immédiat », droit `handover_counter:write`), stock ou ⑧   | idem                                                                                                                       |

Sources : `ShelfCircuit.decide` et `refusalFor`
(`orders/application/services/shelf-circuit.service.ts`), `OrderPlanGate.ensureNotTooSoon`,
`OrderDrafting.ensureDayOpen`, `ensureShelfSlotAhead`.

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

- **Le règlement par porte** : le particulier paie en ligne par carte ; le pro
  selon son compte ; l'équipe au compte, par lien ou offert ; le comptoir au
  compte seulement (`ensureCounterSettlement`, E4) ; le particulier noté au
  comptoir à la caisse de la boutique (`shop_till`,
  `commande-particulier-reglee-en-boutique.md`).
- **L'heure limite et ses dérogations** valent pour tout le monde, équipe
  comprise ([`le-verdict-de-l-heure-limite.md`](../../limites-de-commande/le-verdict-de-l-heure-limite.md)) ;
  elles disent « jusqu'à quand », pas « qui ».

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

### 3.2 La grille

Quatre colonnes (les portes), quatre lignes (les formes). Chaque case :

- un état — **ouvert**, **fermé**, ou **sous condition** (la livraison
  ouverte mais aucun site pour cette clientèle, la vitrine ouverte mais aucun
  réassort reçu…) ;
- les numéros des réglages qui en décident, cliquables vers leur bloc ;
- une phrase : « Fermé : la livraison n'est pas proposée aux particuliers
  (④). »

La grille est calculée par **`orderingGridOf`**, une fonction pure de
`@lfd/contracts`, à partir des réglages lus. Elle n'a pas de règle à elle :
elle appelle `ordersOpenTo`, `deliveryOpenTo`, `pickupOpenTo` et
`sameDayOpenTo`, que la passation appelle aussi. Pour cela, **`sameDayOpenTo`
et `sameDayDoorOf` déménagent** de `apps/lfd-api/src/lafoliecoffee/order-cutoffs/domain/same-day-doors.ts`
vers `@lfd/contracts` (sans zod, dans un module `*.values.ts` : la page ne doit
pas embarquer zod pour une fonction). L'API les importe de là ; leurs tests
suivent.

Ce que la grille ne sait pas — le stock du jour, le créneau restant à l'heure
où le client commande — elle le dit en condition, sans le calculer.

### 3.3 Les interrupteurs, sur place

| Bloc      | Ce qu'on règle sur place                                              | Route existante                                              |
| --------- | --------------------------------------------------------------------- | ------------------------------------------------------------ |
| Ouverture | ① les deux cases, ② les deux dates ; ③ en lecture, lien vers sa liste | celle de `order-opening.service.ts`                          |
| Livraison | ④ les deux cases ; les zones et les frais restent sur leur page       | celle de la page des zones                                   |
| Jour même | ⑥ les trois cases, ⑦ le pro sans crédit et la tenue                   | `PATCH /admin/order-cutoff-settings`                         |
| Par point | un tableau site × (retrait pros, retrait particuliers, ⑧)             | ⑧ : `PUT /admin/counter-settings/:siteId` ; ⑤ : lien au site |

Les pages actuelles (Ouverture, Jour même, Zones, Comptoir, Sites) restent :
elles portent le détail (exemptions, zones, frais, heures, créneaux). La page
centrale règle les interrupteurs et renvoie au détail (Q2).

### 3.4 L'équipe

Un tableau **rôle × geste** (§ 2.3), en lecture, lu sur les rôles ; le lien
« Modifier dans Rôles ». Affiché seulement à qui lit les rôles du staff.

### 3.5 Les règles du code

Un encadré, en lecture : le règlement par porte (§ 2.4) et l'heure limite du
moment (« la veille, 23 h, rattrapage 1 h »), avec le lien vers sa page. Rien
ne s'y règle : ce sont des décisions, pas des réglages.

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
   seconde ; la phrase de l’en-tête est à corriger (lot C5).
4. **L'index donne `plan-premier-jour-commandable.md` pour 📝 doc-first**,
   alors que les colonnes et la passation existent
   (`first_service_day_b2b`, `order-opening/domain/order-admission.ts`). À
   remettre d'aplomb dans le même lot.

## 5. Les lots

| Lot    | Contenu                                                                                                             | Tests                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **C1** | `sameDayOpenTo` et `sameDayDoorOf` dans `@lfd/contracts` ; l'API les importe de là                                  | les tests existants suivent, inchangés ; `pnpm test` à la racine (`packages/` bouge)                                             |
| **C2** | `orderingGridOf` : la grille, pure, avec ses raisons                                                                | une table de cas : chaque réglage fermé tour à tour, et la case qu'il ferme ; les quatre lignes du § 2.2 ; un réglage « non lu » |
| **C3** | la page en lecture : la grille, les blocs, l'équipe, les règles du code ; la route, les droits, le menu (deux fois) | specs de la page (chaque bloc absent sans son droit, « non lu » sur un échec) ; ESLint, build AOT                                |
| **C4** | les interrupteurs sur place, par les services existants                                                             | specs : un geste appelle la route existante, la grille se recalcule, un refus du serveur s'affiche sans rien appliquer           |
| **C5** | docs : la page dans `ouverture-de-la-boutique.md`, `jour-meme-sur-stock.md` § 10 ; les deux corrections du § 4      | `pnpm gate doc-references`, `doc-orphans`, `mermaid`                                                                             |

Aucun lot ne touche le serveur hors C1, qui déplace une fonction sans la
changer.

## 6. Questions à Hugo — chacune avec ce que le plan fait sans réponse

| #      | Question                                                                                                               | Sans réponse, le plan fait                                                                                        |
| ------ | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Q1** | La grille montre-t-elle « aujourd'hui, à produire », que l'heure limite ferme presque toujours ?                       | oui : une ligne fermée qui dit pourquoi vaut mieux qu'une forme qu'on cherche sans la trouver                     |
| **Q2** | Les pages actuelles restent-elles, ou leurs interrupteurs n'existent-ils plus qu'ici ?                                 | elles restent, la page centrale y renvoie ; les fondre est un second temps, une fois la page éprouvée             |
| **Q3** | Le règlement par porte doit-il devenir un réglage (ex. : le lien de paiement au comptoir) ?                            | non : il reste une règle du code, affichée en lecture                                                             |
| **Q4** | L'heure limite et les limites de produit ont-elles leur place dans la grille, ou seulement en renvoi ?                 | en renvoi : elles disent « jusqu'à quand » ; les mettre dans la grille la ferait dépendre de l'heure et du panier |
| **Q5** | Un réglage « par audience » de la saisie de l'équipe (ex. : le commercial n'offre pas la livraison aux particuliers) ? | non : l'équipe suit les clients sur ④ et ⑤, passe outre ① ② ; un réglage propre à l'équipe serait un passe-droit  |
