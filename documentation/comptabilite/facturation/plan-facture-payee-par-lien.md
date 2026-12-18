# Plan — la facture d'une période payée par lien (I0 → I2)

> **En production le 2026-12-18** (`fc609f5d11`). **Plan**, écrit le 2026-12-18. **I0 bâti** (commit `2b1202b784`), **I1
> bâti le 2026-12-18** (§ 4, et ce qui en a été bâti au § 4.4), **I2 bâti
> le 2026-12-18, API et fronts** (§ 5.5 : ce qui est bâti, les écarts, ce
> qui reste), **l'e-mail de la facture bâti le 2026-12-18**. Touche
> **l'argent** et élargit une valeur en base : contredit par `vitruve` avant
> Hugo (§ 9).
>
> 🔴 **Contredit par `vitruve` le 2026-12-18 : quatre BLOQUANTS, sept
> SÉRIEUX. La révision est au § 9 et l'emporte sur les §§ 3 à 7.**

## 0. La demande

> « je vais avoir besoin de passer un compte pro en lien de paiement
> hebdomadaire » — puis « ok va pour le 48, lance le plan I0 → I2 » — Hugo,
> 2026-12-18.

Le lot **I0 → I2** de [`feuille-de-route.md`](../../payment/feuille-de-route.md)
(§ 2, n° 2, et la décision du 2026-11-23 « le moyen appartient à la
facture »). Le code Factur-X est tranché : **48, carte bancaire** (UNTDID 4461),
choisi par Hugo le 2026-12-18 sans attendre le cabinet.

## 1. En simple

Aujourd'hui un client **au compte** règle sa facture de période de deux
façons : **prélèvement** ou **virement**. On ajoute une troisième :
**la carte, par lien**.

- Sur la fiche du payeur, « Moyen de règlement » propose **Carte par lien**.
- Son **rythme** reste celui de son mode de facturation : chaque semaine,
  deux fois par mois ou chaque mois (rien à bâtir, il existe).
- À chaque clôture, la facture est émise comme aujourd'hui, avec le moyen
  **carte (48)** et un **reste à payer** ; un **lien de paiement** est ouvert
  pour elle, et l'e-mail de la facture porte un bouton « Payer par carte ».
- Le client paie sur la page `/payer/…` qui existe déjà. La facture passe
  **réglée** toute seule, et la comptabilité reçoit l'avis habituel.
- Rien n'est prélevé, aucun mandat n'est demandé.

```mermaid
flowchart LR
  A[Clôture de la période<br/>hebdo, bimensuelle, mensuelle] --> B[Facture émise<br/>moyen 48, reste à payer]
  B --> C[Lien de paiement ouvert<br/>sujet invoice]
  C --> D[E-mail de la facture<br/>bouton Payer par carte]
  D --> E[Le client paie<br/>page /payer]
  E --> F[La facture est réglée<br/>avis à la comptabilité]
```

Trois lots, dans cet ordre : **I0** défait un piège sans rien changer pour
personne, **I1** apprend au bloc `invoicing` qu'une facture se paie par carte,
**I2** ouvre le choix au payeur et branche l'émission.

## 2. Ce qui existe (ouvert et vérifié le 2026-12-18)

