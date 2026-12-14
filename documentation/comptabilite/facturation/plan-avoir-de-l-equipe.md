# Plan — l'avoir émis par l'équipe (P8)

> 🔄 **Rouvert par Hugo le 2026-12-13**, avec ce cadre : l'avoir est
> **complémentaire du pointage**, c'est **un second rattrapage, après
> contestation**. Le pointage corrige avant la facture, l'avoir corrige après.
> Lire d'abord le § 18, qui en tire les conséquences. Le § 17 dit pourquoi le
> plan avait été mis de côté le 2026-11-29 (le modèle du prélèvement). Rien
> n'est bâti. Les §§ 1 à 16 décrivent la voie complète (B) et ne font foi que
> là où le § 18 ne les contredit pas.
>
> **Plan, 2026-11-29, à contredire par `vitruve`** : il touche à l'argent
> (TVA, prélèvement, facture), donc il passe par `vitruve` avant Hugo
> (CLAUDE.md:1479-1487). Demandé par Hugo le 2026-11-29 : une erreur trouvée
> **après** l'émission d'une facture n'a aujourd'hui aucune sortie (T9). C'est
> le lot P8 de [`le-pointage-et-les-rattrapages.md`](le-pointage-et-les-rattrapages.md)
> (§ 13.6, § 22 ligne « P8 », § 24, §§ 26, 29, 30, 33 à 36).
>
> **La règle d'écriture** : chaque affirmation sur l'existant cite
> `fichier:ligne`, ouvert le 2026-11-29. Ce qui n'a pas été ouvert est écrit
> « à ouvrir au bâti ». Les règles du CGI et du Code de commerce ne sont
> **jamais** affirmées ici : elles vont au cabinet (§ 14).
>
> **Hugo, sur le complément d'article** : « il vaut mieux pointer,
> (sur)facturer, et écrire une contestation / un avoir a posteriori ». Le
> pointage retient la facture (§ 28 du plan du pointage). L'avoir est donc
> **l'exception**, pas la routine : ce plan préfère un geste étroit et sûr à
> un geste large.

## Partie 1 — l'explication simple

### L'exemple : la boulangerie de Clara

- Le 30 novembre à 23h55, la facture du mois de Clara part :
  `FA-LFD-2026-000123`. Elle porte, entre autres, la commande CMD-1042 :
  **40 croissants à 1,20 € HT**, TVA 5,5 %, avec la **remise client de 5 %**
  de Clara.
- Le 2 décembre, Clara appelle : elle n'a reçu que **36 croissants**. Le bon
  disait 40, personne ne l'a corrigé avant la facture.
- La facture ne se réécrit jamais. On émet un **document neuf, l'avoir** :
  - 4 croissants repris, au prix de la facture : 4,80 € HT ;
  - la remise de 5 % rendue sur ces 4 croissants : 0,24 € ;
  - base 4,56 € HT, TVA 0,25 €, **avoir de 4,81 € TTC**.
- **Une personne propose** l'avoir (les 4 croissants, le motif « livré
  moindre »), **une autre le valide**. L'avoir prend alors le numéro suivant
  de la même suite que les factures, `FA-LFD-2026-000131`.
- Clara reçoit l'avoir par e-mail, avec son PDF, et le retrouve dans « Mes
  factures », à côté de sa facture.
- **L'argent** :
  - la facture n'est pas encore prélevée : le prélèvement de la facture
    baisse de 4,81 € ;
  - elle est déjà prélevée : l'avoir est « à rembourser », la comptabilité
    fait le virement à la banque et le note.

```mermaid
flowchart TD
  E["Erreur trouvée après la facture"] --> P["Proposer l'avoir<br/>les lignes reprises et le motif"]
  P --> V["Valider<br/>par une autre personne"]
  V --> A["L'avoir est émis<br/>numéro de la même suite"]
  A --> D["PDF, e-mail au client<br/>Mes factures"]
  A --> Q{"La facture est-elle déjà encaissée ?"}
  Q -->|"non"| R["Le prélèvement de la facture baisse"]
  Q -->|"oui"| B["Avoir à rembourser<br/>virement noté par la comptabilité"]
```

### Les quatre cas de Hugo, et ce que l'avoir en fait

| Le cas                      | Ce que l'équipe saisit               | Ce que l'avoir porte                                                    |
| --------------------------- | ------------------------------------ | ----------------------------------------------------------------------- |
| Livré moindre               | la quantité reprise, ligne par ligne | les quantités reprises au prix de la facture, la part de remise rendue  |
| Article facturé à tort      | la ligne entière reprise             | idem                                                                    |
| Commande annulée après coup | « la commande entière »              | toutes ses lignes, ses remises et ses frais (port, surtaxe), au centime |
| Prix faux                   | la quantité concernée et le bon prix | une ligne « écart de prix » : quantité × (prix facturé − bon prix)      |

### Ce qui ne change pas

- La facture d'origine reste telle quelle, pour toujours.
- Le bon de livraison remis ne bouge pas : l'avoir est le document qui dit
  l'écart.
- La commande ne change pas de statut : « annulée après coup » est le motif
  de l'avoir, pas une annulation de la commande.

## Partie 2 — la technique

### 0. Ce qui existe déjà (ouvert le 2026-11-29)

| Pièce                                                                                                                                                                                 | Ce qu'elle fait                                                                                                                                                                         | Ce que P8 en fait                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `Invoice.creditNote` — `accounting/domain/entities/invoice.ts:163-210`                                                                                                                | avoir 381 : mêmes parties et mentions que la facture, sans échéance, sans moyen de paiement, bons repris sans livraison offerte                                                         | **réutilisé tel quel**                                                                          |
| `IssueCreditNoteInput` — `invoice.ts:69-81`                                                                                                                                           | `corrected`, `priorCreditNotes` (« le plafond est ce qui reste »), `orders` (« vide pour un geste global »), `lines`, `vat`                                                             | réutilisé                                                                                       |
| `assertCorrectable` — `invoice-shape.ts:100-120`                                                                                                                                      | refuse de corriger un avoir, une date antérieure, le même numéro, un avoir antérieur d'une autre facture, un bon absent                                                                 | réutilisé. 🔴 Il ne vérifie **pas** que `priorCreditNotes` est **complet** : c'est à l'appelant |
| `assertWithinCorrected` — `invoice-invariants.ts:168-201`                                                                                                                             | plafond **par taux** (base et TVA) = facture − avoirs antérieurs ; refuse un avoir ≤ 0 et un taux absent                                                                                | réutilisé ; P8 ajoute le plafond **par ligne** (§ 1)                                            |
| `creditedOrdersOf` — `invoice-shape.ts:65-83`                                                                                                                                         | un avoir ne cite pas la livraison offerte (Hugo, 2026-11-20)                                                                                                                            | réutilisé                                                                                       |
| Types — `invoice.types.ts:14-17`, `180-212`                                                                                                                                           | `380`/`381`, `correctedInvoiceId`, `correctedInvoiceNumber`, `dueOn: null` pour un avoir                                                                                                | réutilisés                                                                                      |
| Numéro — `value-objects/invoice-number.ts:25-28`                                                                                                                                      | « Les avoirs (381) prennent leur numéro dans la MÊME séquence »                                                                                                                         | **gardé** (§ 2)                                                                                 |
| Compteur — `prisma/schema/public/invoice.prisma:150-162`, `:111`                                                                                                                      | par (entité, année), unique (entité, année, rang)                                                                                                                                       | réutilisé                                                                                       |
| `InvoiceIssuer.issue` — `application/services/invoice-issuer.ts:57-73`                                                                                                                | numéro, construction, écriture, faits, dans une unité ; un avoir publie `invoice.credit_note_issued` (`:64-67`)                                                                         | **réutilisé** ; il rejoint l'unité ouverte (`platform/database/unit-of-work.ts:50-66`)          |
| L'avoir d'un remboursement — `refund-reconciler.ts:62-88`, `domain/services/refund-credit-note.ts:75-93`                                                                              | carte seulement : un avoir **au montant**, au prorata par taux, ligne « Remboursement » par taux (`refund-credit-note.ts:15-18`, `166-176`), le dernier prend le reste exact (`:85-88`) | **non réutilisé** pour la forme ; son principe du reste exact l'est                             |
| Facture au compte et remboursement — `refund-reconciler.ts:76-81`                                                                                                                     | aucun avoir, signal `account_invoice`                                                                                                                                                   | inchangé                                                                                        |
| Lien remboursement → avoir — `invoice.prisma:283-317` (`refund_credit`)                                                                                                               | un remboursement carte, un avoir                                                                                                                                                        | modèle de `staff_credit_note` (§ 4)                                                             |
| Rendu de l'avoir — `application/handlers/render-credit-note-document.handler.ts:19-27`, `39-46`                                                                                       | rend le PDF/A-3 ; « Un avoir ne prévient personne »                                                                                                                                     | réutilisé ; l'e-mail s'ajoute à côté (§ 8)                                                      |
| E-mail de facture — `send-invoice-notice.handler.ts:17-39`, `invoice-notice-sender.ts:29`                                                                                             | 380 seulement, gabarit `customer.invoice-issued`                                                                                                                                        | modèle de l'e-mail d'avoir                                                                      |
| Renvoi — `resend-invoice-notice.handler.ts:64-65`                                                                                                                                     | refuse un avoir                                                                                                                                                                         | s'ouvre aux avoirs de l'équipe (§ 8)                                                            |
| Factur-X — `facturx-xml.ts:110` (BT-3 = `state.type`), `facturx-settlement.ts:259-264` (BT-25)                                                                                        | 381 et BT-25 écrits ; « Sa date (BT-26) n'est pas figée » (`:259`)                                                                                                                      | BT-26 ajouté (§ 2)                                                                              |
| PDF — `invoice-pdf-header.ts:65-67`, `invoice-pdf-wording.ts:63-65`, `invoice-pdf-summary.ts:80-82`, `facturx-mentions.ts:56`                                                         | « Avoir sur la facture … », « AVOIR », « Total TTC de l'avoir », « Avoir : sans échéance. »                                                                                             | réutilisés ; le motif s'ajoute                                                                  |
| « Mes factures » — `invoice-settlement.ts:88-92`, `my-invoices-ledger.ts:40-43`                                                                                                       | un avoir n'a pas de statut ; « Les avoirs ne s'y soustraient pas (Q2) »                                                                                                                 | **à revoir** (§ 3, Q3)                                                                          |
| Le lot — `prisma-collection-candidates.reader.ts:203-228`, `collection-debit-drafts.ts:40-47`                                                                                         | lit les 380 seules, prélève Σ `total_ttc_cents`                                                                                                                                         | **change** : il prélève le reste dû (§ 3)                                                       |
| Le virement reçu — `prisma-transfer-invoices.reader.ts:58`                                                                                                                            | reste = TTC − déjà payé                                                                                                                                                                 | **change** : reste dû (§ 3)                                                                     |
| Chorus — `prisma-chorus-invoices.reader.ts:27-38`, `chorus-deposit.ts:40-41`, `146-153`                                                                                               | une facture qui a **un** avoir (`creditedOut`, `chorus-deposit-rows.ts:80`) ne se dépose plus                                                                                           | hors v1 (§ 3)                                                                                   |
| Export des ventes — `domain/ports/issued-credit-notes.reader.ts:25-35`                                                                                                                | lit tous les avoirs émis d'une période                                                                                                                                                  | prend l'avoir de l'équipe **sans changement**                                                   |
| Fiche commande « Facture et avoirs » — `infrastructure/prisma-order-invoices.reader.ts:23`                                                                                            | pièces par `invoice_order`                                                                                                                                                              | montre l'avoir sans changement                                                                  |
| Gel des montants — migration `20261025160000_la_facture_lit_les_montants_facturables/migration.sql:34-64`                                                                             | « engagés … un écart se corrige par un avoir »                                                                                                                                          | P8 est cette sortie                                                                             |
| Immuabilité — migration `20261008190000_la_facture_emise/migration.sql:134-151`                                                                                                       | `BEFORE UPDATE OR DELETE` sur `invoice`                                                                                                                                                 | un `SELECT … FOR UPDATE` ne la déclenche pas : le verrou de la facture est possible (§ 5)       |
| Validation à deux — `adjustments/application/gestures/adjustment-gesture-executor.ts:20-29`, `55-106`, `adjustment-gesture-executors.ts:31-54`, `approve-proposal.handler.ts:150-193` | registre d'exécuteurs, `seen` relu, intention `proposal:<id>`, unité 2 écrit la trace puis fait tomber le pointage (`:193`)                                                             | P8 ajoute un exécuteur                                                                          |
| La proposition — `prisma/schema/public/accounting-adjustments.prisma:115-171`                                                                                                         | **une commande** par proposition (`order_id`), une vivante par commande                                                                                                                 | fixe la granularité v1 : un avoir = une commande (§ 1)                                          |

