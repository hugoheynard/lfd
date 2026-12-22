# Plan — le bloc `legal-entities` : la société qui vend et encaisse

> 🧭 **Rattaché à la [carte cible](carte-cible-facturation.md)** (étape 1),
> qui prime sur ce plan là où ils divergent.

> **État (vérifié le 2026-12-18)** : E1 à E6 bâtis et commités, sur `dev` — le bloc `src/legal-entities/`, la société dans son schéma (`20261203110000_la_societe_dans_son_schema`).

> 📝 **Plan v3.1** — le § 9 bis prime sur les §§ 2 à 8.
> **Plan v3** (2026-12-02, branche `feat/invoicing`).
> Migration de données, frontière, comptes
> créanciers : contredit par `vitruve` (§ 9).
>
> La v3 remplace les v1 et v2 : **chaque affirmation du § 1 a été ouverte
> dans le code le 2026-12-02**, sur la branche (identique à `dev` au commit
> `6c086eb9e`). L'inventaire qui était le lot E0 est fait ; il est dans ce
> document.

# Partie 1 — En simple

L'**entité émettrice** est la société au nom de laquelle on vend et on
encaisse. Une seule table la décrit, `legal_entities`, et elle mélange
quatre sujets :

| Sujet               | Exemples                                                                              | Qui en a besoin                                      |
| ------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **La société**      | nom, forme, SIREN, TVA, capital, adresse, logo, en service                            | la facture, le prélèvement, la boutique, les exports |
| **Sa banque**       | ICS, IBAN, compte proposé puis confirmé à deux, gel du titulaire                      | le prélèvement, le virement (IBAN sur la facture)    |
| **Sa facturation**  | préfixe de numéro et son gel, pénalités, indemnité, escompte, échéance du virement    | la facture seule                                     |
| **Son prélèvement** | pré-notification, calendrier, coupure de dépôt, plafonds, automatisme, type de mandat | le prélèvement seul                                  |

Les deux premiers appartiennent à **la société** : ils vont dans un petit
bloc à la racine, `legal-entities`, comme `staff/` pour les personnes. Les
deux derniers sont des **réglages d'un métier** : ils vont chez ce métier.

```mermaid
flowchart TB
  LE["legal-entities<br/>la société, sa banque, le gel du titulaire"]
  ISS["invoice_issuer<br/>préfixe, mentions, échéance<br/>(application, puis invoicing)"]
  COL["entity_collection_settings<br/>réglages du prélèvement<br/>(application)"]
  ISS -->|lit l'identité| LE
  COL -->|lit le compte créancier| LE
```

Ce qui ne change pas :

- **les écrans** : mêmes adresses, mêmes cartes ; le back-office n'est pas
  touché ;
- **les données** : rien n'est supprimé ; les valeurs sont copiées dans les
  tables neuves, les anciennes colonnes restent en base ;
- **le journal** : les faits gardent leur nom et leur sujet (`legal_entity`).

Ce qui change, et c'est voulu : un trou de concurrence **existant
aujourd'hui** entre la frappe d'un premier mandat et la confirmation d'un
compte créancier est fermé (§ 4.2).

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-02)

### 1.1 La table

`public.legal_entities` (`prisma/schema/public/accounting.prisma:75`) :

| Sujet       | Colonnes                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Société     | `id`, `name`, `legal_form`, `siren` (unique), `rcs`, `vat_number`, `share_capital_cents`, `address_line1`, `address_line2`, `postal_code`, `city`, `country_code`, `logo_key`, `archived_at`, `created_at`, `updated_at`                                                                                                                                                                                                                             |
| Banque      | `ics` (unique), `creditor_iban` (en clair, **plus lue** : le mapper ne lit que le scellé, `legal-entity.mapper.ts:52-54`), `creditor_iban_sealed`, `creditor_bic`, `creditor_account_holder`, `creditor_account_line1`, `creditor_account_line2`, `creditor_account_postal_code`, `creditor_account_city`, `creditor_account_country_code`, les dix `pending_creditor_*` (dont `…_proposed_by_staff_id`, `…_proposed_at`), `first_mandate_issued_at` |
| Prélèvement | `mandate_contract_description`, `mandate_payment_type`, `mandate_scheme`, `pre_notification_days`, `auto_collection_enabled`, `auto_collection_delay_hours`, `collection_days_after_closure`, `deposit_cutoff_business_days`, `deposit_cutoff_time`                                                                                                                                                                                                  |
| Facturation | `invoice_prefix` (unique), `invoice_late_penalty_rate_bp`, `invoice_recovery_indemnity_cents`, `invoice_early_payment_discount`, `transfer_due_days_after_issue`                                                                                                                                                                                                                                                                                     |
| Commun      | `version` (verrou optimiste de tous les gestes)                                                                                                                                                                                                                                                                                                                                                                                                      |

### 1.2 Ce que la base tient sur elle

**Dix-neuf clés étrangères** la visent (relevées dans les migrations ; le
modèle Prisma en déclare dix-huit relations) :

| Table                      | Contrainte                                      | Propriétaire après le plan     |
| -------------------------- | ----------------------------------------------- | ------------------------------ |
| `account_bank_export`      | `account_bank_export_legal_entity_id_fkey`      | application                    |
| `bank_return_check`        | `bank_return_check_legal_entity_id_fkey`        | application                    |
| `billing_mode_dates`       | `billing_mode_dates_legal_entity_id_fkey`       | application                    |
| `card_invoice_outcome`     | `card_invoice_outcome_legal_entity_id_fkey`     | application                    |
| `collection_autopilot_run` | `collection_autopilot_run_legal_entity_id_fkey` | application                    |
| `collection_batch`         | `collection_batch_legal_entity_id_fkey`         | application                    |
| `invoice`                  | `invoice_legal_entity_id_fkey`                  | application (puis `invoicing`) |
| `invoice_autopilot_run`    | `invoice_autopilot_run_legal_entity_id_fkey`    | application                    |
| `invoice_monthly_outcome`  | `invoice_monthly_outcome_legal_entity_id_fkey`  | application                    |
| `invoice_number_counter`   | `invoice_number_counter_legal_entity_id_fkey`   | application (puis `invoicing`) |
| `known_bank_account`       | `known_bank_account_legal_entity_id_fkey`       | application                    |
| `legal_entity_bank_limits` | `legal_entity_bank_limits_legal_entity_id_fkey` | application                    |
| `mandate_bank_export`      | `mandate_bank_export_legal_entity_id_fkey`      | application                    |
| `payer_billing_mode`       | `payer_billing_mode_legal_entity_id_fkey`       | application                    |
| `payer_collection_means`   | `payer_collection_means_legal_entity_id_fkey`   | application                    |
| `payment_mandates`         | `payment_mandates_creditor_id_fkey`             | application                    |
| `period_quote`             | `period_quote_legal_entity_id_fkey`             | application                    |
| `period_quote_counter`     | `period_quote_counter_legal_entity_id_fkey`     | application                    |
| `received_bank_transfer`   | `received_bank_transfer_legal_entity_id_fkey`   | application                    |

