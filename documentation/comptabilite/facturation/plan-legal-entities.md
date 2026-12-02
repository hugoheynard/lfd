# Plan — le bloc `legal-entities` : la société qui vend et encaisse

> 🧭 **Rattaché à la [carte cible](carte-cible-facturation.md)**, qui prime
> sur ce plan là où ils divergent (§ 4 de la carte).

> 📝 **Plan à valider par Hugo** (écrit le 2026-12-02, branche
> `feat/invoicing`). Aucune ligne n'est bâtie. Migration de données,
> frontière, argent (comptes créanciers) : il passe par `vitruve` avant Hugo
> (CLAUDE.md, § 9 bis). **v2 après `vitruve`** (même jour) : le § 5 bis
> prime.
>
> Décidé avec Hugo le 2026-12-02 : l'entité émettrice ne vit ni dans
> l'application ni dans la facture, mais dans un **petit bloc à la racine**,
> comme `staff/`. C'est le **lot préalable** du bloc `invoicing`
> ([`plan-bloc-invoicing.md`](plan-bloc-invoicing.md)), dont il remplace les
> §§ 7.1 et 7.9 a/b sur l'entité.

# Partie 1 — En simple

L'**entité émettrice** est la société au nom de laquelle on vend et on
encaisse : son nom, son SIREN, sa TVA, son adresse, son logo, ses comptes
bancaires. Aujourd'hui, une seule table la décrit, `legal_entities`, et elle
mélange quatre sujets :

| Sujet               | Exemples                                                                              | Qui en a besoin                                                 |
| ------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **La société**      | nom, forme, SIREN, TVA, capital, adresse, logo, en service                            | la facture, le prélèvement, la boutique (mentions), les exports |
| **Sa banque**       | ICS, IBAN scellé, compte proposé et confirmé à deux                                   | le prélèvement, le virement (IBAN sur la facture)               |
| **Sa facturation**  | préfixe de numéro et son gel, pénalités, indemnité, escompte, échéance du virement    | la facture seule                                                |
| **Son prélèvement** | pré-notification, calendrier, coupure de dépôt, plafonds, automatisme, type de mandat | le prélèvement seul                                             |

Les deux premiers sujets appartiennent à **la société**. Les deux derniers
sont des **réglages d'un métier** qui l'utilise. Le plan les sépare :

```mermaid
flowchart TB
  LE["legal-entities<br/>la société et sa banque"]
  INV["invoicing<br/>préfixe, gel, mentions, échéance"]
  APP["lafoliecoffee<br/>réglages du prélèvement"]
  PAY["payment<br/>(demain : le prélèvement)"]
  INV -->|lit l'identité imprimable| LE
  APP -->|lit l'identité et le compte créancier| LE
  PAY -.->|demain| LE
```

- **Le bloc est petit, et c'est voulu** : une notion, ses règles (SIREN
  valide, identité complète, compte bancaire confirmé par deux personnes,
  archivage), plusieurs lecteurs. C'est la forme de `staff/` pour les
  personnes.
- **Personne n'y écrit en direct** : l'écran Comptabilité › Entités
  juridiques passe par lui.
- **Il ne sait rien de qui le lit.**
- Pour l'équipe, rien ne change à l'écran : les mêmes cartes, rangées
  pareil ; seules les routes derrière changent de bloc.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-02, branche `feat/invoicing` = `dev`)

- **Le modèle** `LegalEntity` (`prisma/schema/public/accounting.prisma:75`,
  table `public.legal_entities`) porte : identité (`name`, `legal_form`,
  `siren` unique, `rcs`, `vat_number`, `share_capital_cents`, adresse,
  `country_code`), banque (`ics` unique, `creditor_iban` /
  `creditor_iban_sealed`, `creditor_bic`, titulaire et adresse du compte, et
  les mêmes en `pending_creditor_*` avec `…_proposed_by_staff_id` /
  `…_proposed_at`), prélèvement (`mandate_contract_description`,
  `mandate_payment_type`, `mandate_scheme`, `first_mandate_issued_at`,
  `pre_notification_days`, `auto_collection_enabled`,
  `auto_collection_delay_hours`, `collection_days_after_closure`,
  `deposit_cutoff_business_days`, `deposit_cutoff_time`), facturation
  (`transfer_due_days_after_issue`, `invoice_late_penalty_rate_bp`,
  `invoice_recovery_indemnity_cents`, `invoice_early_payment_discount`,
  `invoice_prefix` unique), `logo_key`, `archived_at`, et un `version`
  (verrou optimiste) commun à tout.
