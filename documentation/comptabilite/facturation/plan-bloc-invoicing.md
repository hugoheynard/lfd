# Plan — le bloc `invoicing` : la facture sort de l'application

> 🧭 **Rattaché à la [carte cible](carte-cible-facturation.md)**, qui prime
> sur ce plan là où ils divergent (§ 4 de la carte).

> 📝 **Plan à valider par Hugo** (écrit le 2026-12-02). Aucune ligne n'est
> bâtie. Il déplace une frontière, touche l'argent et porte des migrations :
> il passe par `vitruve` avant Hugo (CLAUDE.md, § 9 bis).
>
> Demande de Hugo le 2026-12-02 : rendre la facturation générique, dans un
> contexte où **plusieurs applications** vendent, l'entité émettrice étant
> **choisie**. La facture libre
> ([`plan-facture-libre.md`](plan-facture-libre.md)) est le premier client du
> bloc ; ce plan-ci est son préalable.

> **v2.1 après deux contradictions de `vitruve`** (même jour) — le § 7.9
> prime sur le § 7, qui prime sur les §§ 2 et 3.
> Bâti sur la branche `feat/invoicing` (Hugo, 2026-12-02 : « pas de bouts
> d'update en production ») ; rien ne part sur `dev` avant que la branche
> entière soit verte.

# Partie 1 — En simple

Aujourd'hui la facture appartient à l'application La Folie Coffee
(`src/lafoliecoffee/accounting/`), et elle « sait » ce qu'est une commande.
Demain, d'autres applications vendront — les événements, les restaurants,
une autre enseigne — et la loi impose **une seule suite de numéros sans trou
par entité émettrice**, quelle que soit l'application qui vend. Une facture
par application est donc exclue ; une facture qui passerait par La Folie
Coffee aussi (la matrice des blocs l'interdit).

La réponse est celle de `payment` et de `mail` : un **bloc sans métier
propre**, qui émet des factures pour qui le lui demande.

```mermaid
flowchart LR
  LFC["La Folie Coffee<br/>facture du mois, facture carte, avoirs"] -->|demande| INV
  STAFF["Le staff<br/>facture libre, devis"] -->|demande| INV
  EV["Demain : événements,<br/>autres applications"] -->|demande| INV
  INV["invoicing<br/>entités, numéros, facture, avoir,<br/>PDF, Factur-X, règlement déclaré"]
  INV -->|faits| LFC
  INV -->|sujet « invoice »| PAY["payment<br/>virement, lien"]
```

- **Une application ne fabrique plus une facture : elle en demande une.**
  Elle donne l'entité, l'acheteur, les lignes déjà chiffrées, les dates de
  livraison, les références qu'elle veut voir citées, le moyen de paiement.
  Elle reçoit un numéro.
- **Ce qui reste à l'application** : savoir **quoi** facturer et **quand**
  (les bons d'une période, leur pointage, le reliquat, le « soldé »), et ce
  que ses mots veulent dire (livraison offerte, remplacement d'article).
- **Ce qui va au bloc** : ce qui est vrai de **toute** facture — l'entité et
  son compteur, la numérotation, les mentions, la TVA, le moyen, l'avoir, le
  PDF, le Factur-X, le stockage, le règlement déclaré.
- **Rien ne change pour un client** : mêmes numéros, mêmes PDF, mêmes
  e-mails. Le déménagement se prouve par les e2e existantes, inchangées.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-02)

- `src/lafoliecoffee/accounting/` compte ≈ 750 fichiers hors tests
  (`domain/services` 143, `domain/ports` 132, `application/commands` 130,
  `application/queries` 101, `infrastructure` 146, `http` 41). Il mélange
  **trois** sujets : la facture, sa **constitution à partir des bons**, et le
  **prélèvement** (arrêtés, lots, retours, mandats, exports bancaires).
- `domain/entities/invoice.ts` et `invoice.types.ts` sont importés par
  **63** fichiers d'`accounting/` ; `legal-entity.ts` par 6.
- Hors d'`accounting/`, l'application l'importe depuis `reporting/` (export
  des ventes) et `payments/` (mandats, réglages) ; la racine
  (`appBootstrap/*.module.ts`) et `dev/seeding/` le branchent.
- **L'état figé de la facture parle de commandes** (`InvoiceState`,
  `invoice.types.ts`) : `orders: InvoiceOrderReference[]` avec
  `freeDelivery` (libellé en trois langues), `deliveryNoteNumbers`,
  `unsettled`, `notPointed`, `adjustmentPendingSince` ; chaque ligne porte
  `sku`, `priceDiscount`, `substitution`. Les quatre gardes « de bons »
  (`orderDeliveryBlockers`, `orderSettlementBlockers`,
  `orderPointageBlockers`, `orderProposalBlockers`) sont appelées depuis
  `issuableParties` (`invoice-parties.ts:49`).
- **Les tables** (`prisma/schema/public/invoice.prisma`,
  `accounting.prisma`, `invoice-document-download.prisma`) :
  - génériques : `invoice`, `invoice_number_counter` (clé
    `(legal_entity_id, year)`), `invoice_payment_declaration`,
    `invoice_document_download`, `legal_entity` ;
  - propres aux bons : `invoice_order` (clé `(invoice_id, order_id)`, FK
    composite `(invoice_id, invoice_type)` → `invoice`), `invoice_monthly_outcome`,
    `invoice_autopilot_run`, `invoicing_floor`, `card_invoice_outcome`,
    `refund_credit` ;
  - propres au prélèvement : `payment_mandate`, `company_bank_account`,
    `legal_entity_bank_limits`, `billing_statement` (qui embarque le corps
    de la facture, `body: Invoice`, `billing-statement.ts:110`).
- **Le précédent** d'un bloc sans métier qui sert les autres : `payment`
  (sujets opaques `(subject_type, subject_id)`, canal `channels/requests/`,
  canal `channels/subjects/` implémenté par les blocs métier) et `mail`.
- **Le précédent** d'un port implémenté **dans la transaction de
  l'appelant** : `BinDesk` (`packing/channels/delivery/`, CLAUDE.md § 3).

## 2. La frontière

### 2.1 Ce que le bloc possède

```
src/invoicing/
├── numbering/    le compteur de numéros, par émetteur opaque (§ 7.1)
├── invoice/      l'agrégat Invoice (380 / 381), la numérotation, l'émission,
│                 l'avoir, le règlement déclaré, les téléchargements
├── documents/    PDF, Factur-X (XML, XMP, PDF/A-3), stockage, polices
└── channels/
    ├── requests/ ce que les autres blocs appellent (§ 2.3)
    ├── readings/ ce que le bloc sait répondre (§ 2.4)
    └── facts/    ce qu'il publie (§ 2.5)
```

Tables dont il devient **propriétaire** (elles restent dans `public` ;
seul le propriétaire change, la porte `prisma-model-ownership` le tient) :
`invoice`, `invoice_number_counter`, `invoice_payment_declaration`,
`invoice_document_download`, et `invoice_reference` (§ 7.2). `legal_entity`
reste à l'application (§ 7.1).

### 2.2 Ce qui reste à La Folie Coffee

- La **constitution** : le dossier de facturation, les clôtures, la facture
  du mois, la facture carte, l'avoir d'un remboursement, Chorus, le devis de
  période. Ils **composent** une demande et appellent le canal.
- Les **gardes de bons** (livré, soldé, pointé, rattrapage en attente) :
  elles jugent **avant** la demande, dans l'application. Le bloc ne les voit
  plus.
- `invoice_order` et les issues (`invoice_monthly_outcome`,
  `card_invoice_outcome`, `refund_credit`…) : ce sont les **liens** entre
  une facture et ce qui l'a produite. Ils citent la facture par son id,
  comme `payment` cite un sujet.
- Le **prélèvement** en entier. `billing_statement` garde le corps figé de
  la facture qu'il prélève ; il le reçoit du canal, sous le type public du
  bloc.

⚠️ `invoice_order` porte une **clé étrangère** vers `invoice`. Le dépôt n'en
fait traverser aucune entre blocs (CLAUDE.md § 3, la production). Deux
voies, à trancher (Q1) : la garder (même schéma `public`, intégrité
réelle, mais exception à écrire) ou la retirer (règle tenue, intégrité
portée par le canal). Le plan propose de **la garder**, datée, comme
exception écrite : une facture ne se supprime jamais (déclencheur
`invoice_immutable`), le risque que la FK couvre est donc nul, et la
retirer est une migration non additive pour aucun gain.

### 2.3 Le canal des demandes

```ts
abstract class Invoices {
  /** Émet une facture (380). Dans la transaction de l'appelant. */
  abstract issue(request: InvoiceRequest): Promise<IssuedInvoice>;
  /** Émet un avoir (381) sur une facture. Dans la transaction de l'appelant. */
  abstract credit(request: CreditNoteRequest): Promise<IssuedInvoice>;
}
```

`InvoiceRequest` ne connaît **aucune** commande :

| Champ                                                     | Ce que c'est                                                                                              |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `legalEntityId`                                           | l'entité choisie par l'appelant                                                                           |
| `issuer`                                                  | l'application qui demande (`lafoliecoffee`, `staff`…) — une valeur, pour les vues                         |
| `buyer`                                                   | l'acheteur figé, avec sa sorte (`company`, `one_off_business`, `one_off_person`) et un `payerRef` opaque  |
| `lines`                                                   | libellé, référence article facultative, unité, quantité, PU, taux, HT, remise, **note de ligne** (BT-127) |
| `references`                                              | les pièces citées (BT-13 commande, BT-16 bon de livraison) : texte, date de livraison, HT facultatif      |
| `deliveryPeriod`                                          | date ou période de livraison / prestation (BT-72, BG-14)                                                  |
| `notes`                                                   | les notes de facture (BT-22) : ce que l'application veut voir imprimé                                     |
| `paymentMeans`, `dueOn`, `prepayment`, `budgetCommitment` | comme aujourd'hui                                                                                         |

**Ce que deviennent les mots de La Folie Coffee** : la livraison offerte, le
remplacement d'article, la remise ventilée bon par bon se disent aujourd'hui
par des champs dédiés que le PDF et le Factur-X savent lire. Ils deviennent
des **notes** et des **remises** génériques, **composées par l'application**
avec le même texte. Le PDF du bloc imprime des notes ; il ne sait plus ce
qu'est une livraison offerte. Critère d'acceptation : le PDF et le XML d'une
facture du mois émise avant et après la bascule sont identiques à l'octet
près, hors horodatage (test de non-régression sur les spécimens
`document-specimens/`).

Ce qui reste **refusé par le bloc** : les invariants de toute facture —
entité en service et complète, acheteur complet pour sa sorte, numéro de
l'année de l'émission, lignes bien formées, totaux qui se recomposent,
moyen cohérent avec le prépaiement, avoir qui ne dépasse pas la facture.
Avec l'ajout générique « **les HT des références font la base** » quand
l'appelant les fournit (aujourd'hui `assertOrdersPretax`).