**Deux fonctions déclenchées** la lisent ou la gardent (migration
`20261022160000_le_prefixe_de_numero`) :

- `invoice_prefix_of_entity` — à chaque INSERT d'`invoice`, relit
  `legal_entities.invoice_prefix` et refuse une facture d'un autre préfixe ;
- `legal_entity_invoice_prefix_frozen` — BEFORE UPDATE ON
  `legal_entities`, refuse de changer le préfixe dès qu'une facture existe
  (lit `invoice`).

Plus une lecture en SQL : `prisma-invoice-numbering.ts:83-87` relit
l'entité `FOR SHARE` avant de prendre le compteur.

**Les CHECK sur la table** (vivants ; les deux `…billing_rhythm_shape` ont
été retirés par `20261012400000_les_dates_des_modes_et_le_mode_du_client`) :

| CHECK                                                                                                                                                                          | Sujet                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| `legal_entity_pending_creditor_account_whole`                                                                                                                                  | banque                                       |
| `legal_entities_auto_collection_delay_hours_range`, `…collection_days_after_closure_range`, `…deposit_cutoff_complete`, `…deposit_cutoff_range`, `…deposit_cutoff_time_format` | prélèvement                                  |
| `legal_entities_invoice_prefix_shape`, `…invoice_late_penalty_rate_range`, `…invoice_recovery_indemnity_range`, `…invoice_early_payment_discount_length`                       | facturation                                  |
| `legal_entity_bank_limits_*_positive` (trois)                                                                                                                                  | prélèvement (sur `legal_entity_bank_limits`) |

### 1.3 Le code

- **L'agrégat** de `accounting/domain/entities/` (1 065 lignes ; déménagé en E3 dans
  `legal-entities/entity/domain/entities/legal-entity.ts`)
  porte tous les gestes : `declare`, `correctIdentity`, `moveTo`,
  `attachLogo` / `detachLogo`, `assignCreditorIdentifier`,
  `setCreditorAccount` / `confirmCreditorAccount` /
  `cancelPendingCreditorAccount`, `setPreNotificationDays`,
  `setTransferDueDays`, `setBankCollectionLimits`, `setCollectionSchedule`,
  `setAutoCollection`, `setInvoicePaymentTerms`, `setInvoicePrefix`,
  `setMandateDefaults`, `changeMandateScheme`, `archive` / `restore` ; et
  les lectures `invoiceSellerFacts`, `creditorSnapshot` (identité, banque,
  réglages du prélèvement et échéance du virement mêlés, `:860-889`),
  `canCollect`, `missingToCollect`. Le gel du titulaire
  (`assertIdentityKept`, `:559-575`) lit `firstMandateIssuedAt`.
- **Le dépôt** (`prisma-legal-entity.repository.ts:48-84`) écrit par
  `updateMany where { id, version }` et incrémente `version`.
- **La frappe d'un mandat** (`payments/application/mint-mandate-support.ts`)
  lit l'instantané du créancier **sans verrou**, écrit le brouillon, puis
  appelle `FirstMandateLedger.note` dans la **même unité de travail**
  (son adaptateur Prisma, retiré en E2 : `updateMany where { id,
firstMandateIssuedAt: null }`, **sans** toucher à `version`).
- **Le scellement de l'IBAN** (`platform/crypto/aes-gcm-field-cipher.ts:74-110`) :
  AES-256-GCM, format `v.empreinte.iv.tag.chiffré`, **sans données
  associées** — le scellé ne dépend ni de la ligne ni de la table.
- **Les lecteurs en Prisma ou en SQL** (27 fichiers, hors client généré et
  tests ; grep sur `prisma.legalEntity`, `legalEntity: {`, `.legalEntity`,
  `legal_entities`) :
  - `accounting/infrastructure/` : `prisma-legal-entity.repository.ts`,
    le lecteur de la fiche (composé depuis E3, `composed-legal-entity.reader.ts`),
    le lecteur du logo (retiré en E4),
    `prisma-creditor.reader.ts`, `prisma-invoice-issuers.reader.ts`,
    `prisma-invoice-numbering.ts`, l'adaptateur du registre du premier mandat (retiré en E2),
    `prisma-auto-collection-entities.reader.ts`,
    `prisma-unpaid-transfer-invoices.reader.ts`,
    `prisma-collection-batch.reader.ts`, `prisma-invoice-periods.reader.ts`,
    `chorus-deposit-rows.ts` ;
  - `accounting/` ailleurs : `record-collection-test-bank-account-download.handler.ts`,
    `admin-collection-tests.controller.ts` ;
  - hors `accounting/` : `account/infrastructure/transfer-payers.projection.ts`,
    `growth/infrastructure/sales-sheet-steps.batch.ts` ;
  - `dev/seeding/` : `accounting.seed.ts`, `brand-logo.ts`,
    `invoice-entity.seed.ts` ;
  - les fichiers de `domain/events/` cités par le grep **ne lisent pas la
    table** : ils portent `{ id, name }` dans leur charge, ou
    `subjectType: "legal_entity"`.
- **Les faits** (`accounting/domain/events/legal-entity.events.ts`,
  `creditor-account-review.events.ts`, valeurs dans `accounting-facts.ts`) :
  `legal_entity.declared`, `…corrected`, `…archived` / `…restored`, l'ICS,
  le compte créancier (proposé, confirmé, annulé, changé), la
  pré-notification, le schéma de mandat, le calendrier, les plafonds,
  l'automatisme, le préfixe, l'échéance du virement, les mentions de
  paiement — tous sous le sujet `legal_entity`, publiés par `publishTraced`.
- **Les écrans** : quatre contrôleurs sous le même préfixe
  `admin/accounting/legal-entities`, surface `@AdminSurface("b2b_accounting")` :
  - `admin-legal-entities` : `GET /`, `GET /:id`, `POST /`, `PUT /:id`,
    `PUT /:id/invoice-payment-terms`, `PUT /:id/transfer-due-days`,
    `PUT /:id/invoice-prefix`, `PUT /:id/archived` ;
  - `admin-legal-entity-banking` : `PUT /:id/creditor-identifier`,
    `PUT /:id/creditor-account`, `PUT /:id/mandate-defaults`,
    `PUT|GET /:id/mandate-scheme`, `PUT /:id/pre-notification`,
    `PUT /:id/collection-schedule`, `PUT /:id/bank-collection-limits`,
    `PUT /:id/auto-collection` ;
  - `admin-legal-entity-documents` : `GET /:id/mandat-sepa-exemple.pdf`,
    `GET|POST|DELETE /:id/logo` ;
  - `admin-creditor-account-review` :
    `POST /:id/creditor-account/pending/:pendingId/confirm`,
    `DELETE /:id/creditor-account/pending/:pendingId`.