**Ce qui manque**, et c'est tout le plan :

- un avoir **par lignes**, avec son plafond par ligne et ses remises rendues ;
- un **geste** du staff, validé à deux ;
- le **reste dû** d'une facture, lu par le lot, le virement et « Mes
  factures » (aujourd'hui, un avoir ne s'impute sur rien :
  `plan-page-mes-factures.md:33-34`, et « le lettrage des avoirs » y est hors
  périmètre, `:81`) ;
- l'**e-mail** d'un avoir ;
- une sortie quand l'argent est déjà encaissé.

### 1. La forme : un avoir par lignes, pour une commande

**Une commande par avoir, en v1.** La proposition porte une commande
(`accounting-adjustments.prisma:126`) et le registre passe `orderId` à
l'exécuteur (`adjustment-gesture-executor.ts:20-21`). Les quatre cas de Hugo
touchent une commande. Un prix faux sur trente commandes ferait trente
avoirs : c'est une limite dite (Q5).

**Les lignes de la commande telles que la facture les a prises.** La facture
n'enregistre pas ses lignes par bon : elle les regroupe par clé `sku | unité |
prix | taux | éligibilité | remise de prix` (`invoice-lines.ts:115`). Le geste
relit donc la commande gelée par le même chemin que l'émission
(`BILLABLE_INVOICE_ORDER_SELECT`, `toBillableInvoiceOrder`,
`billable-invoice-order.mapper.ts:51`, `:115`) : une commande engagée ne
change plus (le gel, migration `20261025160000…:34-64`). Les lignes lues
(`FrozenInvoiceLine`, `invoice-dossier.types.ts:17-45`) sont celles que la
facture a additionnées. À vérifier au bâti : qu'une commande engagée relue
rend bien les mêmes lignes (bon remis, version courante).

**Deux sortes de ligne d'avoir**, toutes deux sur une clé de ligne de la
commande :

- `return` — **quantité reprise** au prix facturé : montant =
  `lineTotalCents(prix, quantité)` ;
- `price` — **écart de prix** : une quantité × (prix facturé − bon prix),
  le bon prix strictement entre 0 et le prix facturé. Le libellé le dit :
  « Croissant — écart de prix (facturé 1,20 €, juste 1,00 €) ».

**Le plafond par ligne**, jugé par la fonction pure (§ 5), pour une clé `k`
de la commande :

- Σ quantités reprises (avoirs antérieurs de l'équipe compris) ≤ quantité de
  `k` sur la commande ;
- la quantité d'un écart de prix ≤ quantité de `k` − Σ reprises, cet avoir
  compris ;
- **un seul écart de prix par clé et par commande** en v1 (un second est
  refusé, § 6).

**Le plafond par taux** reste celui de l'agrégat (`invoice-invariants.ts:168-201`),
contre **tous** les avoirs de la facture. 🔴 Le rapprochement des
remboursements ne lit que les avoirs qui citent la commande
(`refund-reconciler.ts:73`) : le geste, lui, lit tous les avoirs de la facture
par la relation `creditNotes` (`invoice.prisma:54`), sans quoi deux avoirs
sur deux commandes d'une même facture passeraient chacun le plafond.

**Les remises de panier, rendues au prorata cumulé**, taux par taux :

- La part de chaque remise de la commande sur chaque taux est relue par
  `splitInvoiceOrder` (`invoice-order-split.ts:33-58`), la même découpe que
  la facture.
- Pour la remise `r` sur le taux `t` : rendu cumulé =
  `arrondi(part(r,t) × marchandise créditée cumulée(t) ÷ marchandise de la commande(t))`.
  L'avoir rend **le cumul après lui moins le cumul avant lui**. Quand toute
  la marchandise d'un taux est créditée, le cumul vaut la part exacte : le
  reste exact vient tout seul, sans cas à part.
- Les écarts de prix comptent comme marchandise créditée.
- Les clés des remises sont celles de la facture (`COMPANY_DISCOUNT_KEY`,
  `BASKET_PROMOTION_PREFIX`, `invoice-discount-allowances.ts:26-28`) : une
  BG-20 par clé et par taux, comme la facture.
- **Le bon de fidélité** : rendu au prorata, il fabriquerait un montant
  fixe découpé. En v1, une commande qui porte un bon de fidélité ne se
  crédite qu'**entière** (Q6).

**Les frais (port, surtaxe)** ne se rendent qu'avec « la commande entière »,
à leur montant exact de la découpe. Une reprise partielle les garde.

**La TVA**, par `invoiceVatBreakdown` (`packages/money/src/invoice-vat.ts:108-127`) :
base = marchandise − remises + frais, TVA = `arrondi(base × taux)` (`:77-85`).
**Exception du reste exact** : quand la base créditée d'un taux égale la base
qui reste à la facture sur ce taux, la TVA est la TVA qui reste, comme
`refund-credit-note.ts:85-88`. À éprouver au Schematron (BR-S-09) : un
centime d'écart avec `arrondi(base × taux)` est possible sur ce dernier avoir.

### 2. La numérotation

- **Commune, gardée** : l'avoir prend le rang suivant du compteur de
  l'entité et de l'année (`invoice-number.ts:25-28`, `invoice.prisma:150-162`).
  « Aucun trou » tient déjà en base (`facture-emise.md:136-139`). Rien de
  neuf à numéroter.
- **Le jour d'émission** : le jour de Paris de l'horloge à la validation,
  comme `refund-reconciler.ts:121`. Une facture de décembre corrigée en
  janvier : avoir numéroté dans l'année de janvier (`invoice-shape.ts:30-37`
  le permet : l'année est celle de l'avoir).
- **Le lien à la facture d'origine** :
  - BT-25 existe (`facturx-settlement.ts:259-264`) ;
  - **BT-26** (date de la facture corrigée) est un manque connu
    (`facture-emise.md:442`). L'origine est immuable : sa date se lit à la
    relecture, sans colonne neuve. `INVOICE_ROW_INCLUDE` lit déjà
    `corrects: { number }` (`invoice.mapper.ts:36`) : il lit aussi
    `issuedOn`, `InvoiceState` gagne `correctedInvoiceIssuedOn`, le rendu
    écrit BT-26. Vaut pour tous les avoirs, ceux des remboursements compris.
    L'avertissement admis par Mustang pour BR-FR-CO-05 se retire alors (à
    vérifier au bâti : son identifiant exact dans
    `dev-toolbox/ci/facturx-mustang/allowed-warnings.json`).

### 3. L'argent : où va l'avoir

**Le reste dû d'une facture**, une seule fonction pure,
`invoiceDueOf({ ttcCents, prepaidCents, creditsOnInvoiceCents })` dans
`accounting/domain/services/` : TTC − déjà payé − Σ des avoirs de l'équipe
**imputés sur la facture**. Les avoirs des remboursements carte n'y entrent
jamais : ils sont imputés sur le remboursement Stripe (sinon une facture carte
passerait sous zéro). Tous les lecteurs passent par elle :

| Lecteur                                                                                    | Aujourd'hui             | Avec P8                                                      |
| ------------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------ |
| Le lot — `prisma-collection-candidates.reader.ts:216-221`, `collection-debit-drafts.ts:47` | `totalTtcCents`         | `dueCents`                                                   |
| Le virement reçu — `prisma-transfer-invoices.reader.ts:58`                                 | TTC − déjà payé         | `invoiceDueOf`                                               |
| Le statut client — `invoice-settlement.ts:88-106`                                          | 380 : prévu, prélevé…   | + `credited` (« soldée par avoir ») quand le reste dû vaut 0 |
| Le total dû — `my-invoices-ledger.ts:44-62`                                                | Σ TTC des factures dues | Σ reste dû (Q3)                                              |
| Les virements en retard, les vues de facture                                               | TTC                     | reste dû (lecteurs à relever au bâti)                        |

**L'imputation se décide à l'émission, et se fige** (`staff_credit_note.imputation`, § 4) :

| L'état de la facture d'origine                               | Imputation  | Ce qui se passe                                                                                                                           |
| ------------------------------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Au compte, aucune ligne de lot vivante (prélèvement prévu)   | `invoice`   | le prochain lot prélève le reste dû                                                                                                       |
| Au virement, aucun virement reçu                             | `invoice`   | le virement attendu est le reste dû                                                                                                       |
| Reste dû ramené à 0                                          | `invoice`   | la facture n'est plus prélevée ; ses bons passent `order_collection.state = credited` (valeur neuve, terminale)                           |
| Dans un lot **constitué, pas déposé**                        | —           | **refus** : la ligne du lot est figée (§ 6)                                                                                               |
| Dernier prélèvement **rejeté**, retour en attente            | —           | **refus** : résoudre le retour d'abord (§ 6)                                                                                              |
| Déjà encaissée : lot déposé, virement reçu, réglée autrement | `to_refund` | l'avoir entre dans « Avoirs à rembourser » ; la comptabilité fait le virement à la banque et le **note** (§ 4, `credit_note_bank_refund`) |

- **Aucun fichier de virement sortant** n'existe dans le dépôt (recherche de
  `pain.001` et `CstmrCdtTrfInitn` : aucune occurrence ;
  `apps/lfd-api/src/payment/transfer/` ne porte que des virements reçus). Le
  remboursement se fait à la main, à la banque, et se constate.
- **Le crédit sur la prochaine facture** (compenser l'avoir sur le
  prélèvement suivant) n'est **pas** en v1 : la ligne de lot n'admet pas un
  montant nul ou négatif, et la compensation sur un prélèvement est une
  question au cabinet (§ 14). Lot P8f, si Hugo le veut (Q4).
- **La proposition retient l'encaissement de sa facture.** Une proposition
  vivante sur une commande d'une facture pas encore dans un lot vivant écarte
  cette facture de la constitution, avec un motif neuf
  `CollectionExclusionReason.credit_note_pending`. Sans quoi le lot
  prélèverait l'ancien montant pendant que l'avoir attend sa validation. Le
  lot suivant la reprend (`OPEN_STATES`, `prisma-collection-candidates.reader.ts:29`).
  C'est la lecture, révisée, du mineur du § 26 (« l'avoir retient la
  prochaine facture du payeur ») : ce n'est pas la facture suivante qui est
  retenue, c'est **l'encaissement de la facture corrigée** (Q7).
- **La course avec la constitution.** Le geste à imputation `invoice` prend
  le verrou de la constitution de l'entité avant d'écrire, pour qu'un lot ne
  se constitue pas sur l'ancien reste dû. À ouvrir au bâti : quel verrou la
  constitution prend (`prisma-collection-lock.ts`, `prisma-collection-batch-lock.ts`).
- **L'avis de prélèvement** cite les numéros des factures
  (`collection_notice.invoice_numbers`, migration
  `20261008200000_la_facture_du_mois/migration.sql:152-154`). Il doit citer
  aussi les avoirs qui en baissent le montant. À ouvrir au bâti :
  `collection-notice-plan.ts`, `collection-notice-wording.ts`, le CSV du lot
  (son « écart signé » = montant − Σ bons inclura l'avoir).

**Hors v1, dit et refusé avec sa sortie :**

- **La facture carte** (`prepayment` non nul). Le remboursement Stripe fait
  déjà naître son avoir au prorata
  (`facture-carte-et-remboursements.md:120-127`). Un avoir par lignes plus un
  remboursement demandé (`CardRefunds.requestAmount`,
  `payment/channels/requests/card-refunds.ts:74-81`) ferait naître un
  **second** avoir au rapprochement (`refund-reconciler.ts:75-86`), sauf à
  lier le remboursement à l'avoir de l'équipe d'avance. Lot P8h.
- **Le payeur public** (`isPublicInvoice`, `public-invoice-due.ts:52-56`).
  Chorus traite « un avoir » comme « la facture est annulée »
  (`chorus-deposit.ts:150-152`, `prisma-chorus-invoices.reader.ts:33`), ce
  qui est faux pour un avoir partiel. L'avoir lui-même devrait se déposer.
  Hugo a décidé le 2026-11-18 que la correction d'une facture publique se
  fait « à la main, hors système » (`plan-clients-publics-chorus.md:461-467`) :
  v1 s'y tient. Lot P8g.
- **Un bon d'avant la facture du mois** (sur un arrêté, `billing_statement`) :
  aucune 380 à corriger. Refus.

### 4. Le modèle et les migrations

Toutes additives. Noms proposés, dates à poser au bâti.

**M1 — `public.staff_credit_note`** (propriétaire `lafoliecoffee/accounting/`),
le pendant de `refund_credit` (`invoice.prisma:283-317`) :

- `credit_note_id` clé primaire ; `credit_note_type` constante `'381'`
  (CHECK) et clé étrangère composite vers `invoice(id, type)`, comme
  `invoice_order` (`invoice.prisma:122-125`, unicité `(id, type)` en
  `:112`) ;
- `corrected_invoice_id` (clé étrangère vers `invoice`) ;
- `order_id` (opaque), `order_reference` ;
- `proposal_id` (opaque, unique) ;
- `credited` (jsonb, validé par zod à l'écriture et à la relecture) : les
  lignes demandées, `[{ key, kind, quantity, correctUnitPriceMillicents? }]`,
  et `whole_order` (booléen). C'est lui que le plafond par ligne des avoirs
  suivants relit. La facture n'en garde que le rendu (libellés), sans toucher
  à la forme JSON des lignes ni à `INVOICE_BODY_VERSION`
  (`invoice-json.ts:9-18`) ;
- `reason_code` (CHECK, § 9), `reason` (texte, 400 caractères) ;
- `notify_customer` (booléen) ;
- `imputation` (CHECK `invoice`, `to_refund`) ;
- `created_at`.
- Déclencheur : ni `UPDATE`, ni `DELETE`. Pas de colonne staff : l'auteur et
  le validateur vivent dans la proposition et la trace (aucune entrée
  neuve au registre RGPD pour cette table).

**M2 — `public.credit_note_bank_refund`** : le remboursement constaté d'un
avoir `to_refund`.

- `credit_note_id` clé primaire, clé étrangère vers `staff_credit_note` ;
- `refunded_on` (DATE, ≤ aujourd'hui, ≥ l'émission de l'avoir, jugé par
  l'agrégat) ;
- `amount_cents` (= TTC de l'avoir, jugé par l'agrégat : pas de
  remboursement partiel en v1) ;
- `bank_reference` (texte court) ;
- `recorded_by_staff_id`, `recorded_at`, `intent_key`.
- Ajout seul. **Registre RGPD** : `recorded_by_staff_id` (porte
  `lint:rgpd-staff`).

**M3 — `ALTER TYPE "OrderCollectionState" ADD VALUE 'credited'`**, seule
dans sa migration. Terminale, comme `cancelled`
(`prisma/schema/public/collection.prisma:33-46`). 🔴 Tous les lecteurs de
`OrderCollectionState` sont relevés au bâti et passés en `switch`
exhaustifs.

**M4 — `ALTER TYPE "CollectionExclusionReason" ADD VALUE 'credit_note_pending'`**,
seule dans sa migration.

**M5 — Les CHECK de la validation à deux élargis**, migration neuve (les
migrations commitées ne se touchent pas) :

- `accounting_adjustment_proposal_gesture_known` et
  `accounting_adjustment_gesture_known` admettent `credit_note` ;
- les CHECK de motifs admettent ceux du § 9, pour ce geste seulement.

**Ce qui ne change pas en base** : `invoice`, `invoice_order`, le compteur,
`invoice_immutable`. L'unicité `invoice_order_invoiced_once` ne vaut que pour
les 380 (`facture-emise.md:140-142`) : l'avoir cite sa commande sans gêne.

**Contrats** (`packages/contracts`, donc `pnpm test` à la racine) :

- `ADJUSTMENT_PROPOSAL_GESTURES` gagne `credit_note`
  (`accounting-adjustment-proposal.ts:42-43`) ;
- `AdjustmentProposalView.act` devient une union, avec `CreditNoteActView`
  (`:182-197`) ;
- les schémas de l'aperçu, de la proposition et des vues « à rembourser ».

### 5. Le geste et `seen`

**Le propriétaire est la comptabilité** : l'avoir est une pièce de
`Invoice`. Le port `StaffCreditNoteDesk` vit dans `lafoliecoffee/accounting/`
(à côté de `InvoiceIssuer`), l'exécuteur dans `accounting/adjustments/`.
Aucune frontière de bloc franchie.

**La fonction pure, une seule, pour l'aperçu et l'exécution** (§ 26) :
`staffCreditNoteOutcomeOf(input)`, une fonction neuve des services du
domaine de la comptabilité.

- **Entrée** : l'état de la facture, **tous** ses avoirs, la commande gelée
  (`FrozenInvoiceOrder`), les `credited` des avoirs de l'équipe déjà émis sur
  cette commande, l'état d'encaissement de la facture (aucune ligne vivante,
  dans un lot constitué, déposé, retour en attente, virement reçu, réglée
  autrement), et la demande.
- **Sortie** : un refus nommé (code et phrase), ou
  `{ lines, vat, imputation, seen }`.
- **`seen`** = `{ invoiceNumber, orderReference, imputation, creditHtCents,
creditVatCents, creditTtcCents, byRate: [{ rate, baseCents, vatCents }],
invoiceDueBeforeCents, invoiceDueAfterCents }`. Ce sont les montants, et où
  va l'argent. La comparaison porte sur tous ces champs.

**`payload`** : `{ invoiceId, wholeOrder, lines: [{ key, kind, quantity,
correctUnitPriceMillicents? }], notifyCustomer }`. Le schéma exige des clés
de la commande, une fois chacune, une quantité positive ; `wholeOrder`
exclut `lines`.

**L'ordre, dans `StaffCreditNoteDesk.issue`** (scellé par `runSealed` sous
l'intention `proposal:<id>`, `once-per-intent.ts:135-147`) :

1. Ouvrir l'unité de travail.
2. Verrouiller la ligne `orders` de la commande (`OrderRowsLock`), puis la
   ligne `invoice` d'origine par `SELECT … FOR UPDATE` (le déclencheur
   d'immuabilité est `BEFORE UPDATE OR DELETE`, migration
   `20261008190000…:149-151` : un verrou de ligne ne le déclenche pas). Même
   ordre que le rapprochement des remboursements, qui travaille sous le
   verrou de la commande (`refund-reconciler.ts:32-34`) puis prend un numéro.
   Deux avoirs sur deux commandes d'une même facture se sérialisent sur la
   facture.
3. Pour une imputation `invoice` : le verrou de la constitution de l'entité
   (à ouvrir au bâti, § 3).
4. Relire la facture, **tous** ses avoirs, la commande, les `credited`,
   l'état d'encaissement.
5. Recalculer par `staffCreditNoteOutcomeOf`, comparer à `seen` **avant
   toute écriture**. Aucun appel réseau, aucun Stripe : une seule
   comparaison, sous verrou, suffit.
6. `InvoiceIssuer.issue` avec `draft: (number) => Invoice.creditNote({…})`
   (`invoice-issuer.ts:57-73`). L'issuer rejoint l'unité ouverte
   (`unit-of-work.ts:50-66`) : un refus de l'agrégat défait tout, numéro
   compris.
7. Écrire `staff_credit_note`.
8. Si le reste dû tombe à 0 : passer les bons de la facture en
   `order_collection.state = credited` (à ouvrir au bâti : l'écrivain de
   `order_collection`).
9. Publier le fait durable `accounting.staff_credit_note_issued`
   (`{ creditNoteId }`), dans la même unité.
10. Sceller `{ creditNoteId, creditNoteNumber }` : le rejeu rend le même
    avoir, jamais un second numéro.

**`preview(orderId, payload)`** : les mêmes lectures, sans verrou, la même
fonction, aucune écriture.

### 6. Les refus, chacun avec sa sortie

Chaque phrase nomme le cas et le geste de sortie (CLAUDE.md:319-321).

| Refus                                                    | La phrase, en substance                                                                                                                                         |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La commande n'est sur aucune facture 380                 | « CMD-… n'est pas encore facturée : corrigez le livré dans Rattrapages avant la facture. » (tant que P6 n'est pas bâti : « voyez avec la comptabilité »)        |
| La commande est sur un arrêté d'avant la facture du mois | « CMD-… a été encaissée sur un relevé d'avant la facture du mois : aucun avoir ne s'y applique. Voyez avec la comptabilité. »                                   |
| La facture est une facture carte                         | « Facture acquittée par carte : remboursez dans Stripe, l'avoir naît seul du remboursement. »                                                                   |
| Le payeur est public                                     | « Facture d'un organisme public : l'avoir et la nouvelle facture se font à la main (décision du 2026-11-18). »                                                  |
| La facture est dans un lot constitué, pas déposé         | « La facture FA-… est dans le lot du … : annulez le lot (Prélèvement du mois) puis proposez l'avoir, ou attendez son dépôt : l'avoir sera alors à rembourser. » |
| Son dernier prélèvement est rejeté, le retour attend     | « Le prélèvement de FA-… a été rejeté : décidez du retour (Retours bancaires), puis proposez l'avoir. »                                                         |
| Une clé absente de la commande                           | refusé par le schéma, avant tout calcul                                                                                                                         |
| Une quantité au-delà de ce qui reste                     | « Il ne reste que N Croissant à reprendre sur CMD-… (déjà repris par FA-…). »                                                                                   |
| Un bon prix ≥ le prix facturé, ou ≤ 0                    | « Un écart de prix baisse le prix : pour reprendre l'article, reprenez la quantité. »                                                                           |
| Un second écart de prix sur la même clé                  | « Hors v1 : un écart de prix a déjà été fait sur cette ligne (FA-…). Voyez avec la comptabilité. »                                                              |
| Un avoir à zéro                                          | « Rien n'est repris : l'avoir serait nul. »                                                                                                                     |
| Un bon de fidélité, sans « la commande entière »         | « Hors v1 : CMD-… porte un bon de fidélité, elle ne se crédite qu'entière. »                                                                                    |
| Le plafond par taux (`CreditNoteExceedsInvoiceError`)    | la phrase de l'agrégat, plus « La facture ne porte plus que X € à 5,5 % : un autre avoir est passé. »                                                           |
| Une proposition vit déjà sur la commande                 | la `BusinessError` existante (§ 29 du plan du pointage)                                                                                                         |
| `seen` différent                                         | « La facture ou son encaissement a changé depuis la proposition (prélevée, réglée, un autre avoir) : rien n'a été émis. Proposez de nouveau. »                  |
| La commande entière déjà créditée                        | « CMD-… est déjà entièrement créditée (FA-…). »                                                                                                                 |

**Ce qui n'est pas opposé** : les parties d'aujourd'hui (un avoir reprend
celles de la facture, `invoice.ts:186-189`), l'état de la commande (une
commande annulée depuis reste créditable), le pointage.

### 7. La place dans la validation à deux, et l'écran

**L'exécuteur `CreditNoteExecutor`**, sur la forme de
`ObservedCancellationExecutor` (`observed-cancellation.executor.ts:41-106`) :

- `gesture = "credit_note"`, `label = "avoir"` ;
- `payloadSchema`, `seenSchema`, `reasonOf` (la liste du § 9) ;
- `preview` et `execute` enveloppent `StaffCreditNoteDesk` ; `execute` rend
  `{ creditNoteId, creditNoteNumber }` (résultat plat, gardé sur la
  proposition, `accounting-adjustments.prisma:160-163`) ;
- `interrupts` rend toujours `false` : aucun prestataire ;
- `actViewOf` : la facture, la commande, les lignes, les remises rendues,
  les montants, l'imputation.
- Une ligne dans la liste de `accounting-adjustments.providers.ts`
  (registre, `adjustment-gesture-executors.ts:31-54`).

**Ce que la validation fait déjà, et ce que ça donne ici** :

- la trace `accounting_adjustment` porte la commande, `credit_note`, le
  motif, l'auteur et le validateur ;
- l'unité 2 fait tomber le pointage de la commande
  (`approve-proposal.handler.ts:193`). Sur une commande déjà facturée, c'est
  sans effet attendu. À vérifier au bâti : que la vue par clôture ne remontre
  pas une commande facturée comme « à pointer » ;
- **le taux** : la commande compte « rattrapée » sur sa période de service,
  après coup. C'est honnête (elle n'est pas passée par le flux), mais un
  taux passé bouge (Q8) ;
- le bloqueur `adjustment_pending` (`order-proposal-blocker.ts:24-48`) lit
  les commandes d'un groupe **à facturer** : une commande déjà facturée n'y
  est jamais, il reste inerte. La retenue qui compte est celle du lot (§ 3).

**Les routes**, sous `admin/accounting/adjustments/` :

| Route                                       | Ce qu'elle fait                           | Droit                              |
| ------------------------------------------- | ----------------------------------------- | ---------------------------------- |
| `POST orders/:orderId/credit-note/preview`  | l'aperçu (lignes dans le corps, comme P7) | `b2b_accounting_adjustments:read`  |
| `POST orders/:orderId/credit-note/proposal` | propose, avec `seen`, `@IntentKey()`      | `b2b_accounting_adjustments:write` |

Et sous `admin/accounting/` :

| Route                                             | Ce qu'elle fait                                       | Droit                  |
| ------------------------------------------------- | ----------------------------------------------------- | ---------------------- |
| `GET credit-notes/to-refund`                      | les avoirs `to_refund` sans remboursement constaté    | `b2b_accounting:read`  |
| `POST credit-notes/:creditNoteId/bank-refund`     | constate le virement fait à la banque, `@IntentKey()` | `b2b_accounting:write` |
| `POST invoices/:invoiceId/resend-notice` (existe) | s'ouvre à un avoir de l'équipe                        | inchangé               |

**L'écran du back-office** (pablo) :

- la pièce `/comptabilite/factures/:id` (dossier `comptabilite/facture-emise/`) :
  « Proposer un avoir » sur une facture au compte. Le dialogue :
  - la commande, parmi celles de la facture ;
  - ses lignes, avec « quantité reprise » et « bon prix » ;
  - la case « La commande entière » ;
  - le motif (liste) et le texte ;
  - « Envoyer l'avoir au client par e-mail », cochée (Q2) ;
  - l'aperçu : lignes, remises rendues, ventilation par taux, TTC, et
    « Le prélèvement de FA-… passera de X € à Y € » ou « Déjà prélevée :
    l'avoir sera à rembourser par virement » ;
  - avant « Proposer » : « Un avoir émis ne se retire pas. »
- la fiche commande, carte « Facture et avoirs » : le même bouton ;
- « À valider » : une carte `credit_note` (facture, commande, lignes, avant
  et après du reste dû) ;
- « Avoirs à rembourser » : une carte dans « Prélèvement du mois », à côté
  des « Factures carte signalées », avec « Noter le remboursement » (jour,
  référence de la banque).

### 8. L'e-mail, « Mes factures », le PDF, Factur-X

**L'e-mail** :

- un abonné durable `SendCreditNoteNotice` sur
  `accounting.staff_credit_note_issued` : rendre le PDF
  (`InvoiceDocumentRenderer.ensure`, idempotent selon
  `send-invoice-notice.handler.ts:29-31`), puis envoyer si
  `notify_customer` ;
- gabarit neuf `customer.credit-note-issued`, mêmes destinataires que la
  facture (à ouvrir au bâti : `invoice-notice-recipients.ts`) ;
- la pièce jointe par `pdfStored` (porte `lint:mail-attachment-by-reference`),
  `subjects` déclarés (`lint:mail-subject-declared`), clé par avoir et par
  destinataire sans adresse (`lint:mail-key-no-pii`), textes au dictionnaire
  puis `pnpm tool mail-copy:digest` ;
- l'avoir d'un remboursement reste muet (`render-credit-note-document.handler.ts:22`) ;
- le renvoi s'ouvre aux avoirs de l'équipe ; ceux des remboursements restent
  refusés (`resend-invoice-notice.handler.ts:64-65`).

**« Mes factures »** (boutique) :

- l'avoir y est déjà, par ses bons (`facture-emise.md:466-471`) ;
- l'avoir dit où va l'argent : « Déduit du prélèvement de FA-… »,
  « Remboursé par virement le … », « À rembourser » ;
- la facture dit son reste dû, et « Soldée par avoir » à 0 ;
- le total dû se calcule sur le reste dû : cela revient sur la décision Q2
  de Hugo du 2026-10-21 (`plan-page-mes-factures.md:102-103`). Q3.

**Le PDF** : « AVOIR », « Avoir sur la facture FA-… du … » (BT-26),
« Motif : livré moindre — … », les lignes avec leur sorte (« repris »,
« écart de prix »), les remises rendues par taux, « Total TTC de l'avoir ».
Une planche d'exemple « avoir par lignes » (porte `lint:pdf-specimens` ; à
ouvrir au bâti : `document-specimen-catalogue.ts`).

**Factur-X** :

- BT-3 = 381 (`facturx-xml.ts:110`), BT-25 (`facturx-settlement.ts:259-264`),
  BT-26 neuf (§ 2) ;
- le motif en note BG-1, sujet général (`facturx-mentions.ts:75-76`) ;
- les remises rendues en BG-20 par clé et par taux, les frais en BG-21 ;
- les lignes à leur prix net, **sans** la remise de prix BT-147/148 en v1 ;
- BT-23 (cadre de facturation, `facturx-xml.ts:85-89`) : quel code pour un
  avoir ? Au cabinet ;
- un témoin neuf `avoir-par-lignes` (reprise, écart de prix, remise de 5 %,
  deux taux) dans `facturx-samples.ts` (à côté d'`avoir-partiel`, `:356`),
  passé au Schematron EN 16931, au XSD, à la CIUS-FR et à Mustang.

### 9. La « contestation »

**Proposé : un motif de l'avoir, pas un objet à part, en v1.** À trancher par
Hugo (Q1).

- Les motifs (`reason_code`) : `delivered_less` (livré moindre),
  `billed_by_mistake` (article facturé à tort), `cancelled_after_invoice`
  (commande annulée après coup), `wrong_price` (prix faux),
  `customer_dispute` (contestation du client, texte obligatoire).
- **Un objet « contestation »** serait un autre geste : le client conteste
  depuis « Mes factures », la comptabilité instruit, puis accepte (un avoir)
  ou refuse (une réponse). Il demande une route client, un état, une cloche,
  un e-mail de réponse. Rien de cela n'existe. Lot P8j si Hugo le veut.

### 10. Ce qui change ailleurs

- **Les phrases qui disent « l'avoir n'existe pas encore »** se réécrivent
  pour nommer « Proposer un avoir » : le refus « engagée » de P6 (§ 34 du
  plan du pointage), celui de P7 (§ 35, tableau des refus ; § 36, mineurs),
  le refus engagé de l'annulation constatée, et
  `reconcile-delivery-notes.handler.ts:277`.
- **La doc** : `facture-emise.md` (avoir, e-mail, renvoi),
  `facture-carte-et-remboursements.md` (deux sortes d'avoirs),
  `le-prelevement-suit-la-facture.md` (« le montant prélevé est le reste dû »),
  `plan-page-mes-factures.md` (Q2 revue), la ligne P8 du § 22 du plan du
  pointage, l'index `README.md`.
- **L'export des ventes** : aucun changement de code ; l'avoir y entre par
  `IssuedCreditNotesReader` (`issued-credit-notes.reader.ts:25-35`).

### 11. Tests, aux trois niveaux

**Domaine** (sans Nest, sans double) :

- `staffCreditNoteOutcomeOf` :
  - reprise partielle, avec remise de 5 % : l'exemple de Clara au centime ;
  - écart de prix ;
  - deux reprises successives jusqu'au bout : le cumul des remises rendues
    égale la part exacte ;
  - « la commande entière » avec port et surtaxe : la somme égale la découpe
    de la commande ;
  - commande seule sur sa facture, entière : TTC de l'avoir = TTC de la
    facture, reste dû 0 ;
  - le reste exact de TVA sur le dernier avoir d'un taux ;
  - chaque refus du § 6 ;
  - le bon de fidélité, seulement entière ;
  - l'imputation selon chaque état d'encaissement.
- `invoiceDueOf` ; `settlementOf` avec `credited` ; `amountDueOf` sur le reste dû.
- `Invoice.creditNote` avec un `priorCreditNotes` complet sur deux commandes.
- Le rendu Factur-X : BT-26, BG-20 rendues, le témoin aux quatre validateurs.

**Application** (ports mockés) :

- `StaffCreditNoteDesk` : l'ordre des verrous, `seen` différent qui refuse
  sans écrire, le rejeu scellé qui rend le même numéro, `credited` posé à 0 ;
- `CreditNoteExecutor` : `interrupts` faux, le résultat plat ;
- la constitution qui écarte une facture dont une commande a une proposition
  vivante (`credit_note_pending`) ;
- `SendCreditNoteNotice` : muet si `notify_customer` est faux, muet pour un
  avoir de remboursement.

**E2E** (Postgres, `--runInBand`) :

- une facture du mois au compte, une commande de 40 croissants ; proposer 4,
  valider par un autre : un 381 au rang suivant du compteur, ses lignes et sa
  ventilation (on vérifie les **lignes**, comme le § 34), BT-25 et BT-26 dans
  le XML, le PDF rendu, l'e-mail en file, la trace avec `proposal_id` ;
- constituer le lot ensuite : la ligne prélève TTC − avoir, l'avis cite
  l'avoir ;
- la commande seule créditée entière : la facture n'est pas prélevée, ses
  bons sont `credited`, « Mes factures » dit « Soldée par avoir » ;
- la facture dans un lot déposé : `to_refund`, dans « Avoirs à rembourser »,
  puis le remboursement noté ;
- la facture dans un lot constitué : refus, rien d'écrit ;
- une proposition en attente : la constitution écarte la facture ;
- deux avoirs concurrents sur deux commandes d'une même facture qui épuisent
  un taux : un seul passe ;
- deux validateurs concurrents : un seul avoir, un seul numéro ;
- facture carte, payeur public : refus ; le rapprochement des remboursements
  est inchangé ;
- l'export des ventes liste l'avoir ;
- les droits (403), l'auto-validation (`self_approved`).

### 12. Les lots

L'ordre compte : **aucun avoir de l'équipe ne doit exister avant que le lot
et le virement lisent le reste dû**, sinon le client serait prélevé de
l'ancien montant.

| Lot     | Contenu                                                                                                                                                                        | Dépend de        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| **P8a** | La fonction pure, BT-26 à la relecture, le témoin Factur-X, `invoiceDueOf` et ses tests                                                                                        | —                |
| **P8b** | M1 à M4 ; le reste dû lu par le lot, le virement, le statut, « Mes factures » ; `credited` ; la retenue `credit_note_pending`. Inerte tant qu'aucun avoir de l'équipe n'existe | P8a              |
| **P8c** | M5, `StaffCreditNoteDesk`, `CreditNoteExecutor`, routes, contrats, e-mail, renvoi ; « Avoirs à rembourser » et le remboursement noté (M2)                                      | P8b              |
| **P8d** | Écrans : back-office (dialogue, « À valider », « Avoirs à rembourser ») et boutique (« Mes factures »)                                                                         | P8c              |
| P8f     | Le crédit compensé sur le prélèvement suivant                                                                                                                                  | Q4, cabinet      |
| P8g     | Les payeurs publics et Chorus (déposer l'avoir, `creditedOut` révisé)                                                                                                          | décision de Hugo |
| P8h     | La facture carte (avoir par lignes et remboursement liés)                                                                                                                      | P8c              |
| P8i     | Un avoir sur plusieurs commandes d'une facture                                                                                                                                 | Q5               |
| P8j     | La contestation, objet à part                                                                                                                                                  | Q1               |

`vitruve` avant P8a. `lecteur-de-migrations` sur M1 à M5. P8b et P8c ne
partent pas l'un sans l'autre en production.

### 13. Ce qui reste fermé

- **Refacturer après un avoir** : l'unicité des 380 ne relâche pas les bons
  d'un avoir (`facture-emise.md:140-142`, `:493`). Une commande créditée
  entière ne se refacture pas ; « commande annulée après coup » est donc
  définitive.
- **Un avoir sur un avoir** : refusé par l'agrégat (`invoice-shape.ts:104-106`).
  Un avoir émis à tort n'a pas de sortie dans le système. C'est la raison de
  la validation à deux, et la phrase « Un avoir émis ne se retire pas. »
- **Réécrire le bon de livraison remis après la facture** : non. Le bon et
  la facture restent concordants ; l'avoir dit l'écart.
- **Initier un remboursement par carte depuis le back-office** : autre
  chantier (`facture-carte-et-remboursements.md:155`).
- **Un fichier de virement sortant** : rien n'existe ; le remboursement se
  fait à la banque et se constate.

### 14. Questions ouvertes

**Pour Hugo :**

- **Q1** — La contestation : un motif de l'avoir (proposé), ou un objet à
  part où le client conteste ?
- **Q2** — L'e-mail : envoyé par défaut pour un avoir de l'équipe (proposé,
  case cochée), contre le choix « aucun e-mail par défaut » des autres
  rattrapages (§ 24) ? L'avoir est un document adressé au client.
- **Q3** — « Mes factures » : le total dû soustrait désormais les avoirs
  imputés. Cela revient sur Q2 du 2026-10-21 (« avoirs non soustraits »).
- **Q4** — Une facture déjà prélevée : rembourser par virement (proposé en
  v1), ou garder un crédit à déduire du prélèvement suivant (P8f) ?
- **Q5** — Un avoir par commande en v1 : un prix faux sur tout un mois fait
  un avoir par commande. Acceptable, puisque l'avoir est l'exception ?
- **Q6** — Les remises fixes et le bon de fidélité : au prorata, ou
  seulement avec la commande entière (proposé pour le bon de fidélité) ?
- **Q7** — Une proposition en attente retient l'encaissement de la facture
  corrigée (proposé), à la place de « la prochaine facture du payeur » (§ 26).
- **Q8** — Une commande créditée compte « rattrapée » dans le taux, même des
  semaines après sa période. D'accord ?
- **Q9** — Les droits : proposer un avoir avec `b2b_accounting_adjustments:write`
  (comme les autres rattrapages), ou exiger aussi `b2b_accounting:write` ?

**Pour le cabinet :**

- Une suite commune factures et avoirs : conforme (c'est l'existant) ?
- Un avoir par lignes avec une ligne « écart de prix » : la forme est-elle
  admise ?
- Les remises rendues au prorata de la marchandise créditée.
- Le délai pour émettre un avoir, et ce qu'il fait à la TVA déjà déclarée.
- La compensation d'un avoir sur un prélèvement suivant, et ce que l'avis de
  prélèvement doit en dire.
- BT-23 (cadre de facturation) d'un avoir ; la transmission de l'avoir au
  client, et demain par la plateforme agréée.
- Le dépôt d'un avoir sur Chorus Pro, et un avoir partiel sur une facture
  publique.

### 15. À ouvrir au bâti

- Le verrou de la constitution du lot, et l'ordre des verrous avec le geste.
- Tous les lecteurs de `OrderCollectionState` et de `CollectionExclusionReason`.
- L'écrivain de `order_collection` pour `credited`.
- `collection-notice-plan.ts`, `collection-notice-wording.ts`, le CSV du lot.
- `invoice-notice-recipients.ts`, le gabarit et le dictionnaire des e-mails.
- `my-invoices-view-support.ts`, `issued-invoice-view-support.ts`, les
  contrats des vues de facture.
- `prisma-unpaid-transfer-invoices.reader.ts`, `transfer-arrears.ts`.
- La vue par clôture : une commande facturée dont le pointage tombe.
- Les points de fidélité d'une commande au compte créditée.
- L'identifiant exact de l'avertissement Mustang pour BT-26.
- Qu'une commande engagée relue par `toBillableInvoiceOrder` rende les lignes
  que la facture a prises.

## 16. Contredit (`vitruve`, 2026-11-29) — l'emporte sur les §§ 1 à 15

Vérifié à la main le 2026-11-29 :

- la constitution prend le verrou de l'entité **avant** les lignes `orders`
  (`constitute-collection-batches.handler.ts`, `this.lock.acquire(legalEntityId)`) ;
- la cohérence Factur-X du dépôt refuse plus d'un demi-centime d'écart entre
  la TVA d'un taux et `arrondi(base × taux)` (`facturx-arithmetic.ts`,
  BR-S-09), et le rendu l'applique avant de produire le PDF.

### En simple, ce qui change

- **L'avoir ne se fige plus sur « où va l'argent ».** La facture a un seul
  nombre, son **reste dû** : TTC, moins ce qui est encaissé, moins les avoirs,
  plus ce qui a été remboursé. S'il est positif, le prélèvement ou le virement
  le prennent. S'il est négatif, c'est un **trop-perçu à rembourser**. Un
  prélèvement rejeté ou un virement arrivé plus tard changent ce nombre tout
  seuls.
- **L'avoir se propose à tout moment**, même si le lot du mois est déjà
  constitué. Le lot garde alors l'ancien montant, et l'avoir devient un
  trop-perçu une fois ce montant prélevé. C'est le cas courant : le lot part
  une heure après la clôture.
- **Les montants de l'avoir viennent du même calcul que la facture** : on
  découpe la commande telle que facturée, puis la commande moins ce qui est
  repris, et l'avoir est la différence.

### B1 — l'ordre des verrous

**Toujours** dans cet ordre :

1. le verrou de l'entité ;
2. **toutes** les lignes `orders` de la facture, triées (`lockAll`,
   `COLLATE "C"`, comme le virement reçu) ;
3. la ligne `invoice` ;
4. le compteur.

C'est l'ordre de la constitution. Le verrou de l'entité n'est plus
conditionné à l'imputation (il n'y en a plus de figée). La ligne s'ajoute au
tableau de `verrous-de-l-annulation.md`.

### B2 — une seule arithmétique

L'avoir vaut `découpe(commande facturée) − découpe(commande moins tout ce qui
est crédité)`, en cumulé, moins les avoirs antérieurs de la même commande.
Les deux découpes passent par le même `splitInvoiceOrder` et le même
`invoiceVatBreakdown` que la facture.

- **Plus de formule de prorata** : l'éligibilité aux remises, les promotions
  chaînées, les frais et le bon de fidélité sont justes par construction.
- **La restriction du bon de fidélité tombe** (Q6 tranchée) : une commande
  qui en porte se crédite aussi en partie.
- **Un écart de prix** se calcule de la même façon : la commande, avec la
  ligne au bon prix, est découpée, puis soustraite.

### B3 — le centime d'arrondi : la maison l'absorbe

- **La TVA d'un avoir est toujours `arrondi(base × taux)`**, par taux. C'est
  ce que la cohérence Factur-X exige, et ce que le rendu vérifie. Le « reste
  exact » du § 1 est retiré.
- La somme des avoirs d'une facture peut donc s'écarter de la TVA de la
  facture d'**un centime par taux**, dans un sens ou dans l'autre.
- **`assertWithinCorrected`** admet que la TVA créditée cumulée dépasse la TVA
  facturée d'**au plus un centime par taux**, et seulement quand la base
  créditée cumulée égale la base facturée. Il refuse toujours une base qui
  dépasse.
- **Le reste dû** : une valeur absolue d'au plus un centime par taux de la
  facture vaut zéro. Elle n'est ni prélevée, ni remboursée, et la facture se
  dit « soldée par avoir ». L'écart est écrit sur l'avoir (`rounding_cents`),
  pour l'export comptable.
- **La même faille existe déjà** dans l'avoir des remboursements carte
  (`refund-credit-note.ts`, le solde exact sur le dernier avoir). Elle est
  hors de ce plan, et signalée à Hugo.

### B4 et B5 — un reste dû dynamique

L'imputation figée (`invoice` / `to_refund`) est **retirée**.

- **Le reste dû** est `invoiceDueOf({ ttc, encaissé, avoirs de l'équipe,
remboursements notés })`, une seule fonction pure, lue par tous les
  lecteurs du § 3 et de S5.
  - **Encaissé** = le déjà payé, le virement reçu, le lot **déposé** et non
    tombé, et « réglée autrement ».
  - Un retour, une re-présentation ou un fichier rejeté font retomber
    l'encaissé, et le reste dû se recalcule.
- **Trop-perçu** = −reste dû, quand il est négatif (au-delà de la tolérance
  B3). Il apparaît dans « Avoirs à rembourser ».
- **« Noter le remboursement »** refuse :
  - tant qu'un retour attend sur la facture ;
  - un montant supérieur au trop-perçu.

  Un remboursement noté, puis un retour bancaire, rendent le reste dû
  positif : le lot suivant le prélève. C'est cohérent, et dit à l'écran.

- **Le virement reçu** (B5) accepte un montant égal **au reste dû, ou au TTC
  d'avant les avoirs**. Le second fait naître un trop-perçu. Le refus
  `BankTransferAmountMismatchError` nomme les avoirs et les deux montants
  admis.
- **Une facture passée en perte** (`written_off`) : refus en v1, avec « voyez
  avec la comptabilité ». Un avoir y baisserait une perte, pas une dette.
- **Les refus « lot constitué » et « retour en attente » du § 6 sont
  retirés** : l'avoir passe, le reste dû le reflétera.
- **La retenue `credit_note_pending`** à la constitution reste. Elle ne vaut
  que pour une proposition `pending` ou `executing` : une proposition refusée
  ou retirée ne retient rien. Le refus et la cloche disent l'ordre des
  gestes : valider l'avoir avant que le lot se constitue.

### Les sérieux, et ce qui change

- **S1** : le délai réel entre la constitution et le dépôt sera mesuré au bâti
  (le réglage de l'automate en production). Le reste dû dynamique rend le cas
  de Clara atteignable : il n'y a plus de refus « lot constitué ».
- **S2** : **un seul abonné**, sur `invoice.credit_note_issued`, rend le PDF
  puis envoie l'e-mail si l'avoir le demande. C'est la règle de
  `send-invoice-notice.handler.ts`. `RenderCreditNoteDocument` est remplacé
  pour les avoirs de l'équipe, et garde les avoirs des remboursements.
- **S3** : `StaffCreditNoteDesk` relit d'abord `staff_credit_note` par
  `proposal_id` et rend l'avoir trouvé, avant toute comparaison. Un rejeu
  au-delà des 7 jours de rétention des intentions ne fait jamais un second
  avoir.
- **S4** :
  - à l'exécution, les lignes relues de toutes les commandes de la facture
    sont rapprochées des lignes du 380, et le geste refuse s'il y a un écart
    (« la facture ne correspond plus à ses bons : voyez avec la
    comptabilité ») ;
  - `credited` range les composantes de la clé de ligne, pas la chaîne.
- **S5**, les lecteurs du reste dû, tous engagés :
  - les virements en retard et leur total ;
  - le statut client : la règle `credited` passe **avant** `blocked` et
    avant la règle du virement ;
  - `engagementFrom` : son `default` devient un `switch` exhaustif ;
  - le plafond d'encours du comptoir ne compte plus une commande créditée
    entière ;
  - les contrats `OrderCollectionStateView` et les raisons d'exclusion, avec
    leurs libellés au back-office (`accounting-values.ts`,
    `cycle-statement-card.ts`) ;
  - l'avis de prélèvement et le CSV du lot, à ouvrir au bâti.
- **S6, l'irréversibilité** : un avoir émis ne se retire pas, un avoir sur un
  avoir est refusé, et une commande créditée ne se refacture pas. Un avoir
  faux (« commande entière » cochée par erreur) n'a donc pas de sortie dans le
  système. **À décider par Hugo** (Q10), en le sachant : accepter, avec la
  validation à deux comme garde, ou prévoir une **facture de
  régularisation** (380) pour défaire un avoir faux (lot P8k).

### Mineurs repris

- **Les contrats déjà changés par P6** : `act` est déjà une union, et
  `delivered_correction` est déjà dans les gestes. M5 vient après la
  migration des CHECK de P6.
- **Les CHECK** :
  - le CHECK des motifs de la trace est global : il admet les motifs de
    l'avoir, et un CHECK `accounting_adjustment_credit_note_validated`
    exige `proposal_id` pour `credit_note`, comme P6 ;
  - `credited` dans `order_collection` porte un CHECK qui cite son avoir,
    comme `settled_by_transfer` cite son virement ;
  - un CHECK accorde `staff_credit_note.corrected_invoice_id` avec
    `invoice.corrects_invoice_id`.
- **La saisie** : une même clé de ligne venue de plusieurs bons se fusionne
  avant la règle « une fois chacune ».
- **Les routes** : celle de l'aperçu, en `POST`, porte `@Idempotent`. Les
  textes de « Mes factures » passent par `copy:digest`.
- **`seen`** ne porte plus `invoiceDueBeforeCents` : une seconde proposition
  sur la même facture échouerait sans conflit réel. Il porte les montants de
  l'avoir et la base restante par taux.
- **Les pannes** : une erreur technique **déterministe**
  (`UnsettledPartialOrderError`) est classée comme un refus (`failed`), pas
  comme une panne. Elle s'ajoute à la liste fermée de
  `proposal-execution-failures.ts`.
- **Le pointage** : un exécuteur peut dire qu'il ne fait pas tomber le
  pointage (`dropsPointage = false`). L'avoir le dit : sa commande est déjà
  facturée.
- **Le déploiement** : P8b, P8c et l'écran « Mes factures » de la boutique
  partent ensemble, sinon `credited` est servi à un front qui ne le connaît
  pas.

### Les questions, mises à jour

- **Q4** est tranchée par B4 : un trop-perçu se rembourse par virement noté.
  Le crédit sur le prélèvement suivant reste P8f.
- **Q6** est tranchée par B2.
- **Q10**, neuve : l'avoir faux (S6).

## 17. Recontredit (`vitruve`, 2026-11-29) — mis de côté par Hugo

La seconde contradiction, sur le § 16, a trouvé quatre bloquants. Ils ne se
corrigent pas dans ce plan : ils touchent **le modèle du prélèvement**.

### Ce qui bloque

1. **On ne sait pas ce qui a été encaissé pour une facture.** Une ligne de
   prélèvement couvre plusieurs factures sans garder leur part
   (`collection_batch_line_invoice` n'a pas de montant ; la ligne vaut Σ TTC,
   `collection-debit-drafts.ts`). « Réglée autrement » est un état par
   commande, sans montant. Un reste dû par facture ne peut donc pas se
   calculer sans changer ce modèle.
2. **« Soldée par avoir » (`credited`) casse le dépôt.** Sur un bon d'un lot
   constitué, le dépôt appelle `collect()`, qui n'accepte que `batched` : le
   lot de **tous** les clients ne se déposerait plus. Le virement refuse aussi
   un bon `credited`.
3. **La différence de deux découpes ne rend pas les remises.** La découpe lit
   des montants **figés** (remise, bon de fidélité, parts des remises
   chaînées). « La commande moins le crédité » avec les mêmes montants figés
   ne rend rien : l'avoir de Clara vaudrait 5,06 € au lieu de 4,81 €. Rendre
   la remise demande de la recalculer, donc le moteur de prix : c'est une
   seconde arithmétique, que le prorata du § 1 assumait.
4. **L'arrondi dérive de plus d'un centime.** Avec k avoirs sur un taux,
   l'écart atteint environ k/2 centimes : dix avoirs « commande entière » de
   100 c HT à 5,5 % ne passent pas, le dernier est refusé.

S'y ajoutent :

- aucun verrou commun entre l'avoir et le dépôt, le rejet ou le retour ;
- un virement « reste dû ou TTC » ambigu sur plusieurs factures ;
- un centime absorbé que personne ne lit.

### Deux voies

|                                                          | **A — étroite** (recommandée pour une v1)                                                                                                                      | **B — complète**                                                                                                                         |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Quand l'avoir passe                                      | sur une facture **sans encaissement engagé** : aucune ligne de lot vivante, aucun virement reçu, rien de réglé autrement                                       | à tout moment                                                                                                                            |
| Le cas de Clara (le lot part une heure après la clôture) | l'équipe **annule le lot** (le geste existe), propose et valide l'avoir, puis reconstitue. Le refus dit cet ordre                                              | direct                                                                                                                                   |
| Le modèle du prélèvement                                 | inchangé : le lot lit TTC − avoirs d'une facture pas encore engagée                                                                                            | **un montant par facture** dans la ligne de lot, un règlement par facture, un reste dû dynamique : un chantier du prélèvement à lui seul |
| Une facture déjà encaissée                               | refus : « déjà prélevée : remboursez à la main et notez-le » (hors système en v1)                                                                              | trop-perçu à rembourser, dans le système                                                                                                 |
| Les remises rendues                                      | au **prorata** (§ 1), seconde arithmétique assumée, avec une garde « base ≥ 0 par taux »                                                                       | idem, ou recalcul par le moteur de prix                                                                                                  |
| L'arrondi                                                | TVA = `arrondi(base × taux)`. La tolérance vaut au plus ⌈k/2⌉ centimes par taux, et la facture est « soldée » quand la base restante est nulle sur chaque taux | idem                                                                                                                                     |
| `credited`                                               | **pas d'état neuf** : une facture au reste dû nul sort des candidats du lot                                                                                    | à concevoir avec le modèle                                                                                                               |

**Recommandation** : A. Le pointage retient la facture, donc l'avoir est
l'exception. A ne touche pas au prélèvement, que tous les clients au compte
traversent chaque mois. B est un chantier du prélèvement, à ouvrir quand la
voie A ne suffira plus.

### Ce que Hugo tranchera, quand il rouvrira le sujet

- **A ou B.**
- **Q10**, l'avoir faux (§ 16, S6).
- Les questions **Q1 à Q9** restantes (§ 14), relues avec la voie choisie.

Le reste dû par facture de la voie B, le centime absorbé et l'export
comptable vont aussi au **cabinet**.

## 18. Rouvert (Hugo, 2026-12-13) — le second rattrapage, après contestation

> **À contredire par `vitruve`** avant Hugo : il touche à l'argent. Chaque
> affirmation sur l'existant a été ouverte le 2026-12-13.

### En simple

Deux filets, l'un après l'autre, sur le même chemin :

```mermaid
flowchart LR
  B["Bon livré"] --> P{"Pointage<br/>avant la facture"}
  P -->|"écart vu"| R1["1er rattrapage<br/>livré corrigé, complément,<br/>remplacement, annulation constatée"]
  P -->|"rien vu"| F["Facture émise"]
  R1 --> F
  F --> C{"Le client conteste"}
  C -->|"fondé"| R2["2e rattrapage : l'avoir<br/>proposé puis validé à deux"]
  C -->|"non fondé"| N["Réponse, rien n'est émis"]
