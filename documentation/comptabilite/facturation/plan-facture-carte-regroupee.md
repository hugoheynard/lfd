# Plan — la facture regroupée d'un pro qui paie par carte

> **Plan bâti sur `dev` le 2026-12-18 (G1 à G5, arrondi BT-114)**, pas encore en production.
> Restent à trancher avec le cabinet : le cadre BT-23 B1 d'une facture arrondie
> (BR-FR-CO-09 refuse B2), et le compte d'écart qui solde l'arrondi au 411. Touche
> **l'argent** et ajoute une table.
>
> 🔴 **Contredit par `vitruve` le 2026-12-18 : quatre BLOQUANTS, sept
> SÉRIEUX. La révision est au § 8 et l'emporte sur les §§ 3 à 7 là où ils
> divergent.**

## 0. La demande

> « j'ai un client pro qui paye à carte chaque commande journalière, il veut
> une facture mensuelle » — puis : « je dois pouvoir paramétrer pour un client
> pas au compte le fait que la facture dépende de la périodicité hebdo, bi
> hebdo, mensuel » — Hugo, 2026-12-18.

## 1. En simple

Un pro qui paie **par carte** reçoit aujourd'hui **une facture par commande**.
On ajoute, sur sa fiche, un réglage **« Facture des paiements par carte »** :

- **À chaque commande** (le défaut, ce qui existe) ;
- **Regroupée** : une seule facture **par période de son mode de
  facturation** (chaque semaine, deux fois par mois, ou au mois), qui liste
  chaque commande livrée et dit **« déjà réglée par carte, reste à payer
  0 € »**. Rien n'est prélevé.

```mermaid
flowchart LR
  C[Commande payée par carte,<br/>retirée, soldée] --> Q{Réglage du payeur<br/>au début de la période}
  Q -- à chaque commande --> F1[Facture acquittée<br/>de la commande, tout de suite]
  Q -- regroupée --> A[Attend la clôture]
  A --> F2[À la clôture : une facture acquittée<br/>pour toutes les commandes de la période]
```

Le droit : la facture récapitulative (CGI art. 289-I-3) couvre plusieurs
livraisons au même client **dans un mois civil**, émise au plus tard à la fin
du mois. Le calendrier du payeur le tient déjà : **le 1er de chaque mois est
une clôture de tout rythme** (`isClosingDay`, `billing-cycle.ts`). Une
semaine à cheval fait donc deux factures.

## 2. Ce qui existe (ouvert le 2026-12-18)