## 2. Le découpage

### 2.1 `src/legal-entities/` — la société et sa banque

```
src/legal-entities/
├── entity/       l'agrégat LegalEntity : identité, adresse, logo, en service ;
│                 gestes declare, correctIdentity, moveTo, attach/detachLogo,
│                 archive, restore
├── creditor/     ICS, compte créancier scellé, compte proposé puis confirmé
│                 par une autre personne, gel du titulaire
│                 (first_mandate_issued_at)
└── channels/
    ├── readings/ PrintableIdentity, CreditorAccountOf, EntitiesInService,
    │             EntityLogo
    ├── gestures/ CreditorFreeze.markFirstMandateIssued
    └── facts/    les faits legal_entity.* de la société et de la banque
```

- **Possède** `public.legal_entities` (la table garde son nom et son id) et
  ses colonnes Société et Banque, avec `legal_entity_pending_creditor_account_whole`.
- **Le compte créancier et le gel restent ensemble**, sous le **même**
  `version` : le gel du titulaire est une règle de la société (« ce que nos
  débiteurs ont autorisé ») ; le séparer du compte ferait perdre le verrou
  qui les sérialise (§ 4.2).
- **Pourquoi pas à `payment`** : le compte de l'émetteur s'imprime aussi sur
  la facture au virement, et `payment` reçoit le compte au moment du fichier
  sans le posséder (`payment/le-prelevement-dans-payment.md` § 1).
- **Importe** : `platform`, `staff` (qui édite, qui propose, qui confirme).
  **Est importé** par `lafoliecoffee` (port uniquement), et à l'étape 2 par
  `invoicing`. Rien d'autre.

### 2.2 `invoice_issuer` — la facturation de l'entité

Table neuve `public.invoice_issuer`, clé `legal_entity_id` :
`invoice_prefix` (unique), `invoice_late_penalty_rate_bp`,
`invoice_recovery_indemnity_cents`, `invoice_early_payment_discount`,
`transfer_due_days_after_issue`, `version`. Les quatre CHECK de facturation
y sont recréés (même expression, nom `invoice_issuer_…`).

**Propriétaire : `lafoliecoffee/accounting/`** à l'étape 1 (où vivent
aujourd'hui `invoice` et le compteur), puis **`invoicing`** à l'étape 2,
avec eux, sans migration (seul le propriétaire change ; carte cible § 3).

Gestes : `setInvoicePrefix`, `setInvoicePaymentTerms`, `setTransferDueDays`.
Lecture : `invoiceSellerFacts` se compose de `PrintableIdentity` et
d'`invoice_issuer`.

### 2.3 `entity_collection_settings` — les réglages du prélèvement