```

- **Avant la facture**, l'équipe pointe et corrige la commande elle-même :
  c'est le premier rattrapage, en production.
- **Après la facture**, la facture est gelée. Ce qui a échappé au pointage
  remonte par le client, qui **conteste**. Si la contestation est fondée,
  l'équipe propose un **avoir**, et une autre personne le valide : c'est le
  second rattrapage.
- L'avoir reste **l'exception**. Si les avoirs se multiplient, c'est le
  pointage qu'il faut regarder, pas l'avoir.

### Ce que le cadre tranche

1. **L'avoir est un geste de rattrapage comme les autres.** Il prend la
   validation à deux qui existe, sans en bâtir une seconde : une proposition
   dans `accounting_adjustment_proposal` (`accounting-adjustments.prisma:123`),
   avec un geste neuf `credit_note`. La liste fermée des gestes vaut
   aujourd'hui `observed_cancellation`, `delivered_correction`, `supplement`,
   `substitution` (`20261129180200_le_geste_du_remplacement/migration.sql:23`).
   La migration qui l'étend est additive. On garde la même mécanique : ce que
   l'auteur a vu (`seen`), rejoué à la validation, une seule proposition
   vivante par commande (index partiel `accounting_adjustment_proposal_live_unique`),
   « valider deux fois » rend « déjà validée », et une panne remet la
   proposition en attente. Le geste a lieu chez son propriétaire, le bloc
   `invoicing`, par la porte unique `OrderInvoiceRequests` (`le-bloc-invoicing.md` § 2.2).
2. **La contestation est le motif, pas un objet, en v1.** C'est la Q1 du
   § 9, tranchée dans ce sens. Le `reason_code` dit le cas (`delivered_less`,
   `billed_by_mistake`, `cancelled_after_invoice`, `wrong_price`). La
   contestation se trace par le texte obligatoire : qui a contesté, quand et
   par quel canal. L'objet « contestation » que le client ouvrirait depuis
   « Mes factures » (§ 9, lot P8j) reste fermé tant que les contestations
   arrivent par téléphone ou par e-mail.
3. **Les quatre cas de la Partie 1 sont les miroirs des rattrapages
   d'avant facture** :

   | Avant la facture (rattrapage 1) | Après la facture (avoir)       |
   | ------------------------------- | ------------------------------ |
   | livré corrigé                   | livré moindre                  |
   | annulation constatée            | commande annulée après coup    |
   | remplacement                    | article facturé à tort + écart |
   | complément                      | **aucun avoir** (voir 4)       |

4. **Un oubli en faveur du client ne s'avoire pas.** Un article livré en
   plus après la facture ne se corrige pas par un avoir, qui ne peut que
   **réduire**. La sortie est une facture libre (`plan-facture-libre.md`), ou
   rien. Le refus le dit.
5. **La voie A, recommandée, se lit naturellement dans ce cadre.** Le
   rattrapage d'avant facture refuse déjà tout ce qui toucherait un montant
   facturé, relevé ou prélevé (`le-pointage-et-les-rattrapages.md`,
   « La facture émise est la frontière »). L'avoir de la voie A refuse à son
   tour tout ce qui toucherait un **encaissement engagé** : une ligne de lot
   vivante, un virement reçu, un règlement « autrement ». Chaque refus nomme
   le geste de sortie : annuler le lot et reconstituer, ou rembourser à la main
   et le noter. Le modèle du prélèvement ne change pas (§ 17, bloquants 1 et 2).

### Ce que le cadre ne tranche pas (pour Hugo)

- **A ou B** (§ 17). Le cadre « exception après contestation » plaide pour
  A. Une contestation tombe pourtant souvent **après** le prélèvement, puisque
  le client découvre l'écart en lisant sa facture ou son relevé. Dans ce cas,
  A refuse et renvoie au remboursement manuel. Il faut donc **compter** les
  contestations post-prélèvement avant de choisir, pas supposer leur nombre.
- **Les remises rendues** au prorata (seconde arithmétique, § 17
  bloquant 3), à faire valider par le cabinet.
- **L'avoir faux** (Q10) : un avoir validé par erreur ne se corrige que par une
  facture libre, qui est l'inverse d'un avoir. À confirmer.

### À vérifier au bâti

- Une proposition d'avoir vivante sur une commande **déjà facturée** :
  `orderProposalBlockers` (`adjustment_pending`) retient-il quelque chose ?
  La commande est hors de l'assiette (`readInvoicingBase` exclut les bons
  facturés). Il ne doit donc pas retenir la facture **suivante** du client.
  À éprouver en e2e.
- Le brouillon des rattrapages à articles
  (`20261203100000_le_brouillon_des_rattrapages_a_articles`) : l'avoir par
  lignes le réutilise-t-il, ou garde-t-il sa propre saisie ?

### Contredit (`vitruve`, 2026-12-13) — l'emporte sur ce qui précède dans ce §

Trois bloquants, vérifiés en ouvrant le code. Chacun change le plan.

- **B1 — un avoir en double après une panne.** La validation se fait en trois
  temps, et l'étape 2 (le geste chez le propriétaire) tourne hors de toute
  unité de travail (`approve-proposal.handler.ts:66-83`). Or `Invoices.credit`
  (`invoicing/channels/requests/invoices.ts:48`) ne prend ni identifiant ni
  clé d'intention. Si l'étape 3 échoue après l'émission, une nouvelle
  validation émet un second avoir, avec un numéro neuf qui ne se rend pas.
  **Correction** : un appel d'avoir neuf, scellé par un identifiant que la
  proposition assigne. Le bloc `invoicing` rend l'avoir déjà émis sous cet
  identifiant au lieu d'en émettre un autre, et relit les avoirs antérieurs
  sous son propre verrou sur la facture.
- **B2 — la clé est la commande, l'objet est la facture.** L'index vivant
  porte sur `order_id`. Deux contestations sur deux bons d'une même facture
  donneraient deux propositions concurrentes sur le même reste à créditer.
  **Correction, décidée par Hugo le 2026-12-13** : la clé de l'avoir est la
  **facture**. La proposition `credit_note` porte `invoice_id`, et un index
  partiel l'astreint à une seule proposition vivante par facture. Voir
  « La forme » ci-dessous.
- **B3 — l'avoir fausse le pointage et son taux.** L'étape 3 fait toujours
  tomber le pointage (`approve-proposal.handler.ts:194`) et écrit une trace
  `accounting_adjustment`, sur laquelle se compte le taux de rattrapage.
  **Correction** : la chute du pointage et l'entrée dans le taux deviennent
  une propriété de chaque geste. `credit_note` ne fait pas tomber le pointage
  et se compte à part, sous la forme d'un taux d'avoirs, qui mesure ce que le
  pointage a laissé passer.

Les sérieux, repris :

- **La migration** étend quatre CHECK (gestes et motifs, côté proposition et
  côté trace) et ajoute la validation propre au geste, plus la liste du
  brouillon si celui-ci sert. Le type `AdjustmentProposalGesture` de
  `@lfd/contracts` gagne une valeur : un ajout, que le back-office doit
  tolérer. À chiffrer contrainte par contrainte au premier lot.
- **Montant ou lignes.** `credit` ne prend qu'un montant, et le résultat
  d'une proposition est plat (`adjustment-proposal.ts:35`). Tranché par
  l'alerte de double traitement, qui demande de savoir quelles lignes un
  avoir a reprises : **des lignes**, gardées par le commerce (« La forme »
  ci-dessous). Le résultat rend le numéro et le TTC en chaînes.
- **La porte.** `OrderInvoiceRequests` est un service du **commerce**. Le
  rejugement de la règle commerciale (« ce bon, ces lignes ») revient à
  l'exécuteur du commerce. Celui du reste à créditer revient au bloc
  `invoicing`.
- **Les lecteurs de `pendingAmong`** (pointage, tableau de clôture,
  livraisons non confirmées) verraient un « rattrapage en attente » sur un
  bon facturé. Le filtrer sur les gestes d'avant facture.
- **La voie A peut n'avoir aucun objet.** Si les contestations tombent
  presque toutes après l'encaissement, A refuse presque toujours. Le
  remboursement par carte émet déjà son avoir (`refund-reconciler.ts:73`),
  mais le client au compte n'a rien. **Ce comptage se fait avant de bâtir**,
  et il décide entre A et B.
- **L'irréversibilité.** Un numéro d'avoir consommé ne se rend pas. C'est
  pourquoi B1 passe avant tout le reste.

Non vérifié par `vitruve` : si `issuer.credit` sérialise déjà deux avoirs
sur une même facture. C'est à ouvrir au premier lot.

### La forme : un avoir global, composé bon par bon (décidé par Hugo le 2026-12-13)

Trois besoins, une seule forme :

- **l'avoir global** : une contestation qui touche plusieurs bons d'une
  facture donne **une seule pièce** ;
- **l'avoir sur un seul bon** : le même geste, avec un seul bon ;
- **une alerte** quand une ligne a déjà été reprise par un autre avoir.

```
Facture FA-…-000123 (bons CMD-1042, CMD-1057, CMD-1063)

