# La facture carte et les remboursements

> Doc d'état, écrite le 2026-10-09 à partir du code. Elle remplace le plan
> « La facture d'une commande payée par carte, et les remboursements »
> (supprimé ; il reste dans l'historique git, et des migration.sql le citent
> encore).

La facture, l'avoir, leur numérotation et leur rendu sont décrits dans
[`facture-emise.md`](facture-emise.md). Les choix faits en l'absence d'Hugo sont
dans [`../arbitrages-en-absence.md`](../arbitrages-en-absence.md).

## La règle

| Régime            | Facture                                         | Remboursement                     |
| ----------------- | ----------------------------------------------- | --------------------------------- |
| Pro **au compte** | facture du mois                                 | pas de carte, donc pas d'avoir    |
| Pro **par carte** | **une facture acquittée par commande, retirée** | **un avoir** du montant remboursé |
| Particulier       | sur demande, jamais seule                       | un avoir s'il a une facture       |

- **La facture suit la livraison** : elle naît quand la commande est **retirée
  ET payée**, dans n'importe quel ordre. Datée du jour de l'émission (`Clock`) ;
  le jour du retrait est la date de livraison imprimée.
- **Elle porte le livré** : après le retrait, la facture attend le **solde**
  de la commande (`billable_total_cents`, posé par `OrderBillingCloser`) et se
  remplit de ses montants facturables et des lignes des BL remis
  (`toBillableInvoiceOrder`), comme la facture du mois. TTC et acompte
  (BT-113) = le facturable, égal à l'encaissé net des ajustements.
- Une commande dont les **retours** et remboursements hors plateforme couvrent
  le facturable n'est pas facturée (`fully_refunded`). Un **ajustement** n'y
  compte pas : il rend un trop-perçu, il n'annule pas la vente.
- **Le remboursement reste un geste Stripe** : on le constate, on ne l'initie pas.
- **L'acheteur est le payeur légal** (`billedPayerOf`). Une commande sans
  `clientele` est pro si elle a une société.

## Les remboursements constatés

Table `public.order_refund` (`prisma/schema/public/order-refund.prisma`), une
ligne par remboursement Stripe, `stripe_refund_id` unique (idempotence),
énumération `OrderRefundStatus` (`pending`, `requires_action`, `succeeded`,
`failed`, `canceled`), `credit_note_id` posé une fois.

- **Webhook** : `refund.created`, `refund.updated`, `refund.failed`
  (`stripe-card-provider.ts`) ; `charge.refunded` est ignoré. Un remboursement
  sans intention ou sous un statut inconnu est ignoré. La commande se retrouve
  par son unique intention (`orders.stripe_payment_intent_id`).
- **L'agrégat** `OrderRefundLedger` (`lafoliecoffee/orders/domain/entities/`) ;
  `RecordOrderRefundHandler` charge sous verrou de la commande, applique, sauve
  et journalise dans une unité de travail.
- **Statuts** : depuis une attente, tout s'applique ; depuis `succeeded`, seul
  `failed` (la commande `refunded` redevient `paid`) ; `succeeded` → `canceled`
  est refusé ; un statut plus ancien arrivé en retard est ignoré.
- **Plafond** : Σ `succeeded` ≤ `orders.total_cents`. `paymentStatus` passe à
  `refunded` au total ; un partiel laisse `paid`. Une commande annulée encaissée
  après coup reste `failed`.
- **Refus** (devise ≠ EUR, plafond, montant changé, réussi puis annulé) : rien
  sur la commande, `order.refund_rejected` au journal et à la cloche ; le webhook
  répond 200.
- **Hors commande** (lien libre) : `RefundWithoutOrderEvent` →
  `OnRefundWithoutOrder` (`lafoliecoffee/payments`), `payment_refund.unmatched`, cloche vers
  « Liens libres ». Pas d'avoir automatique.
- **Journal** : `order.refund_recorded`, `order.fully_refunded`,
  `order.refund_rejected` — sans identifiant Stripe.
- **Lecture** : `OrderView.refunds` et `refundedCents` ; côté client,
  « Remboursée » / « Remboursée en partie (x €) », lu sur `paymentStatus` et le
  cumul. Carte « Remboursements » sur la fiche commande.
- Le webhook de production doit être abonné à ces événements : geste au
  [runbook](../../ops/runbook.md).

## La facture carte et l'avoir