Table neuve `public.entity_collection_settings`, clé `legal_entity_id`,
propriétaire `lafoliecoffee/accounting/` : `mandate_contract_description`,
`mandate_payment_type`, `mandate_scheme`, `pre_notification_days`,
`auto_collection_enabled`, `auto_collection_delay_hours`,
`collection_days_after_closure`, `deposit_cutoff_business_days`,
`deposit_cutoff_time`, `version`. Les cinq CHECK du prélèvement y sont
recréés. `legal_entity_bank_limits` ne bouge pas et s'hydrate dans **cet**
agrégat (aujourd'hui dans celui de la société, `legal-entity.mapper.ts:38`).

Gestes : `setPreNotificationDays`, `setCollectionSchedule`,
`setAutoCollection`, `setBankCollectionLimits`, `setMandateDefaults`,
`changeMandateScheme`. Lectures : `canCollect`, `missingToCollect`, et
`creditorSnapshot` (§ 4.3).

Le jour où le prélèvement rejoint `payment` (carte cible, étape 4), cette
table le suit.

## 3. Les écrans : mêmes adresses

Nest admet plusieurs contrôleurs sous un même préfixe, dans des modules
différents. Les **adresses ne changent pas** ; seuls les contrôleurs se
répartissent, chacun dans le bloc qui possède le geste, tous sous
`@AdminSurface("b2b_accounting")` :

| Routes                                                                                                                                                                         | Contrôleur, bloc                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `POST /`, `PUT /:id`, `PUT /:id/archived`, `GET                                                                                                                                | POST                                                                                                                           | DELETE /:id/logo` | `legal-entities` |
| `PUT /:id/creditor-identifier`, `PUT /:id/creditor-account`, `POST                                                                                                             | DELETE …/creditor-account/pending/…`                                                                                           | `legal-entities`  |
| `PUT /:id/invoice-payment-terms`, `/transfer-due-days`, `/invoice-prefix`                                                                                                      | application (puis `invoicing`)                                                                                                 |
| `PUT /:id/mandate-defaults`, `/mandate-scheme`, `/pre-notification`, `/collection-schedule`, `/bank-collection-limits`, `/auto-collection`, `GET /:id/mandat-sepa-exemple.pdf` | application                                                                                                                    |
| `GET /`, `GET /:id` (la fiche entière)                                                                                                                                         | **application** : elle compose la vue à partir des lectures nommées et de ses deux tables ; c'est la seule à pouvoir tout lire |

Le back-office n'est pas touché. Critère : les e2e des écrans de l'entité
passent **sans modification**.

## 4. Les règles qui traversent la découpe

### 4.1 Le préfixe : trois règles, déménagées ensemble

Dans **une** migration :

1. créer `invoice_issuer` avec son index unique et ses CHECK, puis copier
   (`INSERT … SELECT` depuis `legal_entities`) — l'index existe avant la
   copie, une copie fautive échoue ;
2. réécrire `invoice_prefix_of_entity` pour lire `invoice_issuer` ;
3. créer le gel sur `invoice_issuer` (BEFORE UPDATE, lit `invoice`) et
   retirer `legal_entity_invoice_prefix_frozen` de `legal_entities` ;
4. dans le code, `prisma-invoice-numbering.ts` relit `invoice_issuer`
   `FOR SHARE`.

Sans 2, le premier préfixe changé ferait refuser toute facture par une
fonction qui lirait encore la colonne morte.

### 4.2 Le gel du titulaire : le trou d'aujourd'hui, fermé

**Le trou** (présent sur `dev`, vérifié le 2026-12-02) : la frappe lit le
créancier sans verrou, puis pose `first_mandate_issued_at` sans toucher à
`version`. Une confirmation de compte (ou une correction du titulaire)
concurrente lit l'entité **avant** le gel, change le titulaire, et écrit
avec `where version = v` — que la frappe n'a pas fait monter. Les deux
valident : un mandat imprimé sous l'ancien titulaire, une entité qui porte
le nouveau, et le gel posé **après** le changement qu'il devait interdire.

**La fermeture**, dans `legal-entities/creditor/` :

- `CreditorFreeze.markFirstMandateIssued(entityId, at)` prend la ligne
  `FOR UPDATE`, pose le gel **et incrémente `version`** ;
- la frappe appelle **d'abord** ce geste, puis relit l'instantané du
  créancier sous ce verrou, puis écrit le brouillon — dans la même unité de
  travail. Un changement de compte concurrent attend le verrou, puis échoue
  sur `version` (refus nommé, qui dit de recharger) ;
- `markFirstMandateIssued` reste idempotent (un gel déjà posé ne déplace pas
  la date, mais la ligne est verrouillée quand même, pour la relecture).

Test de régression (§ 5 du CLAUDE.md, « Anti-régression ») : deux
transactions, frappe et confirmation de compte, entrelacées ; la seconde
doit échouer. Il échoue sur `dev` aujourd'hui.

### 4.3 L'instantané du créancier

`creditorSnapshot()` mêle aujourd'hui les quatre sujets. Il se compose dans
l'**application**, dans **une** unité de travail, à partir de
`CreditorAccountOf` (bloc), d'`invoice_issuer` (échéance du virement) et
d'`entity_collection_settings`. La frappe le lit **après** le verrou du
§ 4.2. Les autres lecteurs (lots, avis de prélèvement, exports) le lisent
comme aujourd'hui, dans leur unité de travail : la photographie est celle de
leur transaction.

### 4.4 Les verrous optimistes

Trois `version` au lieu d'un. Ce qui se sérialisait à tort (une
pré-notification et une correction d'adresse) ne se gêne plus. Ce qui doit
rester sérialisé l'est : compte créancier et gel du titulaire partagent la
ligne de `legal_entities` (§ 4.2).

### 4.5 Le journal

Chaque geste garde **son fait, sa valeur de type et le sujet
`legal_entity`** : ce sont des valeurs écrites (CLAUDE.md § 8, troisième
exception). Un historique de l'entité qui lit le journal par sujet continue
de tout voir. Les faits de la société et de la banque sont publiés par le
bloc ; ceux de la facturation et du prélèvement par l'application, sous le
même sujet.

## 5. La migration

Une migration, additive à l'exception du déclencheur retiré (§ 4.1, 3) :

1. créer `invoice_issuer` et `entity_collection_settings`, leurs index
   uniques et leurs CHECK ;
2. copier depuis `legal_entities` (une ligne par entité, archivées
   comprises) ;
3. réécrire `invoice_prefix_of_entity`, déplacer le gel (§ 4.1) ;
4. les colonnes copiées **restent en base** et **sortent du schéma
   Prisma** ; chaque `DROP COLUMN` que `prisma migrate diff` en déduit est
   inscrit dans `prisma/schema-drift-admitted.json`, avec sa raison et sa
   date — la forme existe déjà (`pim.product_variant.price_per_kg_shown`).
   Le client généré ne les connaît plus : aucune lecture ni écriture
   possible. `creditor_iban` (en clair, déjà plus lu) sort du schéma de la
   même façon ;
5. les CHECK de ces colonnes **restent** sur `legal_entities` : une colonne
   morte ne change plus, ils ne refusent plus rien et ne coûtent rien.

**Irréversible une fois servie** : après la bascule, les tables neuves
divergent des colonnes mortes ; revenir en arrière demanderait de recopier
dans l'autre sens. D'où la règle de la carte : l'étape part entière et
verte, ou pas du tout.

**Déploiement** (lu dans `.github/workflows/deploy_lfd_api.yml` le
2026-12-02). Le workflow construit et pousse l'image, puis lance
`prisma migrate deploy` par l'URL directe, puis `wrangler deploy` ; l'étape
« Attendre que l'image neuve serve » attend que `/health` rende la révision
poussée, et l'ancienne image répond encore une à deux minutes après
`wrangler deploy`. Entre `migrate deploy` et le moment où l'image neuve sert,
l'**ancien code tourne sur le nouveau schéma** :

- un réglage de facturation ou de prélèvement modifié par l'ancien code
  s'écrit dans les colonnes mortes de `legal_entities` : il est **perdu** à la
  bascule (les tables neuves gardent la valeur copiée) ;
- un préfixe changé par l'ancien code n'est plus gelé en base (le
  déclencheur a quitté `legal_entities`) et n'atteint pas `invoice_issuer` :
  la facture suivante est **refusée** par `invoice_prefix_of_entity` ;
- une entité déclarée par l'ancien code n'a aucune ligne dans les tables
  neuves : ses lectures lèvent `InvoiceIssuerMissingError` /
  `EntityCollectionSettingsMissingError`, et toute facture de cette entité
  est refusée.

**Consigne** : pendant ce déploiement, aucun réglage d'entité (préfixe,
mentions, échéance, pré-notification, calendrier, mandats) ni aucune
déclaration d'entité. Les émissions de facture et les frappes de mandat
restent possibles : les valeurs copiées sont celles que l'ancien code lit.

La `version` des tables neuves part à 0 sans conséquence : le back-office
n'envoie aucune version (le contrat `LegalEntityView` n'en porte pas), chaque
geste relit la ligne puis l'écrit ; un écran ouvert avant la bascule ne voit au
pire que le refus « rechargez » d'un geste concurrent.

## 6. Les traversées qui restent

Les dix-neuf FK du § 1.2 pointent une table d'un autre bloc : elles
restent, **exception écrite et datée**. Une entité ne se supprime jamais
(archivage seulement) : la FK ne couvre aucun risque réel, et la retirer
serait une migration sans gain.

## 7. Les portes

Avant le premier fichier déplacé :

- `dev-toolbox/gates/context-boundaries.mjs`, `prisma-model-ownership.mjs`,
  `journal-tracked.mjs` : leurs listes de blocs en dur connaissent
  `legal-entities` ; la matrice du CLAUDE.md gagne sa ligne et sa colonne ;
- `prisma-model-ownership` : `LegalEntity` appartient au bloc ;
  `InvoiceIssuer` et `EntityCollectionSettings` à l'application ;
- `journal-tracked` : un handler du bloc qui écrit appelle `publishTraced`,
  comme ceux des comptes clients ;
- les portes qui citent des chemins `lafoliecoffee/accounting/…` de
  l'entité (`intent-key-gestures`, `write-idempotence-exceptions.json`,
  `company-archived-views`, `mail-through-block`, `mail-receipt-admitted`)
  sont repointées dans le lot qui déplace le fichier.