Avoir FA-…-000131, qui corrige la 123
  CMD-1042 · croissant   −4 (livré moindre)       −4,81 €
  CMD-1063 · quiche      −1 (facturé à tort)      −6,33 €
  ───────────────────────────────────────────────────────
  Total, ventilé par taux de TVA                 −11,14 € TTC
```

**La saisie** se fait bon par bon. Chaque ligne nomme le bon, l'article, la
quantité reprise ou l'écart de prix, et son motif. Un bon peut être repris
en entier (« la commande entière », frais compris). L'avoir sur un seul bon
n'est pas un geste à part : c'est un avoir global qui n'a qu'un bon.

**La composition.** Le commerce calcule chaque ligne au prix de la facture,
avec sa part de remise rendue (prorata, § 17 bloquant 3), puis réduit
l'ensemble à un total négatif **ventilé par taux de TVA**, comme la facture.
Le bloc `invoicing` reçoit les lignes regroupées par taux, avec les bons
cités (`orders: CitedOrder[]` existe déjà dans `OrderCreditNoteRequest`,
`order-invoice-requests.ts:54`), et émet **un** avoir sous **un** numéro.

**Le registre des lignes créditées.** Pour que l'alerte soit possible, le
commerce garde chaque ligne d'un avoir validé : facture, bon, article,
quantité, montant HT, avoir émis. C'est une table du contexte des
rattrapages, écrite à l'étape 3 de la validation, en ajout seul.

**L'alerte de double traitement**, à la saisie puis rappelée au
validateur :

| Cas                                                                           | Effet                                                                                                         |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| La ligne a déjà été reprise, en partie, par un autre avoir                    | **alerte** : « déjà reprise par FA-…-000131 (2 sur 40) », avec un lien vers cet avoir. On peut continuer      |
| La quantité reprise dépasserait la quantité facturée moins celle déjà reprise | **refus** : « il ne reste que 38 croissants à reprendre sur CMD-1042 »                                        |
| La facture porte un avoir **sans lignes** (remboursement carte)               | **alerte** au niveau de la facture : « un avoir de remboursement de 12,00 € existe, sans détail par article » |
| Le total dépasserait le reste créditable de la facture                        | **refus** (`credit_exceeds_remaining`, déjà dans le bloc)                                                     |

L'alerte ne bloque pas, parce qu'une seconde reprise peut être légitime (une
seconde contestation sur le même article). Le refus tient la règle qui ne se
discute pas : on ne reprend pas plus que ce qui a été facturé.

**Ce qu'il faut dans le modèle** (le tout additif) :

- `accounting_adjustment_proposal.invoice_id`, opaque, et `order_id` rendu
  facultatif. Un CHECK impose `invoice_id` pour `credit_note` et `order_id`
  pour les autres gestes.
- Un index partiel : une proposition vivante par `invoice_id` pour
  `credit_note`. L'index par commande reste celui des autres gestes.
- `seen` porte l'état de la facture : le reste créditable par taux, les
  numéros des avoirs déjà émis et, pour chaque ligne proposée, la quantité
  déjà reprise. Un avoir validé entre-temps fait refuser la validation, qui
  doit être reproposée sur l'état neuf.
- La table du registre des lignes créditées.
- Le brouillon de saisie couvre plusieurs bons. Le brouillon actuel est rangé
  par commande : à étendre ou à doubler, c'est à décider au premier lot.

**B1 passe toujours en premier** : l'émission scellée par l'identifiant de la
proposition. Le registre et l'alerte reposent sur un avoir qui n'est jamais
émis deux fois.

### Recontredit (`vitruve`, 2026-12-14) — l'emporte sur « La forme »

Les besoins ne changent pas : avoir global, avoir sur un seul bon, alerte de
double reprise. Ce qui change, c'est **où il vit** et **ce qu'il lit**. Trois
bloquants, vérifiés en ouvrant le code.

- **B4 — la facture émise ne sait pas quel bon porte quelle ligne.** Une
  ligne de facture n'a que sku, libellé, quantité et prix, sans bon
  (`invoicing/invoice/domain/entities/invoice.types.ts:93-118`).
  `invoice_order` ne fige que le HT du bon. Le plafond « facturée − déjà
  reprise » relirait donc la commande, qui n'est pas la pièce, et deux bons
  portant le même sku se confondent.
  **Correction** : à l'émission de la facture, figer dans la même
  transaction la quantité et le HT par (bon, sku) dans une table du commerce.
  Le plafond et l'alerte ne lisent que ce gel. C'est un lot **préalable**, qui
  touche l'émission mensuelle et doit donc être éprouvé en e2e avant tout
  avoir. Les factures émises avant ce lot n'ont pas de gel : un avoir sur
  l'une d'elles se fait sans plafond par ligne, avec une alerte qui le dit.
- **B5 — le registre doit venir de l'avoir émis, pas de la proposition.**
  L'étape 3 ne reçoit qu'un résultat plat (`adjustment-proposal.ts:35`). Une
  panne entre l'étape 2 et l'étape 3 laisse un avoir émis sans aucune ligne au
  registre. **Correction** : le registre s'écrit **dans la transaction qui
  émet l'avoir**, à partir de ses lignes, sous l'identifiant scellé de B1. Le
  plafond refuse aussi tant qu'une proposition d'avoir est en cours de
  validation (`executing`) sur la facture.
- **B6 — la proposition de rattrapage est clé par commande partout.**
  `order_id` et `order_reference` sont NOT NULL, la trace
  `accounting_adjustment.order_id` aussi, et le fait du journal a la commande
  pour sujet. Le contrat servi au back-office porte `orderId: string`
  (`packages/contracts/shared/src/accounting-adjustment-proposal.ts:223`).
  Rendre ces champs facultatifs casse un contrat en ligne (§ 0).
  **Correction, décidée par Hugo le 2026-12-14** : l'avoir prend **sa
  propre proposition**, une
  table voisine clé par facture (`credit_note_proposal`, une proposition
  vivante par facture). Elle reprend les **règles** de la validation à deux
  (auteur ≠ validateur sauf droit propre, `seen` rejoué, « déjà validée »,
  panne → en attente) sans en partager la table. Le fait du journal a la
  facture pour sujet. Les rattrapages d'avant facture ne bougent pas, et les
  points B3 (pointage), S1 (index par commande) et S5 (taux à part) tombent
  d'eux-mêmes : l'avoir ne touche ni la trace ni l'index par commande, et le
  taux d'avoirs se compte sur sa propre table. Le partage du code de
  validation (une règle, pas du code semblable) se décide au bâti.

Les sérieux, repris :

- **L'émission d'un avoir de l'équipe est une demande neuve** dans
  `invoicing`. `credit` refuse toute facture non acquittée
  (`credit-note-request.ts:24-26`, `credit_not_prepaid`), donc toute facture
  du mois, et ne prend qu'un montant. La demande neuve prend des lignes par
  taux, l'identifiant scellé, les bons cités, et accepte une facture au compte
  sous la voie A. `OrderCreditNoteRequest` n'est pas réutilisable en l'état.
- **Le registre** garde, par ligne : facture, bon, sku, quantité, HT, part de
  remise rendue et taux. La remise au prorata cumulé (§ 17) en a besoin.
- **Les frais** (port, surtaxe) sont une ligne du registre avec leur propre
  clé par bon. « La commande entière » veut dire « tout ce qui n'a pas encore
  été repris sur ce bon », frais compris.
- **Le brouillon** : l'avoir a son propre brouillon, clé par facture, comme sa
  proposition. Le brouillon des rattrapages à articles ne bouge pas.
- **L'arrondi** : chaque avoir est ventilé par taux sur l'ensemble de ses
  bons, avec la règle du § 17 (TVA = arrondi(base × taux), tolérance de
  ⌈k/2⌉ centimes par taux).

**Les lots, dans l'ordre :**

1. le gel de la facture par (bon, sku) (B4) ;
2. la demande d'avoir neuve dans `invoicing`, scellée et avec son registre
   (B1, B5) ;
3. la proposition d'avoir, le brouillon, l'alerte et l'écran (B6) ;
4. l'e-mail, le PDF et « Mes factures ».

Non vérifié :

- si une commande facturée peut encore changer ses lignes, ce qui rendrait
  le gel B4 indispensable même pour une facture d'un seul bon ;
- si les lignes d'une facture de bons sont agrégées par sku entre bons ;
- si `issuer.credit` sérialise deux avoirs sur une même facture.

### Le compte des contestations (Hugo, 2026-12-14)

**Aucune contestation à ce jour.** Le choix entre A et B n'a donc pas de
donnée sur laquelle s'appuyer, et ne se fait pas maintenant.

- **Rien ne se bâtit d'avance.** Quatre lots, dont un qui touche l'émission
  de la facture du mois, sont un coût sans usage tant que personne ne
  conteste.
- **Le risque assumé** : la première contestation fondée n'a pas de sortie
  dans le système. Un avoir fait à la main, hors de la suite de numéros,
  n'est pas une solution : la numérotation est unique par société. Ce cas
  va au cabinet le jour venu, et il déclenche le bâti.
- **Ce qui déclencherait le bâti plus tôt** : une contestation, ou un
  pointage qui laisse passer des écarts.
