# Plan — la pièce dit quelle application l'a vendue

> 📐 Plan du 2026-12-10, demandé par Hugo (« on fait ça »). Prépare
> l'export comptable multi-application
> ([`export-comptable-ve3.md`](export-comptable-ve3.md), § 2.1 : « une pièce
> ne dit pas quelle application l'a vendue »).

## 1. En deux mots

Toutes les applications facturent dans la même table `invoice`, sous une
seule suite de numéros par société. Aujourd'hui une pièce ne dit pas **qui
l'a vendue** ; le jour où une seconde application émettra sous la même
société, on ne pourra plus séparer ses ventes, ni les envoyer sur ses
comptes 70xxx. Une pièce étant figée, ce qu'elle n'a pas dit à l'émission,
elle ne le dira jamais : la colonne doit exister **avant** la seconde
application.

```mermaid
flowchart LR
    A[La Folie Coffee] -->|"demande : application = lafoliecoffee"| I[invoicing]
    B[Application future] -->|"demande : application = ..."| I
    I --> T[(invoice.issuing_application)]
    T --> X[Export du mois : filtre par application]
```

## 2. Les règles

- **Colonne** `invoice.issuing_application TEXT NOT NULL`, valeur opaque pour
  `invoicing` (il ne l'interprète pas, il la recopie). Valeurs admises par un
  `CHECK` : `'lafoliecoffee'` seulement ; une application nouvelle l'étend
  par migration, en même temps qu'elle déclare ses comptes.
- **Les pièces existantes** valent toutes `lafoliecoffee` : c'est la seule
  application qui a jamais appelé `Invoices` (une seule classe l'injecte,
  `OrderInvoiceRequests`, tenu par un test d'architecture).
- **Pas de défaut permanent, retiré en trois temps** (release, CLAUDE.md
  § 0). Déploiement 1 : la colonne naît avec `DEFAULT 'lafoliecoffee'`, qui
  remplit l'existant et laisse l'ancien code émettre pendant la bascule ; le
  nouveau code pose la valeur lui-même. Déploiement 2, une fois le code en
  production : le défaut est retiré, et une émission qui oublierait
  l'application échoue en base au lieu d'être classée La Folie Coffee en
  silence (« pas de valeur inventée »). Postgres garde la valeur des lignes
  existantes après le retrait du défaut.
- **Immuabilité** : ajouter une colonne à défaut constant ne réécrit aucune
  ligne et ne déclenche pas `invoice_immutable` ; celui-ci compare
  `to_jsonb(NEW)` à `to_jsonb(OLD)` et couvre la colonne neuve sans être
  réécrit — précédent exact : `20261205140000_la_facture_rien_a_payer`.
- **Un avoir hérite** de l'application de la facture qu'il corrige : le
  domaine le recopie (`Invoice.creditNote`), la demande d'avoir ne la porte
  pas. Un `CHECK` ne lit pas une autre ligne : l'égalité est tenue par le
  domaine et un test, pas par la base.
- **La demande** : `InvoiceRequest` gagne `issuingApplication` ;
  `OrderInvoiceRequests` la pose à `lafoliecoffee`. Value object
  `IssuingApplication` dans `invoicing` (forme : valeur connue).
- **L'export VE3** lit les pièces d'une entité **et d'une application** :
  `EntityMonthLedger.of(legalEntityId, application, year, month)`. Les
  comptes `LFC_BTOB_SALES_ACCOUNTS` ne s'appliquent qu'aux pièces
  `lafoliecoffee`. L'écran ne change pas (une seule application) ; les cases
  à cocher viendront avec la seconde.

## 3. Migrations

Déploiement 1, additif :

```sql
SET lock_timeout = '5s';
ALTER TABLE "public"."invoice"
    ADD COLUMN "issuing_application" TEXT NOT NULL DEFAULT 'lafoliecoffee';
ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_issuing_application_known"
    CHECK ("issuing_application" IN ('lafoliecoffee'));
```

Déploiement 2, après la mise en production du code A1 :

```sql
ALTER TABLE "public"."invoice"
    ALTER COLUMN "issuing_application" DROP DEFAULT;
```

Retour arrière : `prisma/rollback/<migration>.sql` pour chacune (remettre le
défaut ; retirer la contrainte puis la colonne).

## 4. Les lots

| Lot | Contenu                                                                                               | Vérification                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| A1  | Migration + rollback, schéma Prisma, VO, `Invoice.issue`/`creditNote`, mapper, `OrderInvoiceRequests` | unitaires (avoir hérite, valeur inconnue refusée) ; e2e d'émission existants verts           |
| A2  | `EntityMonthLedger` filtre par application, handler de l'export                                       | e2e de l'export : une pièce d'une autre application n'y entre pas (valeur posée par la base) |
| A2b | Migration de retrait du défaut, après A1 en production                                                | e2e d'émission verts sans défaut                                                             |
| A3  | Doc d'état : `le-bloc-invoicing.md` et `export-comptable-ve3.md` mis à jour, ce plan retiré           | `doc-orphans`, `doc-references`                                                              |

## 5. Ce qui n'est pas tranché

- A2 dépend de la seconde valeur pour s'éprouver en e2e : le test pose une
  valeur hors `CHECK`, impossible — il faudra soit élargir le `CHECK` en
  test, soit éprouver le filtre par l'unitaire du handler seulement.

## 6. Ce que `vitruve` a objecté (2026-12-10), et ce qui est tranché

Aucun bloquant (déclencheur, défaut, héritage par l'avoir vérifiés). Sérieux,
tous intégrés :

1. **Une seule liste des applications : le `CHECK`.** Le value object
   `IssuingApplication` ne valide qu'une **forme** (slug non vide,
   `[a-z][a-z0-9-]*`) ; `invoicing` ne tient aucun registre et n'interprète
   pas la valeur. Une application nouvelle étend le `CHECK` par migration et
   déclare ses comptes chez elle.
2. **Le champ est requis sur toute la chaîne**, jamais optionnel : contrat du
   canal `InvoiceHeader`/`InvoiceRecord`, `INVOICE_HEADER_SELECT`,
   `invoiceRecordOf`, `InvoiceSource`, `toInvoiceCreate`, `toInvoiceState`,
   `invoicesOfRecords`. Un test émet un avoir sur une facture **relue par le
   canal** et vérifie qu'il porte son application.
3. **Ni imprimée ni dans le Factur-X** : l'application est une donnée de
   gestion, pas une mention légale. La fixture PDF stricte
   (`invoice-v2-fixture.ts`) prend `.default('lafoliecoffee')`, comme
   `nothingDue`.
4. **A2 se prouve ainsi** : unitaire du handler (il demande la bonne
   application) et e2e où les pièces La Folie Coffee entrent dans l'export ;
   une pièce d'une autre application est impossible tant que le `CHECK` n'en
   admet qu'une.
5. **A2b recense ce qu'il casse** : les e2e qui écrivent `invoice` en Prisma
   brut (`invoice-numbering-guards`, `invoice-v1-cleanup-migration`,
   `invoice-nothing-due`) et les pièces bâties à la main
   (`test/hand-built-invoice.ts`, appels directs à `Invoice.issue` /
   `creditNote`) posent la valeur **dès A1**, pour qu'A2b ne retire qu'un
   défaut. La pièce-spécimen (`specimen-invoice.ts`) vaut `lafoliecoffee`,
   seule application.

Mineurs intégrés : le schéma Prisma porte `@default("lafoliecoffee")` en A1
(porte `schema-drift`) et le perd en A2b ; les seeds de dev émettent par
`OrderInvoiceRequests` et n'ont rien à faire ; le retour arrière d'A1 ne se
joue qu'avec le code d'avant A1.