Les FK qui traversent ne sont pas une porte neuve : `prisma-model-ownership`
ne lit pas les relations, et la liste du § 1.2, écrite ici et dans le
CLAUDE.md, suffit tant qu'aucune table neuve ne pointe l'entité. Une table
neuve qui la pointe se verra à la relecture de sa migration
(`lecteur-de-migrations`).

## 8. Les lots

Tout sur `feat/invoicing`. Chaque lot laisse la branche verte (suites
ciblées, portes, typechecks) ; l'étape 1 ne rejoint `dev` qu'entière.

| Lot   | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Preuve                                                                                                                                                                                                                                                                                                  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1    | Le test de régression du § 4.2, **rouge** sur le code d'aujourd'hui ; bloc vide `src/legal-entities/` ; portes armées ; matrice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | le test échoue ; un import interdit écrit exprès fait rougir la porte                                                                                                                                                                                                                                   |
| E2    | Migration (§ 5) ; trois agrégats découpés de `LegalEntity` ; dépôts ; la frappe passe par `CreditorFreeze`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | le test du § 4.2 passe ; e2e de l'entité, du compte à deux, du préfixe gelé, de la frappe, inchangées                                                                                                                                                                                                   |
| E3 ✅ | **Bâti le 2026-12-02.** Les objets de valeur `Iban`, `Bic`, `LegalAddress`, `Siren` sont dupliqués dans le bloc (il n'importe que `platform` et `staff` ; `account` a déjà sa copie de `Siren`) ; `SeveralIssuersError` donne le nombre réel. Contrôleurs répartis (§ 3) ; la fiche composée par l'application ; la société (agrégat, dépôt, handlers) quitte `accounting` pour `legal-entities` avec ses contrôleurs, et `LegalEntities.declare` naît alors — en E2 elle reste dans `accounting`, seul `CreditorFreeze` est au bloc                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | e2e des écrans de l'entité inchangées ; le back-office non modifié                                                                                                                                                                                                                                      |
| E4 ✅ | **Bâti le 2026-12-03.** Les 9 lecteurs encore inscrits à la dette au début du lot et les 2 semis lisent la société par son canal ; la dette de `prisma-model-ownership` est vide et son entrée retirée (le bloc écrit la table : la règle ordinaire du propriétaire la tient). Décisions : deux lectures nommées étroites ajoutées au canal — `EntityNames` (la raison sociale d'un lot d'entités, archivées comprises : la page Chorus Pro, les virements attendus, qui faisaient une jointure) et `EntityIds` (tous les identifiants, archivées comprises : le payeur « au virement chez toutes les entités ») ; `EntitiesInService` départage deux créations au même instant par l'identifiant (l'ordre que la fiche de vente lisait déjà) et sert la constitution automatique et la fiche de vente ; `PrintableIdentity` sert le SIREN du lot SEPA et le nom du refus de numérotation (sans verrou, § 9 bis d) ; le repli des périodes lit `billing_mode_dates` par `legal_entity_id` au lieu de suivre la relation ; `LegalEntityLogoReader` et son adaptateur sont retirés, ses consommateurs (`accounting`, `payments`) lisent `EntityLogo` ; une entité introuvable là où la clé étrangère la garantissait est un refus nommé (`UnreadableInvoiceError`, `LegalEntityNotFoundError`), jamais un nom inventé. Les semis lisent `EntityRecords` / `EntitiesInService` (le semis comptable retrouve son entité par SIREN dans la liste). | portes vertes ; `pain.008` d'un lot de test identique à celui d'avant E2 ; spécimens de facture identiques — vérifié le 2026-12-03 entre `6c086eb9` (avant E1) et `71ef0279` (après E6) : PDF Factur-X identique octet pour octet, `pain.008` d’essai identique aux identifiants et à l’horodatage près |
| E5 ✅ | **Bâti le 2026-12-03.** Les 18 clés étrangères vers `legal_entities` retirées (§ 8 bis), une par une et nommées (`20261203100000_la_societe_sans_cle_etrangere`) ; les index et `NOT NULL` restent. Décisions : l'interdit de suppression devient le déclencheur `legal_entity_never_deleted` (§ 8 ter bis) ; le retour est une migration en avant (`prisma/rollback/20261203100000_…`, orphelins → arrêt, clés `NOT VALID` puis `VALIDATE`, toutes `ON DELETE RESTRICT ON UPDATE CASCADE` lues dans `pg_constraint`) ; le retour d'E2 corrigé de même. La liste du § 8 ter bis montre qu'aucun geste n'écrivait un id venu de l'extérieur sans le relire au canal (E4 l'avait fait) : aucune relecture ajoutée, cinq tests de refus ajoutés là où il en manquait ; `exportEntityOrFail` lit déjà `EntityRecords.of` à travers la fiche composée et n'est pas réécrit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | migration sans mouvement de données ; un id inconnu est refusé par le geste avec une erreur nommée ; e2e inchangées                                                                                                                                                                                     |
| E6 ✅ | **Bâti le 2026-12-03.** `legal_entities` passe dans son schéma Postgres `legal_entities` (`20261203110000_la_societe_dans_son_schema`, `SET SCHEMA`, `lock_timeout` 5 s, garde finale). Décisions : aucune fonction ne cite la table (`pg_proc.prosrc`, vérifié) ; le déclencheur `legal_entity_never_deleted` suit la table, sa fonction reste dans `public` (elle ne lit que `OLD."id"`) ; la vue de transition `public.legal_entities` est posée, et le SQL de l'image de `dev` y a été rejoué sans échec (§ 8 ter, E6) ; le modèle vit dans `prisma/schema/legal_entities/`, le datasource déclare le schéma ; `prisma-creditor-freeze.ts` qualifié ; les deux écarts de `schema-drift` et l'entrée du registre RGPD (`pending_creditor_account_proposed_by_staff_id`) au nom qualifié ; `MEASURED_SCHEMAS` reçoit le schéma ; le retour est `apps/lfd-api/prisma/rollback/20261203110000_la_societe_dans_son_schema.sql`, joué sur une copie peuplée puis la migration rejouée. **Reste** : retirer la vue `public.legal_entities` par une migration du déploiement suivant                                                                                                                                                                                                                                                                                                                                                              | aucune requête traversante restante ; `lint:cross-schema-join` vert ; e2e inchangées                                                                                                                                                                                                                    |

### 8 bis. Pourquoi retirer les clés (décidé par Hugo le 2026-12-02)

