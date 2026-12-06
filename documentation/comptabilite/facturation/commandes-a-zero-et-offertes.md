# Les commandes à zéro, les offertes et les internes

> 🟨 **Bâti le 2026-12-05/06, non déployé.** Ce document décrit le code de
> `dev`. Les deux contrats servis étendus (`MyInvoiceSettlementStatus`,
> `OrderCollectionStateView`) partent avant l'API qui les sert.

Décisions de Hugo :

- le 2026-11-30 : une commande au compte **à total nul** (remise, bon de
  fidélité) reste une vraie vente, facturée et pointée ; une commande
  **offerte** n'est pas facturée, mais son contenu se corrige ; une commande
  **interne** (nos restaurants) se corrige ;
- le 2026-12-05 : une facture à total nul **s'émet** dès qu'elle porte des
  commandes, et elle est **« rien à payer »** (ni échéance ni moyen) ; l'avoir
  à zéro est permis contre elle ; une commande à zéro par un bon de fidélité
  ne se corrige pas pour l'instant ; les internes **se pointent**, par un
  geste à part ; l'offerte s'affiche au pointage, sous son client ; une
  facture à zéro d'un acheteur public se dépose sur Chorus comme les autres,
  en attendant la réponse du cabinet.

# Partie 1 — En simple

Les rattrapages et la facture connaissent maintenant quatre sortes de
commandes, pas une seule.

| Commande                   | Facture du mois                | Pointage                              | Corriger le contenu (livré, complément, remplacement) |
| -------------------------- | ------------------------------ | ------------------------------------- | ----------------------------------------------------- |
| au compte, montant positif | oui                            | oui                                   | oui                                                   |
| au compte, **à zéro**      | oui, facture « rien à payer »  | oui                                   | oui (sauf par bon de fidélité)                        |
| **offerte**                | non                            | affichée sous son client, pas pointée | oui, sans argent                                      |
| **interne** (restaurant)   | non (son récapitulatif des BL) | oui, onglet « Restaurants », par mois | oui, sans argent ; le récapitulatif se réémet         |
| payée par carte, caisse    | non                            | non                                   | non                                                   |

```mermaid
flowchart LR
  Z["Au compte à zéro"] --> F["Facture du mois<br/>total 0, rien à payer"]
  Z --> P["Pointage par clôture"]
  F --> B["Bon à l'état<br/>rien à régler, jamais prélevé"]
  O["Offerte"] --> PO["Affichée au pointage<br/>sous son client"]
  O --> C["Corriger le contenu<br/>sans argent"]
  I["Interne"] --> PR["Onglet Restaurants<br/>pointée par mois"]
  I --> C
```

Trois idées tiennent l'ensemble :

- **une vente à zéro est une vente** : elle prend un numéro de facture, mais
  rien n'est à prélever ni à relancer ;
- **« sans argent » est un régime, pas un montant** : une offerte ou une
  interne corrigée garde un total nul, et ce que valait ce qui est parti
  devient sa valeur offerte ;
- **ce qui ne se facture pas reste hors de l'assiette** : l'offerte et
  l'interne ont leurs propres lectures, que la facture, le lot de prélèvement
  et les clôtures ne lisent jamais.

# Partie 2 — Technique

## 1. La facture « rien à payer »

- **Colonne** `invoice.nothing_due` (booléen, défaut `false`, migration
  `20261205140000_la_facture_rien_a_payer`), tenue par le CHECK
  `invoice_nothing_due_shape` : total nul, sans échéance ni moyen, facture
  (380). Pas une forme du JSON `payment_means` : `invoiceCollectionMeansOf`
  (`accounting/infrastructure/invoice-collection-means.ts`) lirait un moyen
  absent comme du prélèvement.
- **L'agrégat** : `Invoice.issue` (`invoicing/invoice/domain/entities/invoice.ts`)
  accepte `nothingDue` si et seulement si le TTC est nul, refuse alors
  échéance et moyen, et refuse une facture 380 à TTC nul sans `nothingDue`.
  `settlementKindOf` rend `nothing_due`, ce qui laisse passer le filet « payeur
  public au prélèvement ».