| Pièce                                                                                                                                                                                                        | Où                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Le mode de facturation `monthly` / `semimonthly` / `weekly` d'un payeur                                                                                                                                      | `lafoliecoffee/accounting/domain/value-objects/billing-mode.ts`                                                                         |
| Le moyen du payeur, `sepa_debit` \| `bank_transfer`, historique append-only, `CHECK ("means" IN ('sepa_debit','bank_transfer'))`                                                                             | `collection-means.ts`, `prisma/schema/public/collection-means.prisma`, migration `20261112150100_…`                                     |
| Le moyen figé sur la facture (BG-16) : `58` virement, `59` prélèvement + RUM, **`48` carte** (déjà là pour la facture carte acquittée, lot E5a, `BankCardMeans`)                                             | `invoicing/invoice/domain/entities/invoice.types.ts`                                                                                    |
| Le moyen qu'une période fige : `invoicePaymentMeansOf` (virement → 58, sinon mandat → 59, sinon `null`)                                                                                                      | `accounting/domain/services/monthly-invoicing.ts`                                                                                       |
| Le règlement d'une facture par virement, rangé par `invoicing` (`InvoiceSettlements.recordTransfer`, table `invoice_transfer_settlement`)                                                                    | `invoicing/channels/requests/invoice-settlements.ts`                                                                                    |
| La déclaration manuelle payée / impayée                                                                                                                                                                      | `DeclareInvoicePaymentCommand`, table `invoice_payment_declaration`                                                                     |
| Les liens : `PayLinks.open` dans la transaction de l'appelant, sans réseau ; `LinkableSubject.quote` **chiffre à l'ouverture de la page** ; `SubjectSettlement.onPaid` dans la transaction de `card-payment` | `payment/channels/requests/pay-links.ts`, `payment/channels/subjects/`                                                                  |
| Deux sujets liables : `free_charge` (commerce) et `payment_test` (payment)                                                                                                                                   | `lafoliecoffee/payments/application/free-charge/`, `appBootstrap/wiring/payment/card-payment-feed.module.ts`, `pay-link-feed.module.ts` |
| L'e-mail de la facture a une ligne « moyen de paiement » et une référence de virement                                                                                                                        | `mail/templates/invoice-issued-mail.ts`                                                                                                 |

**Le piège** que la feuille de route nomme : `invoiceCollectionMeansOf`
(`accounting/infrastructure/invoice-collection-means.ts`) lit **tout ce qui
n'est pas 58** comme `sepa_debit`. Une facture 48 à payer serait donc prise
pour un prélèvement « sans mandat » par le lot et par le suivi des clôtures.
Le domaine raisonne de même : `judgeMandate`, `effectiveMandateOf`
(`collection-verdict.ts`), `meansOfGroup`, `closure-balance.ts`,
`counted-payers.ts`, `collection-assembly.ts`, `manual-invoice-terms.ts`
testent `=== "bank_transfer"` et rangent le reste au prélèvement.

## 3. I0 — « pas virement » ne veut plus dire « prélèvement »

Aucun changement de comportement : on rend le troisième cas **exprimable**
avant qu'il existe.