| Quoi                              | Où                                                                                                                                                                      | Ce qu'il fait                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Verdict de la facture carte       | `accounting/domain/services/card-invoicing.ts` `cardInvoiceVerdict`                                                                                                     | `issuable` = pro, carte encaissée, retirée, soldée, argent juste ; sinon attend, bloque ou `not_card`                                        |
| Émission                          | `accounting/application/commands/issue-card-invoice.handler.ts`                                                                                                         | sous le verrou de la commande, émet par `OrderInvoiceRequests.invoice(…, "none")` (aucune ligne d'encaissement), puis `RefundReconciler`     |
| Quatre réveils                    | `application/handlers/issue-card-invoice-on-{paid,fulfilled,billing-settled,refund-settled}.handler.ts` + le bouton « Réessayer » (`admin-card-invoices.controller.ts`) | appellent `IssueCardInvoiceCommand(orderId)`                                                                                                 |
| Facture de période                | `application/commands/issue-monthly-invoices.handler.ts`                                                                                                                | par clôture du calendrier de l'entité, par payeur                                                                                            |
| Assiette de la facture de période | `infrastructure/billable-order-criterion.ts` `billableOrderWhere`                                                                                                       | **commandes au compte seulement** (`payment_status = 'not_required'`, etc.), soldées dans `[plancher, clôture[` (jour `settled_on`)          |
| Mode de facturation du payeur     | table `payer_billing_mode`, `domain/services/payer-timeline.ts`                                                                                                         | segments append-only, pris d'effet à une clôture ; immédiat tant que le payeur n'a jamais commandé (`le-mode-de-facturation-d-un-client.md`) |
| Moyen d'encaissement              | table `payer_collection_means`, `domain/services/collection-means-timeline.ts`                                                                                          | **le modèle à copier** : son propre historique, append-only, daté par les clôtures du mode, motif obligatoire, aucune ligne = défaut         |
| Avoirs des remboursements         | `application/services/refund-reconciler.ts`                                                                                                                             | avoir automatique **seulement** sur une facture carte ; sur une facture de période : signalé, pas d'avoir                                    |
| Une facture par bon               | index unique `invoice_order_invoiced_once`                                                                                                                              | une commande n'entre que dans une 380                                                                                                        |

## 3. La règle

### 3.1 Le réglage est un historique, comme le moyen d'encaissement

Nouvelle table `payer_card_invoicing` (schéma `public`, bloc `lafoliecoffee`,
contexte `accounting`), copie de forme de `payer_collection_means` :
`legal_entity_id`, `payer_company_id`, `effective_from`, `grouping`
(`per_order` | `per_period`), `reason`, `cancelled_at`, `created_*`.
Append-only (déclencheur), CHECK sur `grouping`. **Aucune ligne =
`per_order`** : aucune donnée existante ne change de sens, la migration est
purement additive.

Le réglage qui fait foi pour une commande est celui **en vigueur au début de
la période du payeur qui contient son jour de solde** (`settled_on`). Lu une
seule fois, au même endroit, par une fonction pure
`cardGroupingOf(entries, periodStart)`, sur le modèle de `collectionMeansAt`.

Pourquoi au début de la période : si on le lisait à l'instant présent, une
commande soldée le lundi et un réglage changé le mercredi pourraient se
renvoyer la balle — la facture par commande attendrait la période, la période
l'aurait écartée. Une seule date, connue d'avance, et les deux côtés la lisent.

### 3.2 Changer le réglage

Même règle que le mode de facturation (§ 2.2 de
`le-mode-de-facturation-d-un-client.md`) :

- payeur qui n'a **jamais eu de commande par carte facturable** : immédiat,
  daté de la dernière clôture passée ;
- sinon : **programmé à la prochaine clôture** du payeur, annulable avant.

Ainsi aucune période n'a deux régimes, et aucune commande ne reçoit deux
factures ou aucune.

### 3.3 Le verdict de la facture par commande

`cardInvoiceVerdict` reçoit un fait de plus, `grouping` (lu par le lecteur du
candidat, `CardInvoicingReader`, à partir du jour de solde). Nouveau verdict,
placé **après** `awaiting_settlement` (il faut le jour de solde pour le
connaître) et **avant** le contrôle d'argent :

- `grouped` — la commande sera facturée à la clôture de sa période. Le
  handler rend sans émettre et sans ranger de signal. Les quatre réveils et
  « Réessayer » tombent dessus sans changement.

Une commande retirée mais pas encore soldée reste `awaiting_settlement` : le
régime n'est connu qu'au solde.

### 3.4 La facture regroupée

À chaque clôture, l'émission de période fait, pour chaque payeur `per_period`
sur cette période, une **seconde assiette** : `cardGroupedOrderWhere(from, to)`
— commandes pro, **carte encaissée** (`paid`/`refunded`), non annulées,
soldées dans `[from, to[`, sans 380. Écrite une fois, à côté de
`billableOrderWhere`, jamais mélangée à elle : une facture ne mêle **jamais**
commandes au compte et commandes carte (l'une se prélève, l'autre est
acquittée).

Chaque commande de l'assiette passe le **même verdict d'argent** que la
facture par commande (`moneySquares`, `fully_refunded`). Une commande dont
l'argent ne tombe pas juste n'entre pas : elle reste pour la période
suivante — **sauf au 1er du mois**, où la reporter la ferait sortir du mois
civil. Elle est alors **signalée** (fiche de la procédure, journal), avec le
geste : « régler l'ajustement, puis émettre sa facture seule » (repli sur la
facture par commande, bouton existant).

La facture : type 380, moyen `BANK_CARD` (`CARD_PAYMENT_MEANS`), acquittée,
**aucune ligne d'encaissement** (`"none"`), montant payé = total (BT-113),
reste à payer 0 €. Une ligne de référence par commande (numéro, jour de
livraison, BL remis), comme la facture du mois. Échéance = jour d'émission.