- **L'émission** : `monthly-invoice-issuance.ts` pose `nothingDue` au lieu du
  mandat ou du virement quand le total du payeur est nul ; la demande traverse
  `invoicing/channels/requests/`. `lafoliecoffee` ne lit jamais
  `public.invoice` en Prisma : il relit le drapeau par les lectures du canal.
- **« Pas d'échéance » ne veut plus dire « avoir »** : l'avis
  (`invoice-notice-wording.ts`), les mentions Factur-X (`facturx-mentions.ts`),
  le PDF (`invoice-pdf-summary.ts`, « rien à régler ») lisent le type ou le
  drapeau. Le Factur-X n'écrit ni moyen, ni IBAN, ni RUM, ni échéance ; il
  passe le Schematron EN 16931, le XSD et le Schematron Factur-X du dépôt.
- **L'état d'encaissement** : `nothing_due` (« rien à régler ») dans
  `accounting/domain/services/invoice-settlement.ts`, distinct de `settled`
  (« soldé » veut dire `billable_total_cents` posé). Il sort des impayés au
  virement et des relances ; le contrat `MyInvoiceSettlementStatus`
  (`packages/contracts/shop/src/my-issued-invoices.ts`) le porte, et le montant dû
  du registre ne le compte pas.
- **L'avoir à zéro** : `assertWithinCorrected` (`invoice-invariants.ts`) le
  permet contre une facture `nothing_due`, et seulement elle. La facture à
  zéro consomme un numéro, l'avoir un second (accepté par Hugo le
  2026-12-05).
- **Chorus** : aucun filtre ; la facture à zéro d'un acheteur public se
  dépose comme les autres.

## 2. Le régime « au compte à zéro »

Le régime **se fige à la passation**, il ne se déduit plus du total :
`Order.deferPayment()` passe toute commande à zéro en `not_required`, ce qui
effacerait le choix de la carte et laisserait une révision monter une
commande de 0 à 30 € vers un prélèvement que personne n'a accepté.

- **Colonne** `orders.intended_settlement` (énumération `IntendedSettlement` :
  `account` | `card`), nullable, figée par le déclencheur
  `orders_intended_settlement_frozen` (migration
  `20261205150000_le_reglement_voulu`). Value object :
  `orders/domain/value-objects/intended-settlement.ts`.
- **Deux chemins la posent** : `requiresCardFor` à la passation de la
  boutique, et le choix de l'équipe dans
  `orders/application/services/staff-order-placement.ts` (`account` →
  `account`, `link` → `card`, offerte → rien). Le complément d'un bon au
  compte naît `account`. Le particulier et l'offerte restent `NULL`.
- **Le régime** (`orders/domain/services/settlement-regime.ts`) :
  `not_required`, total nul et `intended_settlement = 'account'` → `account` ;
  sinon `free`. Pas de rétroactivité : une commande d'avant la colonne
  (`NULL`) reste `free`.
- **Le critère de facturation** : `accountOrderWhere()`
  (`accounting/infrastructure/billable-order-criterion.ts`) n'exige plus
  `totalCents > 0` ; il écarte explicitement les offertes et internes
  (`offerNature: null`) et le comptoir, et admet un total nul voulu au
  compte. Sa disjonction est sous `AND`, pour qu'un appelant qui étale le
  critère à côté de son propre `OR`
  (`prisma-payer-uninvoiced-orders.reader.ts`) ne l'écrase pas.
- **Le bon de fidélité** : `termsRefusalOf` refuse toujours la correction
  d'un bon qui en porte un (motif `voucher`). Il se facture et se pointe.

## 3. L'état `nothing_due` des bons

Un bon à zéro a une **ligne `order_collection` à l'état `nothing_due`**,
`amount_cents = 0`, et non une absence de ligne : chaque lecteur interprétait
l'absence à sa façon (« à prélever », facture mixte sortie du lot).

- **Migrations** : `20261205150100_l_encaissement_rien_a_regler` (la valeur
  d'enum seule — Postgres refuse de l'employer dans la transaction qui
  l'ajoute), puis `20261205150200_le_montant_d_un_bon_rien_a_regler` (le
  CHECK `order_collection_amount` reposé : `amount_cents > 0`, ou 0 pour
  `nothing_due`). Retours arrière dans `prisma/rollback/`.