```mermaid
flowchart LR
  R["order.fulfilled<br/>(retrait, durable)"] --> I["IssueCardInvoice(orderId)<br/>sous verrou de la commande"]
  P["order.paid<br/>(encaissement, durable)"] --> I
  B["« Réessayer »<br/>(b2b_accounting:write)"] --> I
  S2["order.billing_settled<br/>(solde posé ou corrigé, durable)"] -->|"carte pro seulement"| I
  I -->|"pro · payée · retirée · pas facturée"| F["380 acquittée<br/>BT-113 = TTC · code 48"]
  I -->|"refus jugé AVANT le numéro"| S["card_invoice_outcome = blocked<br/>+ journal"]
  F --> C["ReconcileRefunds"]
  X["order.refund_succeeded<br/>(durable)"] --> C
  C -->|"facture carte"| A["381 au prorata<br/>reste exact au solde"]
  C -->|"facture du mois / dépassement"| N["journal + cloche<br/>aucun avoir"]
```

- **Deux faits durables côté commandes**, écrits dans la transaction de leur
  écriture : `order.paid` (par `ConfirmOrderPaymentHandler`, au franchissement
  de `markPaid`) et `order.refund_succeeded` (par `RecordOrderRefundHandler`).
  Abonnés dans `lafoliecoffee/accounting` : `issue-card-invoice-on-fulfilled`,
  `issue-card-invoice-on-paid`, `reconcile-refunds-on-refund`. Le retrait écouté
  est `order.fulfilled` (un par commande), jamais `handover.handed_over`.
- **Le réveil au solde** : `OrderBillingCloser` publie `order.billing_settled`
  à chaque écriture du solde (`closed` à la remise ou au rapprochement,
  `corrected`), dans la transaction qui l'écrit ; clé
  `order.billing_settled:<id d'écriture>` (`IdGenerator`), unique par écriture.
  L'abonné `issue-card-invoice-on-billing-settled` lit d'abord le périmètre sur
  la ligne `orders` (`CardInvoiceScopeReader`) et écarte sans lever une
  commande au compte, publique, sans société, gratuite ou annulée ; sinon il
  rejoue `IssueCardInvoice`. Une commande retirée sans solde rend
  `awaiting_settlement` (rien n'est rangé) et repart seule au solde. À la
  remise d'une commande carte pro, `…-on-fulfilled` et `…-on-billing-settled`
  tournent tous les deux : le second trouve `already_invoiced` sous le verrou
  et ne fait que rejouer le rapprochement des remboursements.
- **Limite** : une commande remise sans jour de réception (`received_on` NULL)
  n'est jamais soldée, donc jamais facturée par carte ; l'écart est listé par le
  rapprochement des BL (zéro en production au 2026-11-13 ; toute remise pose
  `receivedOn`).
- **`IssueCardInvoice`** est sans effet si une 380 couvre déjà le bon (il
  rejoue seulement le rapprochement des remboursements). **Tout
  refus se juge avant le numéro** (`prepareCardInvoice`, brouillon construit à
  blanc) : aucun rang consommé pour rien. Refus signalés dans
  `card_invoice_outcome` : manques de l'émetteur ou de l'acheteur
  (`invoiceIssuanceBlockers`), bon non facturable, entité qui ne peut pas
  encaisser, TTC recalculé ≠ facturable. L'abonné ne boucle pas.
- **Acquittée** : moyen de paiement 48 (carte), déjà payé = TTC (BT-113,
  `paid_on`), `DuePayableAmount` = 0 ; échéance = le plus tard du jour du
  paiement et du jour d'émission (`cardInvoiceDueOn`). BT-72 (date de
  livraison) quand la pièce ne couvre qu'un bon livré. Aucune donnée de carte.
  PDF : « Facture acquittée le … par carte. Reste à payer : 0,00 € » ;
  l'e-mail dit « rien à régler ». Les mentions de pénalités restent exigées.
- **L'avoir** (`ReconcileRefunds`, `domain/services/refund-credit-note.ts`) :
  pour chaque remboursement `succeeded` sans avoir dont la commande a une facture
  carte, prorata du TTC restant par taux (plus forts restes), coupé en base et
  TVA ; le remboursement qui solde prend le **reste exact**. Une ligne
  « Remboursement » par taux, datée du jour. `order_refund.credit_note_id` est
  posé une fois (clé étrangère, unique, déclencheur
  `order_refund_credit_note_once`). Pas d'e-mail ; l'avoir est visible dans
  « Mes factures ».
- **Pas d'avoir automatique, signalé** (`order.refund_not_credited`, cloche
  « Remboursement sans avoir ») : commande sur une facture du mois, ou montant
  au-delà de ce que la facture porte encore.
- La facture du mois n'attrape jamais une commande carte (critère
  `payment_status = not_required`, éprouvé en e2e).

## La facture d'un particulier

> 🟡 L'API et l'écran sont écrits (2026-12-22), pas encore en production.

