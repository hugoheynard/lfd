# L'export comptable du mois (journal VE3)

> ✅ Bâti (X1–X4). Demande du DAF et du cabinet Necoh (fil « MATRICE — Pour
> Hugo », 2–3 décembre 2026) : un fichier d'écritures par mois plutôt que les
> PDF de factures un par un dans INGENEO. Comptes décidés par Hugo le
> 2026-12-04. **Le format n'a pas encore été validé par Necoh** (§ 5).

## 1. En deux mots

Dans le back-office, **Comptabilité › Récap des factures**, le bouton
« Export comptable du mois » télécharge un CSV pour une entité émettrice et un
mois. Chaque facture ou avoir émis ce mois-là y devient une **écriture
équilibrée** : le client au TTC, le produit au HT par taux, la TVA par taux.

```mermaid
flowchart LR
    F[Factures et avoirs émis du mois] --> E[Une écriture par pièce]
    E --> C["C-CLIENT : TTC"]
    E --> P["70140x : HT par taux"]
    E --> T["44570x : TVA par taux"]
    C --> X[CSV VE3-AAAA-MM.csv]
    P --> X
    T --> X
```

Exemple, une facture de 100 € HT à 20 % :

| Journal | Date       | N° pièce         | Compte          | Libellé            | Débit  | Crédit |
| ------- | ---------- | ---------------- | --------------- | ------------------ | ------ | ------ |
| VE3     | 02/12/2026 | FA-…-2026-000123 | C-JACQUESCHIRAC | JACQUES CHIRAC SAS | 120,00 |        |
| VE3     | 02/12/2026 | FA-…-2026-000123 | 701400          | JACQUES CHIRAC SAS |        | 100,00 |
| VE3     | 02/12/2026 | FA-…-2026-000123 | 445700          | JACQUES CHIRAC SAS |        | 20,00  |

Un avoir (type 381) inverse débit et crédit, sous son propre numéro.

## 2. Les règles

### 2.1 Les comptes

| Taux  | Produit (BTOB - ventes PF) | TVA collectée |
| ----- | -------------------------- | ------------- |
| 20 %  | 701400                     | 445700        |
| 10 %  | 701401                     | 445701        |
| 5,5 % | 701402                     | 445702        |

- **Compte client** : le code figé du payeur
  ([`codes-comptables-des-clients.md`](codes-comptables-des-clients.md)), jamais
  recalculé de la raison sociale. Un client du mois sans code refuse l'export
  (409, les clients nommés).
- **Livraison** : dans le 70140x de son taux, avec les marchandises.
- Les tables sont une constante du domaine
  (`lafoliecoffee/accounting/domain/services/ledger-accounts.ts`). Rien ne les
  aligne sur les taux du référentiel : un taux vendu sans compte **refuse
  l'export du mois entier** (409, la pièce et le taux nommés) jusqu'à ce
  qu'un commit ajoute la ligne. Jamais de compte par défaut. Le taux se
  compare en pourcentage tel qu'écrit (`20`, `10`, `5.5`).
- **Qui décide de quel compte** :

  | Compte                   | Décidé par                 | Constante                    |
  | ------------------------ | -------------------------- | ---------------------------- |
  | `44570x` (TVA collectée) | la société                 | `ENTITY_VAT_ACCOUNTS`        |
  | `VE3` (journal)          | la société et le cabinet   | `ENTITY_VAT_ACCOUNTS`        |
  | `70140x`                 | l'application              | `LFC_BTOB_SALES_ACCOUNTS`    |
  | `C-…` (client)           | la comptabilité, à l'écran | table `payer_ledger_account` |

  `invoicing` n'en porte aucun. **Dette datée du 2026-12-04** : le jour où une
  seconde application émet sous la même entité, la TVA et le journal passent
  à `legal-entities`, chaque application déclare ses comptes, et un export
  par société les assemble.

- **L'export lit les pièces d'une société ET d'une application.** Chaque
  pièce porte l'application qui l'a vendue (`invoice.issuing_application`,
  figée à l'émission, recopiée par l'avoir) ; `EntityMonthLedger.of(société,
application, année, mois)` filtre en base, et le handler de l'export ne
  demande que `lafoliecoffee` (`LAFOLIECOFFEE_ISSUING_APPLICATION`) : les
  comptes `LFC_BTOB_SALES_ACCOUNTS` ne valent que pour ses pièces, qui
  partent toutes en « BTOB - ventes PF ». Une seule application émet
  aujourd'hui (le `CHECK invoice_issuing_application_known` n'en admet
  qu'une) : l'écran ne propose pas de choix.