- **Un seul critère de « zéro »** : le montant facturable,
  `billable_total_cents` une fois soldé, `total_cents` avant
  (`accounting/domain/services/billable-amount.ts`, port
  `OrderBillableAmountsReader`). Un bon positif tout retourné est un bon à
  zéro.
- **L'agrégat** (`accounting/domain/entities/order-collection.ts`) : une
  seule voie vers zéro, `OrderCollection.nothingDue()` (bon sans ligne) et
  `becomeNothingDue()` (depuis toute ligne ouverte, `due` ou `excluded`, motif
  d'exclusion remis à null). Aucune ligne supprimée. `nothing_due` est
  terminal : tout geste d'argent lève `NothingDueOrderError`
  (`domain/errors/nothing-due-errors.ts`, 409, « Cette commande n'a rien à
  régler : son montant facturable est nul. »).
- **L'écrivain** : `NothingDueRecording`, appelé par
  `OrderInvoiceRequests` (`order-invoice-requests.ts`) dans la transaction de
  l'émission, pour le mensuel et le devis de période ; la facture carte
  n'écrit rien. Il relit le facturable de chaque bon cité dans la
  transaction.
- **La révision et le solde** à zéro (`account-order-revaluing.ts`,
  `account-order-settling.ts`) appellent `becomeNothingDue()`. Le gel
  `orders_billable_frozen` ne couvre pas un bon facturé par devis puis soldé
  une première fois au-dessus de zéro : l'agrégat le refuse, et
  `OrderBillingCloser` journalise « Solde non posé ».
- **Le lot** : `CollectableInvoice.collectableOrderIds`
  (`prisma-collection-candidates.reader.ts`) écarte les bons `nothing_due` ;
  une facture mixte (50 € + 0 €) part au lot pour 50 €.
- **Les virements** : l'imputation (`record-bank-transfer.handler.ts`)
  saute le bon `nothing_due` ; les traces (`transfer-trace.sql.ts`), la
  cohérence (filtrée dans `prisma-bank-transfer-trace.reader.ts`) et l'outil
  `prisma-transfer-settlement-dry-run.ts` l'ignorent.
- **« Bloquée »** (`prisma-invoice-settlement-facts.reader.ts`) ne voit pas
  `nothing_due`.
- **Le relevé du cycle** (`prisma-cycle-orders.reader.ts`) lit l'état, et
  un bon à zéro pas encore facturé s'y lit `nothing_due`. Contrat
  `OrderCollectionStateView` et son libellé « Rien à régler » dans
  `packages/contracts/backoffice/src/collection-batch.ts`.
- **Après un avoir à zéro**, le bon reste `nothing_due` et lié à sa facture
  (`invoice_order_invoiced_once`) : irréversible, comme tout bon facturé puis
  annulé par avoir.

## 4. Le pointage et les clôtures

Aucun lecteur n'a changé : tous lisent le régime ou `accountOrderWhere()`,
jamais un total. « À constater », le pointage par clôture et par date, le
geste « Pointer », les deux juges du livré, l'annulation constatée, le solde
et l'émission suivent donc. Le pointage tombe à la correction d'un bon à zéro
comme d'un autre. Éprouvé par `pointage-batch.spec.ts`,
`delivered-correction-desking.spec.ts` et
`apps/lfd-api/test/account-order-at-zero-pointage.e2e-spec.ts`.

## 5. Offertes et internes corrigées, sans argent

- **Les juges** — `DeliveredCorrectionJudge`
  (`delivery-notes/application/services/delivered-correction-judge.ts`) et
  `DeliveredSupplementJudge`
  (`orders/supplement/application/services/delivered-supplement-judge.ts`) —
  admettent `offered` et `in_house`. Ce qui reste refusé porte le motif
  `regime_refused` (`delivery_notes.correction.regime_refused`,
  `orders.supplement.regime_refused`). Le remplacement passe par les deux.
- **Le bon recomposé applique l'offre**
  (`delivery-notes/domain/services/offered-departure.ts`) : la recomposition
  compte chaque article à son prix, l'offre n'y est pas rejouée. Sans cela,
  la correction ferait d'une offerte un bon à payer. TVA, parts et total
  tombent à zéro ; ce que la recomposition comptait devient la valeur offerte,
  réécrite par `OrderOfferedValueRevaluation` (écriture conditionnée
  `offer_nature IS NOT NULL`, dans l'unité de la correction).
- **Le complément offert** : `Order.offeredSupplement`
  (`orders/domain/entities/order.ts`) recopie l'offre de l'origine (nature,
  texte, choix de prévenir), ne pose aucun règlement voulu et refuse un
  complément sans valeur (`orders.supplement.offered_without_value`).
- **Aucune ligne d'argent en aval** : solde à zéro, aucune ligne
  d'encaissement, ni facture ni lot (`offered-and-in-house-corrections.e2e-spec.ts`).
- **Le récapitulatif d'une interne** se réémet par le mécanisme existant
  (`restaurants-maison.md`, § 3).

## 6. Les dialogues « sans argent »

- Les trois aperçus portent un champ facultatif `withoutMoney`
  (`DeliveredCorrectionPreviewView`, `DeliveredSupplementPreviewView`,
  `SubstitutionPreviewView`) : le régime et la valeur TTC, avant et après.
  « Avant » se lit au même calcul qu'« après » (le livré recomposé, avant
  l'offre), pas sur la valeur gardée : la comparer à une recomposition ferait
  dire à l'écart autre chose que la correction.
- `AdjustmentProposalView.withoutMoney` se lit à la liste
  (`WithoutMoneyRegimesReader`), pas figé dans la proposition. La carte, la
  confirmation de validation et « Mes propositions » disent « sans argent ».
- Front : `commandes/rattrapages/without-money-wording.ts`,
  `rattrapages/without-money-recap/`.

## 7. L'offerte au pointage, sous son client

- **Lecture à part** : `OfferedOrdersReader.handedOverBetween(du, au)`
  (`accounting/adjustments/domain/ports/offered-orders.reader.ts`), branché
  dans `PointageClosuresReading` à côté de `ClosureBoardSource`. Les offertes
  non internes, non annulées, remises, hors comptoir. Ni la facture, ni le
  lot, ni `PointOrdersHandler` ne la lisent.
- **Sa clôture est celle de son client** (`offeredOrdersAt`,
  `domain/services/offered-at-closure.ts`) : payeur facturé, clôture, jour de
  remise dans `[début, clôture[`, sans reprise des retards — une offerte remise
  dans une période déjà close ne s'ouvre plus depuis le pointage.
- **Affichée, pas pointée** : aucune ligne `order_pointage`, aucun compte
  « à pointer » ; la vue par jour garde la clôture, le calendrier ne compte
  pas ses jours. Contrat : `PointageClosureView.offered`,
  `PointageOfferedOrderView` (`packages/contracts/backoffice/src/accounting-pointage.ts`).
  Gestes : corriger le livré, complément, remplacement — pas « Constater
  l'annulation ».
- Le panneau d'un payeur (`GetPointageClosurePayerHandler`) ne la sert pas :
  aucun écran n'appelle `closurePayer` (vérifié le 2026-12-05).

## 8. Le pointage des restaurants, par mois

Un restaurant n'a pas de clôture de facturation : sa fenêtre est le **mois
civil de Paris** (`InHouseMonth`), celle du récapitulatif des BL. La
refacturation reste hors du système (`restaurants-maison.md`, § 4).

- **Stockage inchangé** : `order_pointage` ne porte que l'identifiant de la
  commande ; le dépointage et la chute après un rattrapage valent tels quels.
- **Lecture** : `InHouseOrdersReader.servedBetween(du, au)`
  (`accounting/adjustments/infrastructure/prisma-in-house-orders.reader.ts`) —
  `offer_nature = 'in_house'`, non annulées, jour de service
  (`requested_delivery_date`) dans le mois, remises ou non. Arrêts ouverts :
  `OpenStopOrdersReader.orderIdsServedBetween`.
- **Requête** `GetInHousePointageQuery(month)` et **geste**
  `PointInHouseOrdersCommand` : sous le verrou des lignes `orders`, le mois
  relu, refusé en entier si une commande n'est pas une interne de ce
  restaurant ce mois-là, n'est pas remise, est sur un arrêt ouvert ou attend
  une proposition. Écarts d'acheminement seulement (`delivery_unknown`,
  `open_stop`, `proposal_pending`).
- **Routes** : `GET /admin/accounting/adjustments/in-house` et
  `POST /admin/accounting/adjustments/in-house/:month/restaurants/:companyId/pointage`
  (`admin-in-house-pointage.controller.ts`), sous la ressource du pointage.
- **Fait** `in_house_orders.pointed` (sujet : la société du restaurant ;
  charge : le mois, les numéros, la note), au catalogue
  (`packages/contracts/backoffice/src/journal-facts/accounting.ts`), rangé sous
  « comptabilité » au fil d'activité, avec sa phrase
  (`shared/journal/phrases/pointage-phrases.ts`).
- **Écran** : onglet « Restaurants » des rattrapages
  (`rattrapages/in-house-tab/`), un restaurant par carte, « Pointer »,
  « Dépointer » et les trois gestes du livré.
- **Rien ne touche l'argent** : `in-house-orders-pointage.e2e-spec.ts`
  vérifie qu'une interne pointée ne fait naître ni facture ni ligne
  d'encaissement, et que `PointOrdersHandler` la refuse toujours.

## 9. Ce qui reste

**Décisions à prendre**

- **Annuler une facture rien à payer** : l'invariant permet l'avoir à zéro,
  mais aucun geste ne l'émet (`Invoices.credit` ne sert que le remboursement
  et refuse avant, `credit_not_prepaid`). À concevoir avec la facture libre.