Une société ne se supprime jamais : elle s'archive. Les dix-neuf clés
étrangères ne protègent donc que contre un identifiant inconnu à
l'insertion, et ce refus se tient dans le geste qui écrit, qui lit déjà la
société par le canal (`PrintableIdentity`, `CreditorAccountOf`) avant
d'écrire. C'est la règle des blocs récents (`production`, `delivery`,
`packing`, `cart`, `recurring`, `events`) : un identifiant opaque, sans clé
étrangère. Sans elles, le schéma dédié (E6) ne porte aucune traversée, et
aucune exception écrite n'est nécessaire.

E5 et E6 viennent **après E4**, quand plus personne ne lit la table hors du
bloc. Toutes deux sont des migrations : `vitruve` et `lecteur-de-migrations`
avant le bâti. Les deux fonctions déclenchées du préfixe auront alors quitté
`legal_entities` pour `invoice_issuer` (E2) ; E6 vérifie qu'aucune ne cite
plus la table par son ancien chemin.

## 8 ter. E5 et E6 en détail (écrit le 2026-12-03)

### E5 — retirer les clés

- **Le compte fait foi en base, pas dans le schéma.** Le schéma Prisma porte
  18 relations vers `LegalEntity` (compté le 2026-12-03) ; le § 1 en annonce 19. La migration lit `pg_constraint` (`confrelid = 'legal_entities'::regclass`)
  et le bâti liste les noms trouvés dans la migration elle-même, un
  `ALTER TABLE … DROP CONSTRAINT` nommé par clé — pas de boucle dynamique,
  pour que la relecture voie chaque clé. Elle finit par un garde
  `DO $$ … RAISE EXCEPTION` si une clé vers `legal_entities` subsiste.
- **Les index restent.** Une clé retirée ne retire pas l'index de sa colonne ;
  les colonnes `legal_entity_id` gardent leur `NOT NULL` et leur index.
- **Prisma** : les champs de relation (`legalEntity`, `creditor`) et les
  rétro-relations de `LegalEntity` disparaissent ; le scalaire reste. Aucun
  `include`/`connect` ne doit subsister (vérifié à zéro pour `connect` le
  2026-12-03 ; E4 a retiré les lectures).
- **Le refus d'un identifiant inconnu** passe au geste. Chaque handler qui
  écrit un `legal_entity_id` venu de l'extérieur (choix d'entité à l'écran,
  payload) le lit par le canal (`PrintableIdentity.of` ou `EntityRecords.of`)
  dans la même unité de travail et lève `LegalEntityNotFoundError` (404) s'il
  est inconnu. Un identifiant **recopié** d'une ligne déjà écrite (la facture
  qui reprend celui de son lot) n'est pas relu : il a été vérifié à sa
  source. Une société ne se supprime jamais, donc aucun verrou n'est requis
  entre la lecture et l'écriture.
- **Fenêtre de déploiement** : l'ancienne image ne dépend d'aucune clé (une
  relation Prisma se joint côté client) ; rien à geler.
- **Retour arrière** : `ADD CONSTRAINT … NOT VALID` puis `VALIDATE`, mêmes
  noms, mêmes `ON DELETE`, dans une migration en avant (§ 8 ter bis :
  `apps/lfd-api/prisma/rollback/20261203100000_la_societe_sans_cle_etrangere.sql`).

### E6 — le schéma `legal_entities`

- `CREATE SCHEMA legal_entities; ALTER TABLE public.legal_entities SET SCHEMA
legal_entities;` — les index, CHECK et séquences suivent la table.
- **La fenêtre de déploiement casse l'ancienne image** : elle interroge
  `public.legal_entities` pendant une à deux minutes. La migration crée donc
  une vue de compatibilité `public.legal_entities` (`SELECT *` sur la
  nouvelle table, vue simple donc modifiable), retirée par une migration du
  déploiement suivant. La vue est inscrite et datée dans les écarts admis de
  `schema-drift` s'il le faut.
- `datasource.prisma` déclare `legal_entities` ; le modèle passe dans
  `prisma/schema/legal_entities/` (`lint:prisma-schema-layout`) avec
  `@@schema("legal_entities")`.
- **SQL écrit à la main** : `prisma-creditor-freeze.ts` et toute requête
  `$queryRaw` qui nomme la table sont qualifiées `"legal_entities"."legal_entities"`.
  Les deux fonctions déclenchées du préfixe lisent `invoice_issuer` (E2) ;
  le bâti vérifie par `pg_proc.prosrc` qu'aucune fonction ne cite plus la
  table sans schéma.
- `lint:cross-schema-join` et `context-boundaries` verts ; la matrice du
  CLAUDE.md nomme le schéma du bloc.
- **La fenêtre, éprouvée (2026-12-03)** : sur une base locale migrée jusqu'à
  E5, la table déplacée et la vue posée, le SQL de l'image de `dev` a été
  rejoué à travers `public.legal_entities` — `INSERT … RETURNING` (création
  du dépôt), `findUnique`/`findFirst`, `UPDATE` à verrou optimiste
  (`version`), `UPDATE … first_mandate_issued_at IS NULL` (le registre du
  premier mandat), `SELECT … FOR SHARE` (`prisma-invoice-numbering.ts`),
  `FOR NO KEY UPDATE`, `FOR UPDATE`, la jointure de
  `prisma-unpaid-transfer-invoices.reader.ts`, et un `INSERT … ON CONFLICT
DO UPDATE` (aucun upsert de la société sur `dev`, essayé quand même). Tout
  passe ; les défauts de colonne de la table s'appliquent à travers la vue,
  et un `DELETE` par la vue est refusé par `legal_entity_never_deleted`.

### 8 ter bis. Après contradiction (2026-12-03) — ces points priment

- **Retour arrière = une migration EN AVANT**, jamais `migrate resolve
--rolled-back` (qui ne vaut que pour une migration en échec). Pour E5 : un
  fichier `prisma/rollback/` écrit comme une migration à ajouter, qui (1)
  liste les orphelins (`legal_entity_id` sans société) et s'arrête s'il y en
  a, (2) recrée chaque clé `NOT VALID` avec son nom et son `ON DELETE` réel
  (lu dans `confdeltype` avant E5, recopié dans le fichier), (3) `VALIDATE`.
  Le retour d'E2 commence par la même phrase fausse : il est corrigé dans le
  même lot.
- **Le retour d'E6** est écrit aussi : supprimer la vue, `SET SCHEMA public`,
  puis rétablir `datasource.prisma`, le dossier du modèle et le SQL qualifié.
- **« Une société ne se supprime jamais » devient une règle en base** : E5
  pose un déclencheur `BEFORE DELETE` sur `legal_entities` qui refuse
  (l'interdit remplace la clé `RESTRICT`, il ne descend pas d'un cran).