- **Dix-huit relations entrantes** (déclarées sur le modèle) : mandats, lots
  de prélèvement et leur automatisme, factures, compteur, issues du mois et
  carte, automatisme des factures, exports bancaires (mandats, comptes),
  comptes bancaires connus, contrôles de retours, dates des modes de
  facturation, modes des payeurs, moyens des payeurs, plafonds bancaires
  (`legal_entity_bank_limits`), devis de période et leur compteur.
- **L'agrégat** `accounting/domain/entities/legal-entity.ts` (1 065 lignes)
  porte tous les gestes : `declare`, `correctIdentity`, `moveTo`,
  `attachLogo` / `detachLogo`, `assignCreditorIdentifier`,
  `setCreditorAccount` / `confirmCreditorAccount` /
  `cancelPendingCreditorAccount` (le compte à deux personnes),
  `setPreNotificationDays`, `setTransferDueDays`, `setBankCollectionLimits`,
  `setCollectionSchedule`, `setAutoCollection`, `setInvoicePaymentTerms`,
  `setInvoicePrefix`, `setMandateDefaults`, `changeMandateScheme`,
  `archive` / `restore`, et les lectures `invoiceSellerFacts`,
  `creditorSnapshot`, `canCollect`, `missingToCollect`.
- **Qui lit ou écrit la table en Prisma** (hors client généré et tests) :
  dans `accounting/infrastructure/` — `prisma-legal-entity.repository.ts`,
  `prisma-legal-entity.reader.ts`, `prisma-legal-entity-logo.reader.ts`,
  `prisma-creditor.reader.ts`, `prisma-invoice-issuers.reader.ts`,
  `prisma-invoice-numbering.ts`, `prisma-first-mandate-ledger.ts`,
  `prisma-auto-collection-entities.reader.ts`,
  `prisma-unpaid-transfer-invoices.reader.ts` ; hors d'`accounting/` —
  `account/infrastructure/transfer-payers.projection.ts`,
  `growth/infrastructure/sales-sheet-steps.batch.ts` ; et `dev/seeding/`
  (trois fichiers).
- **Les écrans** : dix contrôleurs d'`accounting/http/` citent l'entité
  (`admin-legal-entities`, `admin-legal-entity-banking`,
  `admin-legal-entity-documents`, `admin-creditor-account-review`, les
  exports bancaires, les modes de facturation, les moyens des payeurs, les
  virements).
- **Un déclencheur** sur la table : `legal_entity_invoice_prefix_frozen`
  (lit `invoice` ; migration `20261022160000_le_prefixe_de_numero`). La table
  apparaît dans 28 migrations.

## 2. Le découpage

### 2.1 `legal-entities/` — la société et sa banque

```
src/legal-entities/
├── entity/        l'agrégat LegalEntity : identité, adresse, logo,
│                  en service / archivée ; ses gestes et l'écran
├── creditor/      le compte créancier : ICS, IBAN scellé, compte proposé
│                  puis confirmé par une autre personne
└── channels/
    ├── readings/  PrintableIdentity, CreditorAccountOf, EntitiesInService,
    │              EntityLogo — une lecture par capacité
    └── facts/     legal_entity.declared, .identity_corrected, .archived,
                   .restored, .creditor_account_confirmed
```

Propriétaire de `public.legal_entities` — la table **reste**, avec son id ;
les colonnes des autres sujets y deviennent **mortes** (§ 3), jamais
supprimées.

Le compte créancier reste avec la société, et non avec le prélèvement :
l'IBAN s'imprime aussi sur la facture au virement, et la confirmation à deux
personnes est une règle de **la société** (« qui peut changer notre
banque ? »), pas d'un moyen de paiement. C'est aussi le tri de
`payment/le-prelevement-dans-payment.md` § 1 : côté émetteur, `payment` ne
garde rien et reçoit le compte au moment du fichier.