### 2.4 Ce que le bloc sait répondre

Des lectures nommées, une par capacité (CLAUDE.md, « Le propriétaire parle
de ce qui est à lui ») — jamais un `InvoiceReadings` fourre-tout :
`InvoiceById`, `InvoicesOfPayer` (« Mes factures »), `UnpaidInvoices`
(rapprochement des virements), `InvoiceRecap` (le récap du mois),
`IssuersInService` (l'entité unique, puis la liste), `InvoiceDocument`
(le PDF stocké). Chacune avec la requête qu'aurait écrite l'appelant. Le
recensement exact des lecteurs actuels (≈ 20 fichiers d'`accounting/`
lisent `invoice.payer_company_id`, plus `reporting/`) est le **lot B0**.

### 2.5 Ce qu'il publie

`invoice.issued`, `invoice.credited`, `invoice.payment_declared`, par la
boîte d'envoi, dans la transaction de l'émission. Abonnés entre blocs :
`@DurableHandler` (porte `durable-cross-block`). Premier abonné : le
`reporting` de La Folie Coffee, s'il lit aujourd'hui la facture en direct.

### 2.6 La matrice

Une ligne et une colonne `invoicing` :

- `invoicing` → `staff` (autorisation), `platform`, `mail` (port),
  `payment` (port : le sujet `"invoice"`, le lien). Rien d'autre.
- `lafoliecoffee` → `invoicing` : **port uniquement**.
- `invoicing` → `lafoliecoffee` : **interdit**. Le bloc ne sait pas qui
  lui demande.
- `payment` : le sujet `"invoice"` est **implémenté par `invoicing`**
  (aujourd'hui par `accounting/`, `INVOICE_PAYMENT_SUBJECT`).

**La porte d'abord** (`lint:context-boundaries`, la carte des blocs) :
armée **avant** le premier fichier déplacé, sinon un dossier neuf n'a
aucune règle.

## 3. Le déménagement

Les lots sont au § 7.8 (v2). La v1 de ce paragraphe donnait `legal_entity`
au bloc dès B2 ; ce n'est plus le cas (§ 7.1).

## 4. Ce qui n'est pas dans ce plan

- Le **prélèvement** reste dans `lafoliecoffee/accounting/` et continue de
  ne prélever que des arrêtés de bons. En faire un moyen générique (un arrêté
  sans bons, ou un prélèvement dans `payment`, cf.
  `payment/le-prelevement-dans-payment.md`) est un chantier à part.
- Le **choix de l'entité** pour la facture du mois : le canal prend
  l'entité en paramètre, La Folie Coffee continue de passer la seule en
  service.
- Un **schéma Postgres** `invoicing` : les tables restent dans `public`
  (aucune migration de déplacement). À rouvrir si le bloc devient une
  application.

## 5. Questions

| #   | Question                                                                                             | Qui  | Défaut du plan           |
| --- | ---------------------------------------------------------------------------------------------------- | ---- | ------------------------ |
| Q1  | La FK `invoice_order` → `invoice` : exception écrite, ou retirée ?                                   | Hugo | gardée, exception datée  |
| Q2  | Le nom du bloc : `invoicing` (« la facturation »)                                                    | Hugo | `invoicing`              |
| Q3  | Le devis de période (payeurs publics) reste-t-il à La Folie Coffee, ou devient-il un devis du bloc ? | Hugo | reste, il range des bons |

## 6. Ce que la contradiction a corrigé dans le § 1

`accounting/` compte **1 070** fichiers hors tests (pas ≈ 750). Hors
`accounting/`, environ 25 fichiers de l'application l'importent (`orders/`,
`account/`, `growth/`, `loyalty/`, `delivery-notes/`, `in-house-recaps/`,
`pricing/`, `reporting/`, `payments/`), et `orders/` lit `invoice_order`.
Le `body` de `billing_statement` est le **dossier simulé**
(`billing-statement.ts:6,110`), pas l'agrégat facture : le prélèvement n'a
rien à recevoir du bloc. Au moins six FK entrent dans `invoice` (lots de
prélèvement, dépôt Chorus, devis de période, issues du mois et carte,
remboursements), et `invoice_order` y entre par la clé composite
`(id, type)`. Une seule version du corps existe (`INVOICE_BODY_VERSION = 1`,
`invoice-json.ts:18`), relue strictement (`invoice.mapper.ts:114`).

## 7. La v2 : comment les cinq bloquants se lèvent

### 7.1 `legal_entity` reste à l'application ; le vendeur entre dans la demande

La v1 donnait l'entité au bloc. Elle porte le prélèvement (ICS, IBAN scellé
et sa bascule, compte en attente, pré-notification, coupure de dépôt,
`first_mandate_issued_at`) et treize modèles de l'application la pointent.
Elle **reste** donc à La Folie Coffee, intacte.

Le bloc n'en a pas besoin : la facture fige **déjà** le vendeur (`seller`,
JSON) au jour de l'émission. La demande le porte, comme l'acheteur :
`InvoiceRequest.seller` = l'instantané que l'application lit sur son entité,
plus un `issuerId` opaque (l'id de l'entité). Le bloc :