- **Le refus d'un id inconnu est une liste**, écrite au bâti ici même : pour
  chaque commande de `accounting/` et `payments/` qui porte un
  `legalEntityId`, « écrit et relit par le canal », « écrit un id recopié »
  ou « n'écrit pas ». Les lecteurs locaux (`exportEntityOrFail`) passent au
  canal. La relecture se fait dans l'unité de travail quand le geste en
  ouvre une ; une lecture avant `uow.run` suffit aussi, puisqu'une société
  ne disparaît plus (déclencheur ci-dessus).
- **E6 réécrit les deux écarts de `schema-drift-admitted.json`** au nom
  qualifié ; la vue, invisible au diff, n'y entre pas.
- **La fenêtre se juge contre l'image de `dev`** (E2→E6 partent ensemble) :
  son SQL brut (`prisma-invoice-numbering.ts`, `prisma-unpaid-transfer-
invoices.reader.ts`, verrous `FOR UPDATE`, upserts) est rejoué à travers
  la vue sur le Postgres local avant d'écrire E6.
- **Le compte** : 18 clés (une 19ᵉ a été retirée par
  `20261122180000_le_virement_recu_dans_payment`). Deux colonnes sont
  nullables (`creditor_id`, et celle de `invoice.prisma:270`).
- **La ligne E6 du § 8** ne déplace aucune fonction déclenchée : elles ont
  quitté la table en E2. `test/dev-scenario-scene.ts` (`MEASURED_SCHEMAS`)
  et `datasource.prisma` reçoivent le schéma en E6.

#### La liste (relevée au bâti d'E5, le 2026-12-03)

Chaque geste de `lafoliecoffee/accounting` et `lafoliecoffee/payments` qui
porte un identifiant de société, et ce qu'il en fait. `identityOrFail`
(`PrintableIdentity.of`) et `exportEntityOrFail` (`LegalEntityReader.byId`,
composé sur `EntityRecords.of`) lèvent `LegalEntityNotFoundError` ;
`CreditorReader.snapshot` lit `PrintableIdentity.of`, et son appelant lève la
même erreur sur `null`. Grep hors de ces deux contextes : aucun autre geste
n'écrit l'identifiant (`legal-entities/` écrit la société elle-même).

| Geste (handler)                                                                                                                                      | Identifiant             | Ce qu'il en fait                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------- |
| `set-payer-billing-mode`, `choose-initial-payer-billing-mode`, `cancel-payer-billing-mode`                                                           | choisi à l'écran        | écrit et relit par le canal (`identityOrFail`, via `payer-billing-mode-gesture-support`)     |
| `schedule-billing-mode-dates`, `cancel-billing-mode-dates`                                                                                           | choisi à l'écran        | écrit et relit par le canal (`identityOrFail`)                                               |
| `set-payer-collection-means`, `cancel-payer-collection-means`                                                                                        | choisi à l'écran        | écrit et relit par le canal (`identityOrFail`)                                               |
| `set-bank-collection-limits`, `set-auto-collection`, `set-collection-schedule`, `set-pre-notification`, `set-mandate-defaults`, `set-mandate-scheme` | adresse de la fiche     | écrit et relit par le canal (`identityOrFail`)                                               |
| `set-invoice-prefix`, `set-invoice-payment-terms`, `set-transfer-due-days`                                                                           | adresse de la fiche     | écrit et relit par le canal (`identityOrFail`)                                               |
| `record-bank-transfer`                                                                                                                               | choisi à l'écran        | écrit et relit par le canal (`identityOrFail`)                                               |
| `export-mandates-for-bank`, `export-accounts-for-bank`, `declare-bank-account-known`, `attest-bank-return-check`, `withdraw-bank-return-check`       | adresse de la procédure | écrit et relit par le canal (`exportEntityOrFail`)                                           |
| `abandon-…`, `mark-…-imported`, `record-…-download` (deux exports), `report-…-known`, `reject-…` (mandat, compte)                                    | adresse de la procédure | relit par le canal (`exportEntityOrFail`) ; écrit l'export qu'il retrouve sous cette société |
| `constitute-collection-batches`                                                                                                                      | adresse de la procédure | écrit et relit par le canal (`CreditorReader.snapshot` → `LegalEntityNotFoundError`)         |
| `issue-monthly-invoices` (et le devis de période qui en découle)                                                                                     | adresse de la clôture   | écrit et relit par le canal (`readIssuingParties` → `CreditorReader.snapshot`)               |
| `run-invoice-autopilot`, ouvreurs de payeur (`counter-payer-opener`, `public-payer-opener`)                                                          | —                       | écrit un id recopié de `InvoiceIssuersReader.activeIssuers` (`EntitiesInService`)            |
| `run-collection-autopilot`                                                                                                                           | —                       | écrit un id recopié de `AutoCollectionEntitiesReader.enabled` (`EntitiesInService`)          |
| `issue-card-invoice`                                                                                                                                 | —                       | écrit un id recopié de l'émetteur en service (`activeIssuers`)                               |
| rapprochement d'un remboursement (`refund-reconciler`, l'avoir)                                                                                      | —                       | écrit un id recopié de la facture qu'il corrige                                              |
| frappe d'un mandat (`mint-mandate-support`, `payments`)                                                                                              | —                       | écrit un id recopié du créancier lu (`CreditorReader`, canal)                                |
| `send-mandate`, `generate-collection-test`                                                                                                           | —                       | n'écrit pas d'identifiant de société                                                         |

**Aucun geste n'écrivait un identifiant venu de l'extérieur sans le relire** :
E4 les avait tous passés au canal. E5 n'ajoute donc aucune relecture. Le
refus d'un identifiant inconnu (rien d'écrit) a un test par geste ;
cinq manquaient et sont ajoutés : `set-auto-collection`,
`set-pre-notification` (`collection-schedule.handlers.spec.ts`),
`set-mandate-defaults`, `set-payer-collection-means` et
`cancel-payer-collection-means` (`collection-means.handlers.spec.ts`).
`constitute-collection-batches` n'en a pas : son double `FixedCreditors`
rend le même créancier pour tout identifiant ; `readIssuingParties`, de même
forme, est éprouvé par `closure-issuance.spec.ts`. `exportEntityOrFail` lit
`LegalEntityReader`, la fiche composée par l'application (§ 3) sur
`EntityRecords.of` : elle passe déjà par le canal, et n'a pas été réécrite.

## 9. Contradiction

- **v1** (2026-12-02) : quatre bloquants — le gel du titulaire envoyé dans
  un autre bloc, l'instantané du créancier sans compositeur, deux règles du
  préfixe oubliées, `invoice_issuer` sans propriétaire dans l'ordre annoncé.
- **v2** : levés ; compte des lecteurs refait.
- **v3** : tout le § 1 ouvert dans le code ; trou de concurrence existant
  trouvé et fermé (§ 4.2) ; dix-neuf FK nommées ; CHECK répartis ; routes
  gardées ; scellement vérifié ; faits gardés.