Matrice : `legal-entities` n'importe que `platform` et `staff`
(autorisation de l'éditeur, identité de qui propose et confirme). `invoicing`,
`lafoliecoffee` et demain `payment` le lisent par **port uniquement** ;
`legal-entities → *` interdit. `mail` : non — un avis de changement de
compte, s'il en faut un, est un fait que l'application écoute.

### 2.2 `invoicing/issuers/` — la facturation de l'entité

Nouvelle table `public.invoice_issuer` (propriétaire `invoicing`) :
`legal_entity_id` (clé, opaque), `invoice_prefix` (unique), le gel,
`late_penalty_rate_bp`, `recovery_indemnity_cents`,
`early_payment_discount`, `transfer_due_days_after_issue`, et les réglages de
la facture libre. Le déclencheur du gel s'y rattache et lit `invoice` — deux
tables du même bloc. Gestes : `setInvoicePrefix`, `setInvoicePaymentTerms`,
`setTransferDueDays`.

C'est le § 7.9 a du plan `invoicing` (le préfixe au bloc), élargi aux
mentions de paiement : ce sont des **mentions de la facture**, que seule la
facture lit (`invoiceSellerFacts`).

### 2.3 `lafoliecoffee/accounting/` — les réglages du prélèvement

Nouvelle table `public.entity_collection_settings` (propriétaire
l'application, tant qu'elle prélève) : `legal_entity_id`,
`mandate_contract_description`, `mandate_payment_type`, `mandate_scheme`,
`first_mandate_issued_at`, `pre_notification_days`, l'automatisme, le
calendrier, la coupure de dépôt. `legal_entity_bank_limits` reste où il est,
à l'application. Gestes : `setPreNotificationDays`, `setCollectionSchedule`,
`setAutoCollection`, `setBankCollectionLimits`, `setMandateDefaults`,
`changeMandateScheme`, et l'écriture de `first_mandate_issued_at`.
`canCollect` / `missingToCollect` se composent ici, en lisant le compte
créancier par le canal.

Le jour où le prélèvement rejoint `payment`, cette table le suit ; ce plan
ne le préjuge pas.

## 3. La migration : copier, basculer, laisser mortes

Tout sur la branche ; la branche part entière.

1. **Additive** : créer `invoice_issuer` et `entity_collection_settings`,
   `INSERT … SELECT` depuis `legal_entities` (une ligne par entité, mêmes
   valeurs). Recréer le gel du préfixe sur `invoice_issuer` ; retirer celui
   de `legal_entities` (un déclencheur retiré n'efface aucune donnée).
2. **Bascule** : les trois agrégats lisent et écrivent leur table. Les
   colonnes copiées de `legal_entities` ne sont plus lues **ni écrites**.
3. **Les colonnes mortes restent** (pas de suppression en production, § 0
   du CLAUDE.md). Une porte (extension de `prisma-model-ownership`) refuse
   toute lecture ou écriture d'une colonne déclarée morte, sans quoi une
   valeur périmée reviendrait par un lecteur oublié.
4. Le `version` de `legal_entities` ne garde que les gestes de la société ;
   chaque table neuve a le sien. Deux gestes qui se gênaient (un changement
   de pré-notification et une correction d'adresse) ne se gênent plus — c'est
   voulu.

⚠️ L'unicité de `invoice_prefix` passe d'une table à l'autre. La migration
crée l'index unique sur `invoice_issuer` **avant** de recopier, pour qu'une
copie fautive échoue au lieu de passer.

## 4. Les traversées qui restent

Les dix-huit relations entrantes vers `legal_entities` pointent désormais
une table d'un autre bloc. Elles restent, **exception écrite** : une entité
ne se supprime jamais (archivage seulement), le risque couvert par la FK est
nul, et les retirer serait une migration pour aucun gain. La liste exacte
(nom de contrainte, table, propriétaire) est le **lot E0** ; la porte qui
compte les FK traversantes (plan `invoicing`, § 7.9 i) les inscrit.

## 5. Les lots

| Lot | Contenu                                                                                                                                                                                                  | Preuve                                                                                            |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| E0  | Recenser les dix-huit FK (contraintes SQL), chaque lecteur de chaque colonne, les déclencheurs et vues qui citent `legal_entities`                                                                       | la liste, relue                                                                                   |
| E1  | Bloc vide `src/legal-entities/` ; portes armées (`context-boundaries`, `prisma-model-ownership`, `journal-tracked`) ; matrice du CLAUDE.md                                                               | import interdit écrit exprès : rouge                                                              |
| E2  | Migration additive (§ 3, 1) ; les trois agrégats découpés de `LegalEntity` ; gestes et contrôleurs répartis ; lectures nommées                                                                           | e2e Entités juridiques, compte créancier à deux, préfixe gelé, réglages du prélèvement inchangées |
| E3  | Lecteurs hors bloc rebranchés sur les lectures nommées (`prisma-creditor.reader`, `prisma-invoice-issuers.reader`, `transfer-payers.projection`, `sales-sheet-steps.batch`…) ; porte des colonnes mortes | portes vertes ; `pain.008` du lot de test identique                                               |
| E4  | Le bloc `invoicing` (B0→) lit l'identité par `PrintableIdentity` et le logo par `EntityLogo` au lieu de les recevoir de l'application                                                                    | spécimens de facture identiques                                                                   |

E0 à E3 précèdent B1 du plan `invoicing`. E4 se fond dans son B5.

## 5 bis. Après contradiction (même jour) — ce qui remplace les §§ 1 à 5

`vitruve` a relu le plan contre le code : quatre bloquants. Ce paragraphe
**prime** sur ceux qui précèdent.

**a. `first_mandate_issued_at` reste à la société.** Le gel du créancier
imprimé en dépend : `assertIdentityKept` refuse de changer le titulaire ou
l'adresse du compte dès qu'un premier mandat est frappé
(`legal-entity.ts:559-575`). C'est une règle **de la société** (« ce que nos
débiteurs ont autorisé »), pas du prélèvement. La colonne reste dans
`legal_entities` ; le bloc expose le geste `CreditorFreeze.markFirstMandateIssued(entityId)`,
que l'application appelle **dans la transaction** où elle frappe le mandat,
avec l'écriture atomique d'aujourd'hui (`prisma-first-mandate-ledger.ts:24`,
`updateMany … where firstMandateIssuedAt: null`) déménagée dans le bloc. Le
compte créancier et ce gel gardent **le même verrou optimiste** (`version`) :
un compte confirmé pendant qu'un mandat est frappé reste un conflit.

**b. `creditorSnapshot()` se compose dans l'application.** Il rassemble
aujourd'hui l'identité, la banque, les réglages du prélèvement et
`transferDueDaysAfterIssue` (`legal-entity.ts:860-889`). Après la découpe,
l'application le compose dans **la même unité de travail** à partir de
deux lectures nommées (`CreditorAccountOf` du bloc, l'échéance au virement
d'`invoice_issuer`) et de ses propres réglages ; `missingToCollect` aussi.
Les lectures nommées s'exécutent dans la transaction ambiante (comme le
canal `Invoices`, plan `invoicing` § 7.5) : une seule photographie.
L'arête `lafoliecoffee → invoicing` (port) est déjà dans la matrice du plan
voisin.

**c. Les trois règles du préfixe déménagent ensemble.** Il y en a trois, pas
une : `invoice_prefix_of_entity` (chaque INSERT d'`invoice` relit le préfixe
`FOR SHARE`), la relecture `FOR SHARE` de `prisma-invoice-numbering.ts:83-87`,
et `legal_entity_invoice_prefix_frozen` (migration
`20261022160000_le_prefixe_de_numero`, l. 55-93). Les trois sont réécrites
sur `invoice_issuer` **dans la même migration**, avec le CHECK de forme
(`legal_entities_invoice_prefix_shape`, `^[A-Z]{2,6}$`) et l'index unique.
Sinon, le premier préfixe changé ferait refuser toute facture par un
déclencheur qui lirait encore la colonne morte. Schéma unique pour les deux
plans : clé `legal_entity_id` (le plan `invoicing` § 7.9 a disait `id`, il
s'aligne).

**d. `invoice_issuer` naît à l'application, et déménage avec la facture.**
Le bloc `invoicing` n'existe qu'à son B1 et ne possède `invoice` qu'à son
B5. Donc : E2 crée `invoice_issuer` **propriété de
`lafoliecoffee/accounting/`** (où vivent aujourd'hui `invoice` et le
compteur) ; elle passe à `invoicing` en B5, avec `invoice` et le compteur,
sans migration (seul le propriétaire change).

**e. Les lecteurs, comptés** (grep du 2026-12-02 sur `prisma.legalEntity`,
`legalEntity: {`, `.legalEntity`, `legal_entities`, hors client généré et
tests — 27 fichiers) :

| Où                           | Fichiers                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accounting/infrastructure/` | `prisma-legal-entity.repository.ts`, `prisma-legal-entity.reader.ts`, `prisma-legal-entity-logo.reader.ts`, `prisma-creditor.reader.ts`, `prisma-invoice-issuers.reader.ts`, `prisma-invoice-numbering.ts`, `prisma-first-mandate-ledger.ts`, `prisma-auto-collection-entities.reader.ts`, `prisma-unpaid-transfer-invoices.reader.ts`, `prisma-collection-batch.reader.ts`, `prisma-invoice-periods.reader.ts`, `chorus-deposit-rows.ts` |
| `accounting/` ailleurs       | `record-collection-test-bank-account-download.handler.ts`, `admin-collection-tests.controller.ts`, huit `domain/events/*.events.ts` (à ouvrir en E0 : lecture de la table ou simple champ de charge utile)                                                                                                                                                                                                                                |
| hors `accounting/`           | `account/infrastructure/transfer-payers.projection.ts`, `growth/infrastructure/sales-sheet-steps.batch.ts`                                                                                                                                                                                                                                                                                                                                |
| `dev/seeding/`               | `accounting.seed.ts`, `brand-logo.ts`, `invoice-entity.seed.ts`                                                                                                                                                                                                                                                                                                                                                                           |

E0 se réduit à ouvrir les huit fichiers d'événements et à nommer, pour
chacun des autres, la lecture nommée qui le remplace.

**f. Les colonnes mortes sortent du schéma Prisma**, au lieu d'une porte
par colonne. Elles restent en base (pas de suppression en production) mais
quittent `accounting.prisma` ; l'écart est inscrit dans
`prisma/schema-drift-admitted.json`, que la porte `schema-drift` lit déjà.
Le client généré ne les connaît plus : aucune lecture, implicite ou non,
n'est possible. Une porte neuve n'est pas nécessaire.

**g. `legal_entity_bank_limits`** est hydraté aujourd'hui dans l'agrégat de
la société (`legal-entity.mapper.ts:38`). Il passe à l'agrégat des réglages
du prélèvement (application), qui le charge avec `entity_collection_settings`.

**h. Irréversible une fois servi.** Après la copie et la bascule, les
tables neuves divergent des colonnes mortes. Revenir en arrière demanderait
de recopier dans l'autre sens : c'est pourquoi la branche ne part qu'entière
et verte, et qu'aucun lot ne se déploie seul.

**i. Ordre, recalé** : E0 → E1 → B0 (plan `invoicing`) → B1 → E2 → E3 →
B2… → B5 (dont E4 et le déménagement d'`invoice_issuer`) → B6.

## 6. Questions

| #   | Question                                                                   | Qui  | Défaut                      |
| --- | -------------------------------------------------------------------------- | ---- | --------------------------- |
| Q1  | Le compte créancier avec la société (et non le prélèvement)                | Hugo | oui (§ 2.1)                 |
| Q2  | Les mentions de paiement (pénalités, indemnité, escompte) à la facturation | Hugo | oui (§ 2.2)                 |
| Q3  | Les colonnes mortes gardées, une porte refusant leur lecture               | Hugo | oui                         |
| Q4  | Le nom `legal-entities`                                                    | Hugo | oui, c'est celui de l'écran |