- **juge** l'instantané (`sellerBlockers` : complet, en service) — un
  invariant de toute facture ;
- **numérote** : il possède `invoice_number_counter`, clé
  `(issuer_id, year)` ; le préfixe vient de l'instantané, et le gel du
  préfixe dès la première pièce reste une règle de l'entité (application).

Ce que ça laisse : les FK `invoice.legal_entity_id` et
`invoice_number_counter.legal_entity_id` → `legal_entity` traversent la
frontière. Elles restent, **exception écrite** (§ 7.6).

Le jour où une seconde application facture, l'entité deviendra un bloc à
elle (identité, banque, prélèvement) : c'est un déménagement de
l'**entité**, pas de la facture, et ce plan ne le préjuge pas.

### 7.2 Les pièces citées : une table du bloc, structurée

Les bons cités ne sont pas dans le corps : ils vivent dans `invoice_order`
(`invoice.prisma:124-150`), écrits par le même `save`
(`invoice.mapper.ts:91-92`). Le bloc reçoit sa table :

`invoice_reference` (propriétaire `invoicing`) : `invoice_id`, `position`,
`kind` (`order` BT-13 | `despatch_advice` BT-16), `reference`,
`buyer_reference` (la référence du client), `received_on` (BG-14 /
BT-72), `pretax_cents`, `despatch_advice_numbers` (les BL d'une commande).

- La **page de correspondance** (`invoice-pdf-correspondence.ts`) et les
  mentions Factur-X des BL (`facturx-mentions.ts:142`) se rendent depuis
  cette table, à l'identique : ce sont des **pièces citées** au sens
  d'EN 16931, pas des commandes. Le bloc sait ce qu'est une pièce citée ;
  il ne sait pas ce qu'est un bon pointé, soldé ou livré.
- **Migration additive** : création de la table, puis
  `INSERT … SELECT` depuis `invoice_order` pour toutes les pièces émises.
  La ligne `invoice` n'est pas touchée (`invoice_immutable` ne s'y oppose
  pas). Un déclencheur fige `invoice_reference` comme `invoice_order`.