1. `InvoiceCollectionMeans` (le moyen relu sur une facture) gagne `"card"` :
   `invoiceCollectionMeansOf` rend `card` pour le code 48, `sepa_debit` pour
   59 **et pour `null`** (comme aujourd'hui), `bank_transfer` pour 58. Une
   forme illisible reste « prélèvement » (règle actuelle, inchangée).
2. Chaque lecteur de ce moyen passe d'un `if` binaire à un `switch` exhaustif
   (`never` au défaut) : le compilateur refusera un quatrième moyen oublié.
   Pour `card` : **ni prélevé, ni « sans mandat »**, et rien n'est écrit sur
   lui dans le lot — le même traitement que `bank_transfer` dans
   `collection-verdict.ts` (`kind: "bank_transfer"` devient
   `kind: "not_debited"` avec le moyen en champ, ou un `kind: "card"` à part —
   au choix du bâtisseur, tant que le `switch` est exhaustif).
3. Les factures carte **acquittées** (E5a) ont déjà le code 48 : elles se
   lisent désormais `card` au lieu de `sepa_debit`. Elles ne sont pas des bons
   au compte et n'entrent pas dans un lot : **à vérifier par un test** qui
   sème une facture E5a et un lot, avant et après — c'est le seul endroit où
   I0 pourrait changer une réponse servie.

Tests : unitaires sur `invoiceCollectionMeansOf` (48, 58, 59, `null`,
illisible) ; la spec du lot existante reste verte sans modification.

## 4. I1 — `invoicing` sait qu'une facture se paie par carte

> ✅ Bâti le 2026-12-18 — selon le § 9 là où il l'emporte ; le § 4.4 dit ce
> que le bâti a tranché.

### 4.1 Le moyen

`BankCardMeans` existe. Ce qui change : une facture **48 à reste dû
positif** devient légale. Aujourd'hui 48 ne vient qu'avec le « déjà payé »
(BT-113) de E5a. L'invariant d'émission devient :

- 48 **avec** déjà-payé = total → facture acquittée (E5a, inchangé) ;
- 48 **sans** déjà-payé → facture à payer par carte : elle porte une
  **échéance** (comme toute facture à payer, `invoice-invariants.ts`) ;
- 48 avec un déjà-payé **partiel** → refusé (aucun appelant ne le produit).

Factur-X : `SpecifiedTradeSettlementPaymentMeans/TypeCode = 48`, **sans**
BG-18 (le numéro masqué n'est pas connu à l'émission — même règle que E5a,
« une valeur devinée serait pire qu'une absence »), BT-115 = reste dû.
Le PDF dit « Règlement : carte bancaire, par le lien reçu par e-mail ou depuis
votre espace client ». **Le lien n'est pas imprimé** : il est révocable,
alors qu'un PDF ne se réémet pas.

### 4.2 Le sujet `invoice`

`invoicing` possède la facture : c'est lui qui implémente le sujet
(`invoicing → payment : port uniquement`, ouvert par la matrice).

- `InvoiceLinkableSubject.quote` : le **reste dû au moment de l'ouverture de
  la page** = TTC + arrondi − avoirs émis − règlement déjà rangé. `settled`
  s'il vaut 0, `cancelled` si la facture est entièrement créditée. Le montant
  n'est donc jamais figé sur le lien : un avoir partiel posé après l'envoi
  est pris en compte.
- `InvoiceSubjectSettlement.onPaid` : prend le verrou de la facture, range le
  règlement dans une table **neuve** `invoice_card_settlement`
  (`invoice_id` PK, `card_payment_id` opaque et unique, `amount_cents`,
  `refunded_cents`, `settled_at`), `already_applied` si la ligne est celle
  du même paiement. Il ne refuse jamais (§ 9.1 B3) : le montant réellement
  encaissé est rangé, un écart avec le reste dû sonne. Puis publie
  `invoice.settled_by_card` dans la boîte d'envoi.
- `onRefundOutcome` : un remboursement d'une facture se fait **par avoir**,
  pas depuis le lien. Le sujet enregistre l'issue et sonne la cloche ; il ne
  défait pas le règlement (décidé par Hugo le 2026-12-18, § 8).
- `describe` : « Facture F-… — <payeur> », lien vers la fiche de la facture.
- Compte encaisseur : `lfc-stripe` (`CardAccountDefaults`).

La table suit la figure de `invoice_transfer_settlement` : une facture, un
règlement ; aucune clé vers `payment`.

### 4.3 Les lectures

« Réglée ? » répond aussi pour la carte : la lecture existante qui sert
« réglée par virement » (`invoice-transfer-settlements.ts`) a sa sœur
`invoice-card-settlements.ts`, une capacité par port (ISP), pas un fourre-tout.

Tests : unitaires du domaine (invariant 48, quote), application (onPaid :
appliqué, déjà appliqué, trop-perçu, en partie), e2e `invoice-card-settlement.e2e-spec.ts`
(un lien payé règle la facture, un second webhook ne règle pas deux fois, un
avoir total rend la page indisponible).

### 4.4 Ce que le bâti a tranché (2026-12-18)

| Pièce                        | Où, et ce qui a été choisi                                                                                                                                                                                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L'invariant                  | `invoice-prepayment.ts` : le déjà payé ne vient qu'avec 48 ; `assertCardToPayDue` exige l'échéance d'une 48 sans déjà payé, à l'émission (avec ou sans bon) et à la relecture ; `isCardToPay` est publiée par `invoicing/channels/body/`                                                                                            |
| En base                      | `20261226130000_le_reglement_carte_de_la_facture` (vérification, `CHECK invoice_card_to_pay_has_due_on` posé `NOT VALID`, table, déclencheur `invoice_card_settlement_guard` : seul `refunded_cents` change, rien ne s'efface) ; `20261226130010_…` valide le CHECK dans un dossier à part ; retour arrière dans `prisma/rollback/` |
| La pièce                     | le XML était déjà juste (48 sans BG-18, BT-115 = TTC) ; le PDF ajoute au bloc « Règlement » la phrase `CARD_LINK_TEXT`, sans lien imprimé                                                                                                                                                                                           |
| Le sujet                     | `invoicing/invoice/application/card-link/` : `InvoiceLinkableSubject`, `InvoiceSubjectSettlement`, la cloche (`invoice.card_overpaid`, `invoice.card_underpaid`, `invoice.card_refund`) ; type de sujet `INVOICE_PAYMENT_SUBJECT` (`invoice`, la valeur du virement reçu)                                                           |
| Un second paiement           | une facture déjà réglée par un autre paiement : rien n'est écrit (une facture, un règlement), la cloche le dit trop-perçu en entier, `applied`                                                                                                                                                                                      |
| Un lien vers une autre pièce | `quote` lève `InvoiceNotPayableByCardError` (409) pour un avoir ou une facture d'un autre moyen                                                                                                                                                                                                                                     |
| Le verrou de l'avoir         | `StandaloneCreditNoteIssuer` prend le `FOR UPDATE` de la facture avant toute lecture et avant le compteur. `InvoiceIssuer.credit` ne le prend pas : il refuse une facture non acquittée (`credit_not_prepaid`) avant toute écriture, et une facture à payer par carte ne l'est jamais                                               |
| Le récap                     | `InvoiceRecapUnpaidReason` gagne `card_unpaid` (contrat étendu, le front le dit « Impayée ») ; le dernier geste du staff reste prioritaire                                                                                                                                                                                          |
| La clôture                   | une facture `card` réglée par son lien se range `settled`, sinon `to_check` (compté au manque)                                                                                                                                                                                                                                      |
| Le remboursement             | `card-refunds` est générique : tout sujet rangé dans `SubjectSettlements` est remboursable, `invoice` compris. Aucune route staff ne rembourse encore en partie un paiement nommé d'un sujet `invoice`                                                                                                                              |

## 5. I2 — le payeur choisit la carte par lien

### 5.1 La valeur

`CollectionMeans` gagne `"card_link"`. Migration **additive** : le `CHECK`
de `payer_collection_means` est remplacé par
`CHECK ("means" IN ('sepa_debit', 'bank_transfer', 'card_link'))` (élargir,
jamais resserrer ; rollback : resserrer, refusé tant qu'une ligne
`card_link` existe — dit dans le fichier de rollback).
Libellé : « carte bancaire, par lien ».

Les gardes de `collection-means-payer.ts` restent : un client public (Chorus)
ne passe pas en `card_link` (il paie par mandat administratif) — décidé par Hugo le 2026-12-18.

### 5.2 L'émission

- `meansOfGroup` / `invoicePaymentMeansOf` : `card_link` → `{ code: "48" }`,
  sans mandat ni déjà-payé.
- Dans **la même transaction** que l'émission de la facture de période
  (`monthly-invoice-issuance.ts`) : `PayLinks.open({ type: "invoice", id })`
  avec l'auteur `SYSTEM_PAY_LINK_AUTHOR`. Aucun réseau (garanti par le port).
- Une facture émise à la main (`manual-invoice-terms.ts`) pour un payeur en
  `card_link` suit la même règle.

### 5.3 L'e-mail et l'espace client

- `InvoiceIssuedMailData` gagne `payByCardUrl: string | null` ; la ligne
  « moyen » dit « Carte bancaire » et un bouton « Payer la facture » mène au
  lien. Copie revue dans le manifeste (`pnpm tool mail-copy:digest`).
- « Mes factures » : une facture 48 non réglée montre « Payer » (l'adresse du
  lien vivant, `PayLinks.urlsOf`, une lecture pour la page).
- Le back-office : la fiche de la facture montre le lien (copier, révoquer,
  rouvrir) comme une demande libre.

### 5.4 Le suivi

- Le tableau des clôtures et le compte des impayés comptent les factures
  `card` non réglées comme les virements non reçus (même colonne « à
  encaisser », libellé du moyen).
- Pas de relance automatique dans ce lot (§ 8).

Tests : unitaires (`invoicePaymentMeansOf` pour `card_link`), application
(l'émission ouvre un lien, une seule fois), e2e
card-link-billing.e2e-spec.ts (à créer, I2) : payeur hebdomadaire en `card_link`, clôture,
facture 48, lien ouvert, paiement simulé, facture réglée, rien dans le lot de
prélèvement.

### 5.5 Ce que le bâti de l'API a tranché (2026-12-18)

| Pièce                    | Où, et ce qui a été choisi                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La valeur                | `CollectionMeans` gagne `card_link` (« carte bancaire, par lien ») ; `isSelfPaidMeans` (exhaustif) dit les moyens que rien ne prélève. Migration `20261226160000_la_carte_par_lien_du_payeur` (CHECK élargi) ; son retour arrière, dans `prisma/rollback/`, refuse tant qu'un payeur a la carte pour dernier moyen et resserre `NOT VALID`                                                                                                                                                                              |
| L'ordre sur la fiche     | `ensureMeansAllowedFor` refuse `card_link` hors du compte (`CardLinkWithoutAccountTermsError`, « Accordez d'abord le paiement au compte ») et à un organisme public (`PublicPayerCardLinkRefusedError`). « Au compte » = un crédit accordé (`granted_terms` non vide), lu sur `PayerStanding.onAccount`. La lecture de la fiche sert `onAccount` et `allowedMeans` (même règle, `allowedMeansFor`)                                                                                                                      |
| Le mode de facturation   | vérifié : son réglage ne demande PAS que le payeur soit au compte (`applyPayerModeGesture`) ; rien n'y est changé                                                                                                                                                                                                                                                                                                                                                                                                       |
| L'émission               | `card_link` → `{ code: "48" }`, sans mandat (verdict `card`, `effectiveMandateOf` nul) ; échéance du virement. Un payeur sans mandat passé depuis à la carte suit la règle du virement (`meansOfGroup`). `InvoicePayLinkOpener` ouvre le lien dans la transaction de la facture de période et de la facture libre « au compte » (`ManualInvoiceTerms` : virement ou carte)                                                                                                                                              |
| La page publique         | `POST /pay-links/view` sert `overdue` (échéance passée, jour de Paris, horloge du serveur) ; le lien n'expire pas                                                                                                                                                                                                                                                                                                                                                                                                       |
| « Mes factures »         | statuts `card_expected` / `card_overdue` (comptés au dû), `settled` au jour du règlement ; `payByCardUrl` tant qu'elle n'est pas réglée (`InvoiceCardLinks` : registre des règlements + `PayLinks.urlsOf`, deux lectures par page)                                                                                                                                                                                                                                                                                      |
| La fiche de la facture   | `GET admin/accounting/invoices/:id/card-link` (adresse, jour du règlement, trop-perçu), `POST …/revoke`, `POST …/reopen` (au nom du staff ; refusé si réglée), `POST …/refund-overpayment` (droit `b2b_accounting:write`)                                                                                                                                                                                                                                                                                               |
| Le trop-perçu (B3)       | `invoicing` publie `InvoiceCardRetentions` (ce que la facture garde de son paiement) ; le geste rend `remainderOf(paiement) − gardé` par `CardRefunds.requestAmount` (nature `adjustment`, raison `invoice_overpayment`), une fois par intention                                                                                                                                                                                                                                                                        |
| Écart — le suivi (§ 5.4) | non bâti : la clôture range toujours une facture carte non réglée en `to_check` (choix d'I1, § 4.4), pas dans une case « à encaisser » ; la liste « à rapprocher » des virements (V8) ne la prend pas. Les deux demandent un choix (voir § 8)                                                                                                                                                                                                                                                                           |
| Reste                    | l'e-mail (§ 5.3) bâti le 2026-12-18 (`9298f0598e`) : bouton « Payer la facture » vers le lien vivant, ligne « Règlement » par carte, retour à « Mes factures » sans lien vivant ; fronts bâtis le 2026-12-18 (fiche du payeur guidée, « Mes factures », fiche facture, page `/payer`). Le contrat `invoice-card-link.ts` est à déplacer vers les contrats back-office (`contracts-audiences`) dès que leur index est libre ; une facture réglée par son lien dit « — » comme moyen dans le dialogue de « Mes factures » |

## 6. Ce qui ne change pas

- Le prélèvement et le virement : aucun comportement modifié (I0 est prouvé
  sans spec existante modifiée).
- Le plan « facture carte regroupée » (`plan-facture-carte-regroupee.md`,
  en cours dans une autre session) : il concerne le client **qui paie chaque
  commande** par carte ; ici le client est **au compte** et paie la période.
  Les deux partagent le code 48 et rien d'autre ; I0 doit être bâti **après**
  que ce chantier est commité, pour ne pas toucher les mêmes fichiers
  (`card-invoicing.ts`, `invoice-invariants.ts`).
- Le circuit qui impose la carte à un groupe (la régie publique,
  `plan-clients-publics-chorus.md`) : hors de ce plan ; I2 ne pose que le
  défaut du payeur, et le moyen reste porté par la facture (décision du
  2026-11-23), donc le circuit s'ajoutera sans défaire.

## 7. Ordre et découpage

| Lot | Contenu                                                          | Migration                  |
| --- | ---------------------------------------------------------------- | -------------------------- |
| I0  | `card` exprimable, `switch` exhaustifs                           | aucune                     |
| I1  | invariant 48 à payer, sujet `invoice`, `invoice_card_settlement` | une table neuve (additive) |
| I2  | `card_link` sur la fiche, émission, e-mail, espace client, suivi | `CHECK` élargi (additive)  |

Chaque lot est déployable seul : I1 sans I2 n'émet aucune facture 48 à payer.

## 8. Questions tranchées et ouvertes

| Question                                              | Décision                                                                                                                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Un client public peut-il choisir la carte par lien ?  | **non** (Chorus) — décidé par Hugo le 2026-12-18 ✅ bâti                                                                                                                  |
| Échéance d'une facture à payer par carte              | la même que le virement du payeur ✅ bâti                                                                                                                                 |
| Relance d'une facture par lien non payée à l'échéance | **plus tard** ; la cloche des impayés suffit — décidé par Hugo le 2026-12-18                                                                                              |
| Remboursement d'un paiement de facture                | par avoir seulement ; le lien n'est pas défait                                                                                                                            |
| Code 48 sans avis du cabinet                          | décidé par Hugo le 2026-12-18 ; constante unique, changeable avant la mise en production                                                                                  |
| Durée de validité du lien d'une facture               | **jusqu'au règlement** : il meurt réglée ou créditée en totalité, jamais à l'échéance ; la page dit l'échéance puis « en retard » — décidé par Hugo le 2026-12-18 ✅ bâti |
| Ordre des réglages sur la fiche                       | l'écran guide : la carte par lien ne se choisit qu'au compte accordé ; un choix trop tôt est refusé avec le geste à faire d'abord — décidé par Hugo le 2026-12-18 ✅ bâti |
| Geste de sortie d'un trop-perçu (B3)                  | aucune route staff ne rembourse partiellement un paiement nommé (vérifié le 2026-12-18) : I2 ajoute « Rembourser le trop-perçu » sur la facture ✅ bâti                   |

## 9. Contradiction — `vitruve`, 2026-12-18 : quatre BLOQUANTS, sept SÉRIEUX

🔴 **Cette révision l'emporte sur les §§ 3 à 7 là où ils divergent.**

### 9.1 Les bloquants, corrigés

**B1 — trois lecteurs du 48 manquaient à I0.** Pour eux, 48 veut dire « déjà
payée » : `invoicing/invoice/domain/services/invoice-request-refusals.ts`
(`settlementKindOf` → `"card"`, et le filet du payeur public qui ne vise que
`"other"`), et `accounting/application/invoice-recap-support.ts` (48 →
`acquitted`). I0 les ajoute : la distinction se fait sur le **déjà-payé**
(BT-113), pas sur le code. 48 + déjà-payé = acquittée ; 48 sans = à payer.
Une facture 48 à payer d'un payeur public est **refusée** par le filet tant
— décidé par Hugo le 2026-12-18 (§ 8).

**B2 — l'invariant vit dans `invoice-prepayment.ts`**, fichier du chantier
« facture carte regroupée », pas encore commité. Aujourd'hui
`(code 48) ⇔ (déjà-payé présent)`, relu aussi au chargement. I1 le remplace
par : 48 **avec** déjà-payé = acquittée (inchangé) ; 48 **sans** déjà-payé =
à payer, échéance obligatoire. Les lignes déjà en base ont toutes un
déjà-payé : elles se rechargent comme avant. **I1 ne démarre qu'une fois ce
chantier commité et en production.**

**B3 — un paiement n'est jamais refusé par le sujet.** Même choix que
`free_charge` : `onPaid` rend toujours `applied` (ou `already_applied`),
range le montant **réellement encaissé**, et la facture est réglée si ce
montant couvre le reste dû. Si un avoir posé entre l'ouverture de la page et
le webhook a fait baisser le reste dû, l'écart est un **trop-perçu** : une
cloche le nomme (facture, montant). Le geste de sortie est le remboursement
partiel du paiement carte par l'équipe (`payment/channels/requests/card-refunds.ts`,
à vérifier au bâti qu'il accepte un sujet `invoice`). Moins que le reste dû
(impossible avec un chiffrage à l'ouverture, mais tenu) : réglée en partie,
cloche, la facture reste à payer.

**B4 — les dix membres de `SubjectSettlement`** :

| Membre            | Pour `invoice`                                                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `subjectType`     | `"invoice"`                                                                                                                                  |
| `lockSubject`     | `SELECT … FOR UPDATE` sur la ligne `invoice` ; l'émission d'un avoir prend **le même** verrou en premier (à vérifier, sinon l'ajouter en I1) |
| `onPaid`          | B3                                                                                                                                           |
| `onPaymentFailed` | rien d'écrit ; la facture reste à payer, la page reste ouverte                                                                               |
| `onRefundOutcome` | inscrit l'issue sur `invoice_card_settlement` (`refunded_cents`), sonne ; ne rend pas la facture impayée                                     |
| `isCancelled`     | vrai si et seulement si le reste dû est 0 par avoirs (créditée en totalité)                                                                  |
| `describe`        | « Facture F-… — payeur », lien vers la fiche ; métadonnées `invoice_number`, `app`                                                           |
| `claim`           | `null` (pas de référence d'avant le bloc), comme `free-charge-settlement.ts`                                                                 |
| `referencesSince` | `[]`, même raison                                                                                                                            |
| `quote` (liable)  | reste dû à l'ouverture ; `settled` à 0 par règlement, `cancelled` à 0 par avoirs                                                             |

### 9.2 Les sérieux, corrigés

- **S5 — contrats.** Ordre « étendre, basculer » : un premier déploiement
  ajoute `card` / `card_link` aux contrats (`packages/contracts/backoffice` :
  `closure-invoices-table`, `monthly-invoices`, faits `journal-facts/accounting` ;
  `packages/contracts/shared/src/payer-collection-means.ts`) et rend les
  fronts tolérants ; le back n'émet ces valeurs qu'au déploiement suivant. I0
  ne fait sortir `card` d'aucune vue tant que les contrats ne l'ont pas
  (relire au bâti si une facture E5a atteint ces vues).
- **S6 — fronts**, au périmètre d'I0 (tolérance) puis d'I2 (choix) :
  back-office `collection-means-choice.ts`, `paiement-section.ts`,
  `pointage-wording.ts`, `blocages-prelevement-page.ts` ; boutique
  `compte-page.ts` (son `!== 'bank_transfer'` demanderait un mandat à un
  payeur `card_link`). `switch` exhaustifs là aussi.
- **S7 — le récap.** Une facture 48 **à payer** est **impayée tant que
  `invoice_card_settlement` ne la règle pas**, à l'inverse du virement tenu
  pour reçu. La lecture `invoice-card-settlements.ts` (I1) le dit ;
  `invoice-recap-support.ts` et la clôture la lisent.
- **S8 — le verdict du lot** : décidé, un `kind: "card"` **à part** ; la
  forme `bank_transfer` servie aujourd'hui ne bouge pas. `InvoiceCollectionMeans`
  a donc quatre valeurs : `sepa_debit`, `bank_transfer`, `card`, `nothing_due`.
- **S9 — en base** : I1 ajoute un `CHECK` (additif) : code 48 sans déjà-payé
  ⇒ échéance non nulle. La migration vérifie d'abord qu'aucune ligne ne le
  viole (toutes les 48 actuelles ont un déjà-payé).
- **S10 — qui ouvre le lien** : `lafoliecoffee`, dans la transaction
  d'émission (`monthly-invoice-issuance.ts`, et la facture manuelle), par
  `PayLinks.open` — idempotent par construction (« s'il en a déjà un vivant,
  rend celui-là »). Une clôture rejouée ne réémet pas la facture (garde
  `alreadyInvoiced`), donc n'ouvre pas de second lien.
- **S11 — retour arrière** : dès qu'une ligne `card_link` existe, le rollback
  du `CHECK` échoue, et la table est append-only. Le geste : inscrire pour
  chaque payeur concerné une ligne `bank_transfer` datée (le moyen courant
  redevient le virement), **puis** resserrer — et seulement si aucune facture
  48 à payer n'est ouverte. Écrit dans le fichier de rollback.

### 9.3 Les mineurs

- « 48 déjà-payé partiel → refusé » est retiré : `invoice.ts` le traite déjà
  (se déclare comme les autres) ; I1 n'y touche pas.
- `invoice_card_settlement` porte `card_payment_id` ; pas de `provider_ref`,
  dit pour `claim`/`referencesSince` (§ 9.1).
- § 6 corrigé : les deux chantiers partagent aussi `assertPrepayment` et
  `isAcquitted`.
- Le fait `invoice.settled_by_card` est émis par `invoicing` dans la
  transaction de `onPaid` ; l'avis à la comptabilité reste celui de
  `payment` (P1b), inchangé. Aucun abonné neuf dans ce plan.

### 9.4 Non vérifié par `vitruve`, à ouvrir au bâti

Le SQL brut hors `accounting` (`ops`, analytics) ; le chiffrage de
l'intention face à `quote` dans `PayLinks` ; le gabarit d'e-mail et son
manifeste ; les gardes Chorus de `collection-means-payer.ts`.