Un particulier a un reçu. S'il veut une facture, l'équipe l'établit depuis la fiche
commande, avec le nom et l'adresse qu'il donne. **Aucun chemin automatique n'en
émet** : `outsideCardInvoicing` écarte toujours une commande publique.

```mermaid
sequenceDiagram
  participant E as équipe
  participant V as vente enregistrée
  participant I as invoicing
  E->>V: Établir la facture (nom, adresse, pays)
  V->>V: verrou de la commande, refus nommés
  V->>I: juge la demande et son XML, à blanc
  V->>I: acheteur, facture, numéro
  V->>V: e-mail retenu, avoirs des remboursements déjà passés
  E->>I: télécharger, ou Envoyer
```

- **Les routes** (`b2b_accounting`), sous
  `admin/accounting/orders/:orderId/retail-invoice` : `GET` (peut-on l'établir, ce
  qu'on sait de l'acheteur, ou la facture), `POST` (l'établir), `POST …/notice`
  (« Envoyer »). Le PDF est celui de toute facture.
- **L'écran** : la ligne « Facture » de l'onglet « Documents »
  (`order-retail-invoice-card`), à la place de la carte des factures d'un pro.
  Établir ouvre un formulaire prérempli et se confirme ; « Envoyer » aussi. Sans
  vente enregistrée, le refus s'affiche sur un ton neutre.
- **Les refus** : commande de pro, vente non enregistrée, facture déjà émise,
  vente entièrement remboursée. Aucun ne laisse de numéro ni d'acheteur.
- **Les montants sont ceux de la vente**, HT et TVA par taux, jamais recalculés
  (`retail-invoice-vat.ts`). Une remise, un bon ou un port sur plusieurs taux se
  répartit au centime pour retomber sur le HT de chacun (BR-S-08). Le TTC est ce que
  le client a payé, sans arrondi (BT-114).
- **L'écart entre TVA et base × taux** est admis sous un centime et demi par bon
  remis, pour cette facture seule (`facturx-vat-gap.ts`). Un avoir ajoute un
  centime par avoir antérieur : celui qui solde prend le reste exact, et avec lui
  les arrondis des précédents. Toute autre pièce garde le demi-centime.
- **Le XML se juge avant le numéro**, facture et avoirs (`assertRetailXmlStands`).
- **L'acheteur** est un `one_off_buyer` : `person`, `ledger_choice = retail`,
  `order_id` unique vers la vente. La facture libre ne le propose pas.
- **Les avoirs suivent la vente** : `RefundReconciler` en émet un par mouvement, du
  montant exact du mouvement. Un ajustement d'avant la vente n'en a pas, puisque la
  vente est déjà baissée ; un ajustement d'après en a un, puisque la facture porte
  le montant entier. L'enregistrement d'un mouvement relance le rapprochement.
- **Un remboursement qui échoue après son avoir** sonne la cloche du paiement ;
  aucune pièce inverse n'est émise. L'export reste juste, il lit les mouvements.
- **L'e-mail est retenu** dès l'émission ; « Envoyer » n'est offert que si une
  adresse a été saisie. Un avoir n'en envoie aucun.
- **Elle n'entre jamais dans l'export** : sa vente y est
  ([`export-comptable-ve3.md`](export-comptable-ve3.md)).
- **Le client n'a pas de route** pour la lire : l'équipe la lui remet. Une société à
  qui la commande est rattachée ensuite ne la voit pas dans « Mes factures ».

## Les écrans

- Fiche commande : carte « Facture et avoirs »
  (`GET admin/accounting/orders/:orderId/invoices`, `b2b_accounting:read`).
- « Prélèvement du mois » : carte « Factures carte signalées »
  (`GET admin/accounting/card-invoices/signals`) avec « Réessayer »
  (`POST admin/accounting/card-invoices/:orderId/retry`).
- La pièce et « Mes factures » : « Acquittée par carte le … »
  (`IssuedInvoiceView.paidOn`).

## Ce qui reste ouvert

- Un remboursement réussi qui **échoue** ensuite chez Stripe garde son avoir :
  aucune pièce inverse n'est émise.
- Une commande remboursée en totalité avant retrait, dont un remboursement
  échoue ensuite, redevient facturable sans déclencheur ; « Réessayer » ne la
  reprend que si elle a été signalée.
- **Au cabinet** : la ventilation de l'avoir au prorata des taux (Stripe ne dit
  pas quel produit est rendu).
- Le remboursement d'un lien libre qui soldait une facture du mois : l'avoir
  reste un geste humain.
- Initier un remboursement depuis le back-office : autre chantier.