## 9 bis. v3.1 — après la contradiction de la v3 (même jour)

`vitruve` a recompté le § 1 et l'a trouvé juste (19 FK, 13 CHECK, 27
lecteurs, dépôt et registre de la frappe tels que décrits ; aucune vue ni
autre déclencheur ; aucune colonne sortante NOT NULL sans défaut). Ce qui
suit **corrige** les §§ 2 à 8 là où il les contredit.

**a. Déclarer une entité crée ses trois lignes, dans une transaction.**
Après la migration, une entité neuve n'aurait aucune ligne dans
`invoice_issuer` ni dans `entity_collection_settings` : préfixe introuvable,
réglages en 404, instantané impossible. Donc `POST /` (déclarer) appartient à
l'**application** : son handler ouvre l'unité de travail, appelle
`LegalEntities.declare` (geste du bloc, dans la transaction de l'appelant,
comme le canal `Invoices`), puis crée ses deux lignes avec les défauts
**d'aujourd'hui**, écrits dans le code et dans ce plan : pré-notification
14 jours, échéance du virement 15 jours, schéma `B2B`, type `recurrent`,
description vide, prélèvement automatique coupé (délai 1 h), le reste vide.
Le bloc ne sait rien de ces tables. Un lecteur qui ne trouve pas la ligne
lève une erreur **nommée** (« réglages de facturation absents pour
l'entité X »), jamais un 404 générique ni une valeur inventée.

**b. La fiche d'écran est une lecture nommée du bloc.** Les quatre lectures
du § 2.1 ne suffisent pas à recomposer `GET /` et `GET /:id`
(`legal-entity.mapper.ts:67-132`). Le bloc publie **`EntityRecords`** —
une capacité : « la fiche de la société pour l'écran » — qui rend, archivées
comprises : identité, `hasLogo`, `archivedAt`, `isLastActive`, les quatre
derniers caractères du compte, la proposition en attente (auteur, date,
quatre derniers), `creditorIdentityFrozen`, et ce qui manque à la société
pour encaisser. L'application y ajoute ce qui est à elle :
`invoicePrefixFrozen` (une facture existe — elle possède `invoice`),
`missingToInvoice` (identité **et** préfixe), ses réglages. La règle
« dernière entité en service » (`LastActiveLegalEntityError`,
`set-legal-entity-archived.handler.ts:60`) est une règle de la société : elle
va au bloc avec `archive`.

**c. Le verrou de la frappe est `FOR NO KEY UPDATE`, pas `FOR UPDATE`.**
`FOR UPDATE` entrerait en conflit avec le `FOR KEY SHARE` que Postgres prend
à chaque INSERT d'une des dix-neuf tables qui pointent l'entité : une frappe
bloquerait l'émission des factures. `FOR NO KEY UPDATE` (le mode de
l'`UPDATE` du dépôt) sérialise contre `save` sans gêner les clés
étrangères. **`version` ne monte qu'à la première frappe** (quand le gel se
pose) : une frappe ordinaire verrouille sans faire échouer une correction
d'identité qui la suit. `readMintReadiness` entre dans l'unité de travail,
après le verrou ; le commentaire « refus avant tirage »
(`mint-mandate-support.ts:57-62`) se réécrit : un refus annule le gel avec la
transaction.

**d. La prise de numéro ne verrouille plus `legal_entities`.**
`lockedPrefix` (`prisma-invoice-numbering.ts:83-92`) prend aujourd'hui
`name` et le préfixe `FOR SHARE` sur l'entité. Après la découpe : `FOR SHARE`
sur `invoice_issuer` seul (préfixe), et le nom pour le message d'erreur lu
par `PrintableIdentity` **sans verrou**. Numérotation et frappe ne
verrouillent alors jamais la même ligne : pas d'interblocage possible entre
elles.

**e. La porte de propriété est armée en E1 avec une dette comptée.**
`prisma-model-ownership` saurait dès E1 que `LegalEntity` est au bloc, et
les lecteurs ne sont rebranchés qu'en E4. Comme les autres portes du
dépôt : les fichiers sont inscrits (14 au bâti d’E1, le 2026-12-02 : le grep brut de 27 comptait aussi les faits, des champs du domaine, un commentaire et les semis) en **dette décroissante** en E1 (un
fichier nettoyé qui reste inscrit échoue, un fichier neuf qui lit la table
échoue), et la liste est vide à la fin d'E4.

**f. Un e2e change, et c'est dit.** `test/invoice-numbering-guards.e2e-spec.ts:200-203`
écrit `invoicePrefix` sur `legalEntity` pour éprouver le gel ; la colonne
sort du schéma, la suite est **réécrite** sur `invoice_issuer` et éprouve le
déclencheur déplacé, avec le même scénario. Les autres e2e de l'entité
restent inchangées ; la preuve d'E2 se lit ainsi.

Deux autres e2e changent, et c'est dit (décidé au bâti d'E2, 2026-12-02) :
`creditor-account-four-eyes` (« le verrou de version ») éprouvait le verrou de
la société par la pré-notification, qui vit désormais sous la version des
réglages du prélèvement : il l'éprouve par `correctIdentity`.
`first-mandate-ledger` attendait qu'une entité chargée avant la frappe se
sauve après ; avec le § 9 bis c, ce `save` est refusé et le gel reste posé.

**g. L'écart admis s'inscrit tel que la porte le voit.** `prisma migrate
diff` rendra probablement **une** instruction `ALTER TABLE … DROP COLUMN …`
pour la vingtaine de colonnes, plus `DROP INDEX
"legal_entities_invoice_prefix_key"`. La porte compare mot pour mot
(`migration-drift.mjs`, `normalizeStatement`) : en E2, on exécute le diff,
on inscrit **exactement** ce qu'il rend, avec raison et date. L'entrée est
fragile — une migration future qui touche autrement la table la casse —
et c'est voulu : elle force à la relire.

**h. Les colonnes mortes d'une entité neuve** portent les défauts de la
base, pas une recopie ; personne ne les lit, et les CHECK laissés sur elles
les acceptent.

## 10. Questions

| #   | Question                                                               | Qui  | Défaut                               |
| --- | ---------------------------------------------------------------------- | ---- | ------------------------------------ |
| Q1  | Le compte créancier avec la société (et non le prélèvement)            | Hugo | oui                                  |
| Q2  | Les mentions de paiement à la facturation                              | Hugo | oui                                  |
| Q3  | Le trou du § 4.2 se corrige dans ce chantier (et non à part sur `dev`) | Hugo | dans ce chantier ; le test le prouve |
| Q4  | Le nom `legal-entities`                                                | Hugo | oui                                  |