Pas de prélèvement, pas de lot, pas d'avis de prélèvement : la facture
n'entre dans aucune procédure de prélèvement (le lot lit `billableOrderWhere`,
qui ne la voit pas).

### 3.5 Les remboursements

Un remboursement par carte d'une commande facturée dans une facture regroupée
appelle un **avoir sur la facture regroupée**, limité à **la part de cette
commande** dans la facture. `RefundReconciler` distingue aujourd'hui « facture
carte » et « facture de période » ; il apprend une troisième sorte, « facture
carte regroupée », et ventile l'avoir sur les lignes de la commande
remboursée, pas sur toute la facture.

Un remboursement **avant** la clôture n'appelle pas d'avoir : la commande
entre dans la facture déjà réduite (`fully_refunded` l'écarte si tout est
rendu).

### 3.6 L'écran

Fiche client › Facturation : sous le mode de facturation, « Facture des
paiements par carte : À chaque commande / Regroupée (suit le mode de
facturation) », avec la date d'effet affichée et l'annulation d'un changement
programmé. Droit : celui qui règle le mode de facturation. Le motif est
obligatoire, comme pour le moyen d'encaissement.

Le client voit ses factures regroupées dans « Mes factures », comme les autres.

### 3.7 L'automatisme

L'émission automatique de la clôture (`AutomaticMonthlyInvoicer`) émet aussi
les factures regroupées. Le compte « factures à émettre » de la procédure les
compte à part (« acquittées par carte »).

## 4. Ce qui n'est PAS fait

- Un pro **au compte** n'est pas concerné : sa facture suit déjà son mode.
- Pas de facture regroupée pour un **particulier** : il n'a jamais de facture.
- Pas de mélange compte + carte dans une même facture (§ 3.4).
- Pas de changement de la facture par commande pour les payeurs qui ne
  bougent pas : aucune ligne = comportement d'aujourd'hui.

## 5. Les lots

| Lot | Contenu                                                                                                                                                                                        | Déploiement                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| G1  | table `payer_card_invoicing` + rollback, agrégat du réglage, `cardGroupingOf`, commande « changer le réglage » (immédiat / programmé / annuler), route, journal `payer.card_invoicing_changed` | 1 — inerte : personne n'a encore de réglage |
| G2  | verdict `grouped` dans `cardInvoiceVerdict` et lecture dans `CardInvoicingReader`                                                                                                              | 1                                           |
| G3  | assiette `cardGroupedOrderWhere`, émission regroupée dans l'émission de période et l'automatisme, signal du 1er                                                                                | 1                                           |
| G4  | avoir sur facture regroupée (`RefundReconciler`)                                                                                                                                               | 1                                           |
| G5  | écran de la fiche client, « Mes factures », compte de la procédure                                                                                                                             | 1                                           |

Tout part dans le même déploiement, mais **G1 à G4 sont inertes tant
qu'aucun payeur n'est réglé** : aucune donnée existante ne change de sens.

## 6. Tests

- Domaine : `cardGroupingOf` (aucune ligne, changement programmé, annulé),
  verdict `grouped` placé après `awaiting_settlement`, règle du 1er.
- Application : changer le réglage (immédiat / programmé), émission regroupée
  (rien sans commande, refus de mélanger, report et signal au 1er).
- e2e : un payeur `per_period` hebdomadaire, trois commandes carte dans la
  semaine → zéro facture par commande, une facture à la clôture, total juste,
  0 € dû, aucun lot ; un remboursement après → avoir limité à la commande ;
  semaine à cheval sur deux mois → deux factures ; un payeur sans réglage →
  rien ne change (non-régression).

## 7. Questions pour Hugo

- **Q1** — Le réglage se pose par **entité émettrice** (comme le mode de
  facturation) : un client servi par deux sociétés a deux réglages. Proposé :
  oui, c'est la même clé que le mode.
- **Q2** — Une commande qui n'est pas réglée au 1er (ajustement en cours) :
  proposé, signalée et facturée seule une fois réglée (§ 3.4). L'alternative
  — la retenir dans la facture du mois suivant — est interdite par le mois
  civil.