- **Le fil d'activité de la valeur offerte réécrite** : aucun fait n'est
  posé à la correction (`order.offer_revalued` est clé par révision). Le
  récapitulatif de l'aperçu suffit-il, ou la fiche de la commande doit-elle
  dire « valeur offerte réécrite par la correction du … » ?
- **Deux refus d'argent sur une commande à zéro** : le remplacement « au prix
  d'origine » (`no_target`, `substitution-invoice-target.ts`) ; un complément
  sur une origine ramenée à zéro par une promotion de panier encore ouverte
  (`SupplementNothingToBillError`, lu dans le code, non éprouvé).
- **Le départ incomplet d'une offerte** : `termsRefusalOf` ne l'écarte pas,
  et la recomposition la chiffre au prix, sans offre.
- **Lever le refus du bon de fidélité** à la correction (répartir la remise
  du bon après correction) : un autre chantier.
- **Chorus** : la réponse du cabinet sur le dépôt d'une facture à zéro.

**Non fait**

- **Le récapitulatif du staff** (`accounting/application/invoice-recap-support.ts`)
  dit encore « payée » pour une facture `nothing_due` : dire « rien à régler »
  demande une valeur neuve de `InvoiceRecapSettlement`, contrat servi, donc un
  premier déploiement (contrat et écran) avant l'API.
- **Les gestes d'acheminement après coup** (`record-handover-after-the-fact`,
  `resolve-stop-after-the-fact`) admettent une interne, mais ne s'ouvrent pas
  depuis l'onglet « Restaurants » : leurs dialogues vivent dans « À
  constater » et « Arrêts ouverts ».
- **L'export comptable (VE3)** et la facture à zéro : à coordonner avec
  le chantier de l'export comptable VE3. L'export des ventes, lui, porte une vente
  à zéro à 0 €.
- **Conformité** : veraPDF et Mustang non lancés sur une facture à zéro.

**Tests manquants**

- le remplacement d'une offerte n'a pas de test d'API dédié (il passe par
  les deux juges éprouvés) ;
- le complément sur une origine ramenée à zéro par une promotion ouverte.

**À surveiller** : un facturable qui dépasserait un total commandé nul n'a
pas de chemin connu ; s'il en naissait un sur un bon `nothing_due`, l'agrégat
le refuse et le solde n'est pas posé.