- `invoice_order` **reste** à l'application, inchangé : c'est son lien
  opérationnel « ce bon est facturé » (index unique partiel d'une commande
  par facture 380, lectures de `orders/`). À chaque émission, l'application
  l'écrit, le bloc écrit `invoice_reference`, dans la **même** transaction
  (§ 7.5). Deux tables, deux sens : le lien métier, la pièce imprimée.
- Les gardes de bons (`unsettled`, `notPointed`, `adjustmentPendingSince`)
  ne sont pas des pièces citées : elles restent à l'application, qui juge
  avant de demander. Elles n'étaient pas imprimées.

### 7.3 Les lignes : remise structurée, note figée, et le lecteur v1

- **La remise de prix** (`priceDiscount`) est une **remise de ligne**
  EN 16931 (prix brut BT-148, remise BT-147, `AppliedTradeAllowanceCharge`,
  `facturx-xml.ts:172-189`), pas une note : le bloc la garde, sous un nom
  générique (`grossUnitPriceMillicents`, `allowanceReasons`). C'est déjà
  sa forme ; seuls les noms des promotions deviennent les « raisons ».
- **Le remplacement d'article** : le plafond est aujourd'hui recalculé au
  rendu depuis la ventilation de TVA (`facturx-xml.ts:200-210`,
  `invoice-pdf-lines.ts:127`). En v2, l'application **calcule le texte avant
  la demande** (elle connaît ses lignes et la ventilation se recalcule à
  l'identique : même arithmétique, `@lfd/money`) et le passe en **note de
  ligne** (BT-127) figée. Le bloc imprime une note ; il ne sait plus ce
  qu'est un remplacement.
- **La livraison offerte** : la mention par bon devient une note de pièce
  citée (`invoice_reference.note`), composée par l'application avec le
  même texte et les trois langues résolues à l'émission.
- **`body_version` 2** : le corps générique. **Le lecteur v1 reste dans le
  bloc, pour toujours**, rangé à part (`invoice/legacy-v1/`) : il traduit
  une pièce v1 en v2 à la lecture (remplacement recalculé comme
  aujourd'hui, livraison offerte relue de la copie d'`invoice_order`). C'est
  le prix d'une pièce qui ne se réécrit pas, et il est **assumé** : un
  dossier, figé, qui ne grandit plus.
- **Critère** : une facture émise **après** la bascule, à données égales,
  donne le même PDF et le même XML qu'**avant** (hors horodatage et
  identifiant de document). Mesuré sur les spécimens de
  `document-specimens/` — leur existence et leur couverture sont à vérifier
  au lot B0, et complétées si un cas manque (remplacement, livraison
  offerte, remise ventilée, correspondance sur deux pages).