- **Q3** — L'e-mail d'avis de facture : partir comme celui de la facture de
  période (interrupteur auto / manuel de la finance, défaut manuel) ?

## 8. Révision après `vitruve` (2026-12-18) — fait foi

### 8.1 Une commande en retard ne se perd jamais (BLOQUANTS 1 et 2)

Le défaut : une commande écartée de la facture regroupée (argent pas juste,
solde posé après l'émission avec un `settled_on` antidaté) restait `grouped`
pour toujours, et le bouton « Réessayer » ne pouvait plus rien.

La règle : **`grouped` ne vaut que tant que la facture regroupée de sa
période n'a pas été tentée.** Le verdict lit, en plus du réglage, l'issue de
la clôture de la période du payeur (§ 8.3) :

- pas d'issue pour cette clôture → `grouped` (elle attend sa clôture) ;
- une issue existe (émise, vide ou signalée) et la commande n'y est pas →
  **`issuable`**, et elle reçoit sa **facture seule**, comme aujourd'hui.

Une facture seule reste légale : la facture récapitulative est une
**permission**, pas une obligation. Il n'y a donc ni report d'une période à
l'autre, ni facture qui déborde du mois civil. L'assiette regroupée reste la
fenêtre de la période `[début, clôture[`, jamais un plancher. Le bouton
existant marche de nouveau. Le réveil « solde posé » d'une commande en
retard émet sa facture seule, sans geste.

Course : un réveil de commande et l'émission regroupée prennent tous deux le
**verrou de la commande** (`OrderInvoicingLock`) avant de juger. L'émission
regroupée les prend dans l'ordre des identifiants. L'index unique
`invoice_order_invoiced_once` reste le dernier filet.

### 8.2 Les remboursements (BLOQUANT 3, SÉRIEUX « avoir »)

Le § 3.5 était faux : un retour partiel remboursé avant la clôture ne réduit
pas la facture. La règle est celle de la facture par commande d'aujourd'hui.
La facture porte le facturable, puis **`RefundReconciler.reconcile(orderId)`
est appelé pour chaque commande, sous son verrou, juste après l'émission
regroupée**. Les remboursements déjà constatés deviennent alors leurs avoirs.

Le plafond **par commande** s'écrit dans `RefundReconciler`, pas dans
l'invoicing, qui ne connaît que le reste de toute la facture
(`credit_exceeds_remaining`). La part de la commande, c'est ses lignes dans
la facture moins les avoirs déjà liés à ses remboursements (`refund_credit`).
L'avoir est ventilé au prorata des seules lignes de la commande. Un
dépassement est **signalé** et ne se tronque jamais. Un test vérifie qu'un
remboursement de la commande A ne peut pas consommer la part de la
commande B.

### 8.3 Son issue à elle (BLOQUANT 4)

Nouvelle table `card_grouped_invoice_outcome`, clé `(legal_entity_id,
payer_company_id, period_closes_at)`, statut `issued` | `empty` | `blocked`,
`invoice_id`, message. Elle est **distincte** de `invoice_monthly_outcome`,
qui reste intouchée : pas de collision avec la facture au compte du même
payeur. Le relevé, le dossier de cycle, le lot et `invoicedAfter` ne la
joignent pas, et ne voient donc jamais de commande carte.

Elle donne :

- le rejeu idempotent (une issue `issued` ne se refait pas) ;
- le signal (`blocked` + journal `payer.card_grouped_invoice_blocked` +
  cloche) ;
- l'ancre du verdict du § 8.1 ;
- le libellé de période dans « Mes factures » : un lecteur de plus à côté
  de `periods.periodsOf`. C'est à faire en G5, et le test e2e de « Mes
  factures » le vérifie.

Une émission `empty` (aucune commande) s'écrit quand même. C'est ce qui
libère les commandes soldées plus tard vers leur facture seule.

### 8.4 BT-113, date et échéance (SÉRIEUX)

- Montant payé = TTC de la facture. C'est la même égalité que la facture
  par commande, puisque chaque commande n'entre qu'avec l'argent juste
  (`moneySquares`). Le CHECK `invoice_prepaid_bounds` est donc tenu.
- `paidOn` = le **dernier** jour de paiement des commandes de la facture,
  jamais après l'émission (`invoice_paid_before_issue`).
- Échéance = jour d'émission (`cardInvoiceDueOn(dernier paidOn, émission)`).
- Les dates de chaque paiement sont imprimées sur la ligne de référence de
  chaque commande.

### 8.5 Les filtres de l'émission de période (SÉRIEUX)

L'assiette carte reprend **les filtres de la facture par commande, pas ceux
de la facture au compte** : ni pointage, ni propositions en attente, ni
devis de période. La facture carte ne les lit pas aujourd'hui, et l'argent
y est déjà encaissé.

- **Restaurants maison** (`inHouse`) : exclus, comme partout.
- **Payeur public (Chorus)** : le réglage `per_period` lui est **refusé**
  (409, phrase : « Un client public reçoit ses factures par Chorus Pro, à
  chaque commande ; le regroupement n'y est pas ouvert »).

### 8.6 Le changement de réglage (SÉRIEUX)

Il se fait sous `PayerChangeLock`, le même verrou que le mode et le moyen.
« Immédiat » veut dire : **aucune commande carte de ce payeur, non annulée,
n'est encaissée sans facture 380**, lu sous ce verrou. Sinon le changement
est programmé à la prochaine clôture. Une commande dont la facture seule est
en cours d'émission a déjà la ligne `orders` verrouillée : la lecture
l'attend, puis la voit facturée.

### 8.7 Les lecteurs (SÉRIEUX)

- **Bons à constater** (`cardOrderAwaitingInvoiceWhere`) : une commande
  `grouped` qui attend sa clôture y figure sous « Facture regroupée à la
  clôture du JJ/MM ». Elle n'apparaît ni comme anomalie ni comme bon à
  constater. Le libellé se tranche en G2.
- **Export comptable (VE3)** : à ouvrir en G3. Une 380 prépayée
  multi-commandes doit produire les mêmes écritures que N factures carte. Un
  test compare les deux, ligne à ligne de TVA. Ce point n'est pas vérifié à
  ce jour.
- **Rappels d'impayés, virements** : une facture prépayée a un reste dû de
  zéro et n'y entre pas. À vérifier en G3, car ce point n'a pas été ouvert.

### 8.8 L'e-mail (Q3 tranchée)

C'est l'avis de facture, avec l'interrupteur auto / manuel de la finance,
**manuel par défaut** (règle de la finance, 2026-12-12).

### 8.9 Irréversible, donc deux déploiements

Dès la première facture regroupée émise, son format est figé dans la
numérotation légale. On procède donc ainsi :

- **Déploiement 1** : G1 à G5, réglage ouvert à l'écran, mais **aucun
  client réglé**. Vérifier en production que rien n'a bougé.
- Puis **un seul client** réglé (celui de la demande), sur une semaine.
  Relire sa première facture regroupée, son Factur-X et son export avant
  d'en régler d'autres.

### 8.10 Portes

G1 doit passer `schema-drift`, `prisma-model-ownership` (les deux tables
neuves sont écrites par `accounting` seul), et le
`lecteur-de-migrations` la relit avant `main`.

### 8.11 Question restante pour Hugo

Q1 seulement : un réglage par entité émettrice (proposé). Q2 est tombée : la
commande en retard a sa facture seule (§ 8.1). Q3 est tranchée (§ 8.8).

### 8.12 L'arrondi (décidé par Hugo le 2026-12-18)

La TVA d'une facture se calcule une fois sur le total (EN 16931), alors que
chaque commande a été payée avec sa TVA arrondie à part : les deux diffèrent
souvent d'un centime ou deux. La facture regroupée porte donc un **montant
d'arrondi** (BT-114) égal à `encaissé − TTC`, et son reste à payer est nul :
`TTC + arrondi − prépayé = 0`. L'arrondi est borné : au plus un centime par
commande et par taux de TVA. Au-delà, c'est une erreur et non un arrondi, et
la facture est signalée (§ 8.1). Seule une facture carte regroupée peut en
porter un ; toute autre facture garde un arrondi nul, et l'invoicing refuse
le contraire.