### 2.2 Les montants

Lus sur la pièce figée, jamais recalculés : HT d'un taux =
`taxableBaseCents` (remises et frais compris), TVA = `vatCents`, TTC =
`total_ttc_cents`. Chaque pièce est contrôlée au centime (Σ HT, Σ TVA,
HT + TVA = TTC) ; une pièce qui ne le tient pas refuse l'export (500,
nommée), comme une pièce illisible ou une date illisible.

- Une ligne produit ou TVA à 0 n'est pas écrite.
- Une pièce à 0 € écrit sa seule ligne client, à 0,00 au débit.
- Un avoir, rangé en positif, inverse débit et crédit sans changer de signe.
- Ordre des lignes d'une pièce : client, puis les produits par taux, puis les
  TVA par taux. Les pièces suivent l'ordre des rangs.

### 2.3 Le périmètre

- Les pièces 380 et 381 dont `issued_on` tombe dans le mois civil, pour une
  entité. Un mois se réexporte à l'identique ; le doublon se juge chez le
  cabinet, sur le numéro de pièce.
- **BTOC à part** : l'émission refuse un acheteur sans SIREN ni numéro de TVA,
  donc aucun particulier n'a de facture émise. Le chiffre d'affaires des
  particuliers n'est dans aucun fichier.

### 2.4 Le format

`;`, virgule décimale, UTF-8 avec BOM, fins de ligne CRLF, date `JJ/MM/AAAA`,
en-tête `Journal;Date;N° pièce;Compte;Libellé écriture;Débit;Crédit`.

## 3. Où ça vit

```mermaid
sequenceDiagram
    participant BO as Back-office (ledger-export-bar)
    participant C as AdminLedgerExportController
    participant H as ExportLedgerHandler
    participant LE as EntityNames (legal-entities)
    participant I as EntityMonthLedger (invoicing)
    BO->>C: GET /admin/accounting/ledger-export?entity&month
    C->>H: ExportLedgerQuery
    H->>LE: la société existe-t-elle ?
    H->>I: les pièces du mois, ventilées par taux
    H->>H: ledgerEntries puis ledgerCsv
    C-->>BO: text/csv, VE3-AAAA-MM.csv
```

- **Lecture** : `invoicing/channels/readings/entity-month-ledger.ts`, implémentée
  par `prisma-entity-month-ledger.ts` en une requête ; la ventilation est
  relue avec les schémas de l'émission.
- **Calcul** : `lafoliecoffee/accounting/domain/services/ledger-entries.ts` et
  `ledger-csv.ts` (sur `platform/csv/csv-cells.ts`), purs.
- **HTTP** : `admin-ledger-export.controller.ts`, `@AdminSurface("b2b_accounting")`.
  L'en-tête `text/csv` n'est posé qu'après le succès : un refus part en JSON.
  Refus : 400 mois mal formé, 403 sans la permission, 404 entité inconnue,
  409 taux ou client sans compte, 500 pièce abîmée.
- **Back-office** : `comptabilite/recap-des-factures/ledger-export-bar/`, choix
  de l'entité (présélectionnée s'il n'y en a qu'une) et du mois (le précédent
  d'abord) ; un refus affiche le message du serveur.

## 4. Les tests

Unitaires du calcul et du CSV (`domain/services/__tests__/ledger-*.spec.ts`),
du handler (`application/queries/__tests__/export-ledger.handler.spec.ts`),
e2e `test/accounting-ledger-export.e2e-spec.ts`, spec du bouton.

## 5. Reste à faire

- **Faire valider le format par Necoh** sur un premier fichier réel : BOM,
  `;`, et la ligne client à 0,00 d'une pièce offerte.
- Le fichier des particuliers (comptes 70141x) : non décidé.
- Le message du 404 (`LegalEntityNotFoundError`) nomme le cas, pas le geste de
  sortie.
- Les autres exports CSV posés par `@Header("Content-Type", "text/csv")`
  (dont `admin-cycle-statements.controller.ts`) étiquettent aussi leurs
  erreurs en CSV : à corriger à part.