### 7.4 Le bloc reste sans métier : la facture libre est une source de l'application

La v1 mettait la saisie, l'acheteur ponctuel et le devis dans le bloc, et
« au compte » le faisait lire le mode de facturation de l'application. En
v2 :

- **la facture libre vit dans l'application**, comme la facture du mois :
  `lafoliecoffee/accounting/manual-invoicing/` (saisie, acheteur ponctuel,
  devis libre, réglages, « au compte »). Elle compose une demande et appelle
  le canal. Elle lit le mode du payeur chez elle — aucune flèche
  `invoicing → lafoliecoffee` ;
- le bloc ne connaît que la **sorte** de l'acheteur dans l'instantané
  (`company` | `business` | `person`), pour savoir quels champs exiger, et
  un `payerRef` opaque. Il ne lit aucun annuaire.

### 7.5 La transaction de l'appelant

Le dépôt a une **unité de travail ambiante** (`platform/database/`,
`transaction.store.ts` : un `AsyncLocalStorage` porte le client de
transaction ; `UnitOfWork` l'ouvre et la ferme). Le canal `Invoices`
s'exécute **dans** l'unité de travail de l'appelant, sans en ouvrir une :
son dépôt Prisma vise le client ambiant.

Ordre dans une émission (facture du mois, carte, libre) :

1. l'application ouvre l'unité de travail, verrouille ses bons
   (`invoice-group-under-lock.ts`), juge ses gardes ;
2. elle appelle `Invoices.issue(request)` : le bloc juge, **prend le
   numéro** (verrou de la ligne du compteur), écrit `invoice` et
   `invoice_reference`, met `invoice.issued` en boîte d'envoi ;
3. l'application écrit `invoice_order` et ses issues avec l'id rendu ;
4. validation. Le rendu du PDF et son stockage partent **après**, comme
   aujourd'hui (à vérifier au B0 : où le rendu est appelé), par la file
   d'après validation.

Un échec en 3 annule 2 : ni trou de numéro, ni facture sans ses bons.
Le canal refuse d'être appelé hors d'une unité de travail (une garde
explicite, qui lève une `TechnicalError` nommée).

### 7.6 Les FK qui traversent, comptées

Gardées, **exception écrite et datée** dans la porte
`prisma-model-ownership` et dans le CLAUDE.md : une facture ne se supprime
jamais (`invoice_immutable`), le compteur non plus ; ces FK ne coûtent rien
à tenir et leur retrait serait une migration pour aucun gain.

| De (propriétaire)                                                                            | Vers                               |
| -------------------------------------------------------------------------------------------- | ---------------------------------- |
| `invoice` (bloc)                                                                             | `legal_entity` (app)               |
| `invoice_number_counter` (bloc)                                                              | `legal_entity` (app)               |
| `invoice_order` (app)                                                                        | `invoice` (bloc), clé `(id, type)` |
| lots de prélèvement, Chorus, devis de période, issues du mois et carte, remboursements (app) | `invoice` (bloc)                   |

La liste exacte (nom de contrainte, table) est le **lot B0** ; la porte
compte ces FK et refuse une nouvelle sans entrée.

Conséquence assumée : le bloc ne peut pas renommer `invoice.id` ni changer
le sens de `invoice.type` sans l'application. Ce sont des valeurs écrites,
qui ne changent pas de toute façon.

### 7.7 Les portes

À armer **avant** le premier fichier déplacé (lot B1) : les listes de blocs
en dur de `dev-toolbox/gates/context-boundaries.mjs`,
`prisma-model-ownership.mjs` et `journal-tracked.mjs`. À repointer au fil
des lots : les chemins `lafoliecoffee/accounting/…` de
`company-archived-views`, `intent-key-gestures`, `mail-receipt-admitted`,
`mail-through-block` et `write-idempotence-exceptions.json`. Le § 10 du
CLAUDE.md (le compte des portes) ne bouge que si une porte s'ajoute.

### 7.8 Les lots, réordonnés

Tout sur `feat/invoicing`. Chaque lot laisse la branche verte (suites
ciblées, portes, typechecks) ; la branche ne rejoint `dev` qu'entière.

| Lot | Contenu                                                                                                                                                                                                | Preuve                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| B0  | Recenser : FK qui entrent dans `invoice` (noms) ; lecteurs de `invoice`, `invoice_order`, `invoice_number_counter` hors du futur bloc ; où le PDF est rendu ; spécimens existants. Écrit dans ce plan. | la liste, relue                                                  |
| B1  | Armer les portes (§ 7.7), bloc vide `src/invoicing/`, matrice du CLAUDE.md                                                                                                                             | un import interdit écrit exprès rougit                           |
| B2  | Spécimens de non-régression complétés (PDF + XML figés en fixtures) **avant** de toucher au rendu                                                                                                      | les spécimens passent sur le code d'aujourd'hui                  |
| B3  | `invoice_reference` (migration additive + copie), écrite **en plus** d'`invoice_order` par l'émission actuelle ; rendu lu depuis elle                                                                  | spécimens identiques ; e2e facture du mois, carte, avoir         |
| B4  | Corps v2 et lecteur v1 ; remise générique ; notes figées composées par l'application ; gardes de bons sorties de `issuableParties` **et** appelées par les émetteurs dans le même lot                  | spécimens identiques ; relecture de chaque pièce v1 du jeu d'e2e |
| B5  | Déménagement : agrégat, compteur, documents, déclarations, téléchargements dans `invoicing/` ; canal `Invoices` dans l'unité de travail ; les émetteurs l'appellent                                    | e2e inchangées ; portes vertes                                   |
| B6  | Lectures nommées (virements, « Mes factures », récap, export des ventes) ; sujet `"invoice"` de `payment` implémenté par le bloc ; faits `invoice.*`                                                   | e2e du virement, du récap, de l'export                           |

La facture libre ([`plan-facture-libre.md`](plan-facture-libre.md)) se bâtit
après B5, comme une source de l'application (§ 7.4).

### 7.9 Seconde contradiction (même jour) : ce que la v2 corrige encore

`vitruve` a relu le § 7 contre le code. Ce qui tient : `UnitOfWork.run`
rejoint une transaction ambiante (`unit-of-work.ts:61`), la garde « hors
unité de travail » existe déjà (`prisma-invoice-numbering.ts:61`),
`invoice_order` n'a que son déclencheur d'immuabilité. Ce qui suit
**remplace** les passages des §§ 7.1 à 7.8 qu'il contredit.

**a. Le préfixe et son gel vont au bloc** (au lieu de l'instantané). Le gel
tient aujourd'hui par trois déclencheurs qui traversent : la prise de numéro
relit `legal_entities` `FOR SHARE` (`prisma-invoice-numbering.ts:83-87`),
`invoice_prefix_of_entity` relit l'entité à chaque facture, et
`legal_entity_invoice_prefix_frozen` lit `invoice`
(`20261022160000_le_prefixe_de_numero/migration.sql:55-94`). Un préfixe
passé dans la demande trouerait le gel en READ COMMITTED. Donc une table du
bloc, **`invoice_issuer`** (`legal_entity_id`, cf. [`plan-legal-entities.md`](plan-legal-entities.md) § 5 bis ; `invoice_prefix`,
`prefix_frozen_at`), copiée de `legal_entity` par migration ; le compteur et
les trois règles s'y rattachent, et ne lisent plus l'entité. L'application
change un préfixe **par le canal** (`InvoiceIssuers.setPrefix`), refusé une
fois gelé. La colonne `legal_entity.invoice_prefix` reste, morte, lue
nulle part (pas de suppression en production). La clé du compteur garde
son nom de colonne `legal_entity_id` (une valeur écrite) : aucune réécriture
d'`invoice_rank_from_counter` ni de l'`ON CONFLICT`.

**b. Le logo entre dans l'instantané du vendeur.** Le rendu le lit
aujourd'hui en direct (`invoice-document-renderer.ts:96-101`). La demande
porte la clé de stockage du logo, figée dans `seller` ; une pièce v1 sans
cette clé est rendue par le lecteur v1, qui la lit dans un instantané
**copié** au déménagement (table `invoice_issuer_logo_v1`, une ligne par
entité, figée). Changer de logo ne réécrit plus une facture déjà émise —
c'est aussi plus juste qu'aujourd'hui.

**c. La livraison offerte se copie telle quelle.** `invoice_reference`
gagne `free_delivery jsonb` (`{waivedCents, waivedTtcCents, label?}`),
copié d'`invoice_order.free_delivery` par l'`INSERT … SELECT`. Le texte
reste composé au rendu par le bloc (`freeDeliveryTexts`,
`facturx-mentions.ts:158-168`), à la fois sous la référence et en note
de document BG-1 `AAI` (`facturx-mentions.ts:77`). C'est donc une donnée
EN 16931 du bloc (une remise de frais affichée), pas une note composée par
l'application : le § 7.3 sur ce point est retiré.

**d. La formulation du remplacement est recopiée dans le bloc, figée.**
Le lecteur v1 et le rendu importent aujourd'hui
`orders/supplement/domain/services/substitution-ceiling-wording.ts`. Le bloc
en garde une **copie** dans `invoice/legacy-v1/`, sans lien avec
l'original : une pièce émise a été formulée une fois, ses mots ne suivent
plus l'application. Pour une pièce v2, l'application passe **deux** textes,
car le rendu en a deux aujourd'hui : la mention imprimée sous la dernière
ligne d'un groupe (`invoice-pdf-lines.ts:122-140`) et la note BT-127 de
chaque ligne (`invoice-substitution-mentions.ts:51-58`), jointe par « · » à
la note de remise (`facturx-xml.ts:195-215`). La ligne porte donc
`printedGroupMention` (et `group`, pour le placement) et `note`. L'égalité
des montants passés et ventilés (`substitutionCeilingCentsOf`) est un test
de B4.

**e. Les phrases des bloqueurs restent à l'application.** Le bloc refuse
par **code** (`seller_incomplete:vat_number`…) ; les messages qui renvoient
aux écrans (`invoice-issuance-blockers.ts:107-147`) sont traduits par
l'application, qui les affiche aussi sur la fiche de l'entité
(`legal-entity.mapper.ts:116`).

**f. Une pièce n'existe pas sans ses références.** Pendant la bascule
(B3), une image ancienne pourrait écrire `invoice_order` sans
`invoice_reference`, et le rendu, posé une seule fois, sortirait sans
« Commandes : … ». Un déclencheur différé (`DEFERRABLE INITIALLY
DEFERRED`) refuse la validation d'une ligne `invoice_order` sans sa
`invoice_reference`. Et B3 ne se déploie jamais seul : la branche part
entière.

**g. Les avoirs.** `Invoice.creditNote` et le rapprochement des
remboursements (`refund-reconciler.ts`) émettent aussi : le canal a
`credit()`, qui recopie les `invoice_reference` de la facture corrigée ;
l'application recopie ses `invoice_order`, comme le fait aujourd'hui le
même `invoices.insert` (`invoice-issuer.ts:58-71`).

**h. Le rendu** part déjà d'un `@DurableHandler` sur `invoice.issued`
(`send-invoice-notice.handler.ts`, `render-credit-note-document.handler.ts`),
hors transaction, et le document s'attache sous `uow.run`
(`invoice-document-renderer.ts:105`) : il déménage avec le bloc, sans
changer de mécanisme.

**i. Les traversées, recomptées.** Le § 7.6 ajoute : les trois
déclencheurs du préfixe **disparaissent** (a) ; `invoice_payment_declaration`,
`invoice_document_download` et l'auto-référence `corrects_invoice_id` sont
internes au bloc après B5. La porte `prisma-model-ownership` ne lit
aujourd'hui aucune relation : compter les FK qui traversent est une
**extension** de la porte, à bâtir en B1 (le compte du § 10 ne bouge pas,
la porte grandit).

**j. Les spécimens.** Ceux de `document-specimens/specimen-data.ts`
construisent l'agrégat en mémoire et ne couvrent ni le remplacement, ni la
livraison offerte, ni la remise de prix. B2 devient : un harnais e2e qui
émet par le vrai chemin (base, `invoice_order`, rendu) les quatre cas, et
compare le **XML** à l'octet et le **PDF** par son texte extrait et sa
structure de pages (un normaliseur d'octets PDF coûterait plus qu'il ne
prouve). Le harnais tourne sur `dev` d'abord : il fige l'existant.

## 8. Questions

| #   | Question                                         | Qui  | Défaut      |
| --- | ------------------------------------------------ | ---- | ----------- |
| Q1  | Les FK qui traversent : exception écrite (§ 7.6) | Hugo | oui         |
| Q2  | Le lecteur v1 permanent dans le bloc (§ 7.3)     | Hugo | oui, assumé |
| Q3  | Le nom `invoicing`                               | Hugo | `invoicing` |
