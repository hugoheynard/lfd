# Plan — les ventes aux particuliers : reçu, facture sur demande, export comptable

> ✅ **R1 à R4 en production depuis le 2026-12-23** (validé par Hugo le 2026-12-22) :
> l'enregistrement des ventes, l'export
> ([`export-comptable-ve3.md`](export-comptable-ve3.md)), le reçu (§ 2.3) et la
> facture sur demande
> ([`facture-carte-et-remboursements.md`](facture-carte-et-remboursements.md),
> « La facture d'un particulier »). Rien ne s'enregistre avant que la date de
> départ soit choisie dans Finance › Récap des factures.
> Relu par `vitruve` le même jour, ses dix objections traitées.
> Décidé par Hugo le même jour : un **reçu** par vente et une **facture sur
> demande** seulement ; toutes les ventes dans l'export comptable sous
> `CLFCCLIENPART`.

# Partie 1 — En simple

Un particulier commande et paie en ligne comme aujourd'hui : **on ne lui demande
rien de plus**. Quand sa commande est retirée ou livrée, la vente s'enregistre
toute seule. Il a un reçu, et la vente part dans l'export comptable. S'il veut une
facture, l'équipe l'établit avec son nom et son adresse.

```mermaid
flowchart LR
  A["Commande payée<br/>par carte"] --> B["Retirée ou livrée"]
  B --> V["Vente enregistrée"]
  V --> R["Reçu"]
  V --> E["Export comptable<br/>CLFCCLIENPART"]
  V -.->|"s'il la demande"| F["Facture<br/>nom et adresse"]
```

| Commande d'un particulier                                   | Enregistrée ? | Pourquoi                                            |
| ----------------------------------------------------------- | ------------- | --------------------------------------------------- |
| payée par carte chez nous, puis retirée ou livrée           | oui           | la vente n'est dans aucun fichier                   |
| réglée sur la caisse de la boutique, ou par une application | non           | déjà encaissée ailleurs : elle compterait deux fois |
| offerte, annulée, ou remboursée en totalité                 | non           | pas de vente                                        |
| passée avant la date de départ                              | à la main     | le cabinet a pu la compter : l'équipe décide        |

Exemple, 21,00 € TTC à 5,5 % :

| Journal | Compte          | Débit | Crédit |
| ------- | --------------- | ----- | ------ |
| VE3     | `CLFCCLIENPART` | 21,00 |        |
| VE3     | `701412`        |       | 19,90  |
| VE3     | `445702`        |       | 1,10   |

La vente vaut toujours, au centime, ce que le client a payé : le HT absorbe
l'arrondi, jamais la TVA ni le client (décidé par Hugo le 2026-10-27).

**La facture n'entre jamais dans l'export** : sa vente y est déjà. C'est ce qui
empêche de compter deux fois.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-22)

- **Aucune facture** pour une commande publique : `outsideCardInvoicing`
  (`card-invoicing.ts`) l'écarte.
- **La commande d'un particulier** (`vat_method = exact_ht`) se compose en TTC et
  fige HT, TVA et TTC par taux dans `ttc_by_rate`, sur la commande et sur chaque bon
  de livraison. Le solde (`billable_*`) ne porte, par taux, que la TVA.
  `order.billing_settled` annonce le solde.
- **La confirmation de commande** (PDF et e-mail) montre déjà les lignes en TTC et
  la TVA par taux. Elle dit ce qui est commandé, pas ce qui a été livré.
- **L'acheteur particulier** existe pour la facture libre : `one_off_buyer`
  (`person`), `buyer_kind = one_off_person`.
- **L'export** ne connaît que des pièces du bloc `invoicing` ;
  `ledger_export_piece.invoice_id` empêche une pièce de partir deux fois.

### Les taux de TVA (vérifiés en production le 2026-12-22)

Le référentiel porte trois taux, aucun autre, et chacun a ses comptes. Les numéros
sont ceux du plan comptable du cabinet (photos de Hugo, même jour).

| Taux  | Ventes pros | Ventes particuliers | TVA collectée |
| ----- | ----------- | ------------------- | ------------- |
| 20 %  | `701400`    | `701410`            | `445700`      |
| 10 %  | `701401`    | `701411`            | `445701`      |
| 5,5 % | `701402`    | `701412`            | `445702`      |

Le 2,1 % a un compte au cabinet (`445712`) mais n'est pas vendu.

## 2. Ce qu'on bâtit

### 2.1 La vente au particulier (`retail_sale`)

Un sous-domaine neuf, `lafoliecoffee/accounting/retail-sales/`. Rien ne change dans
la facture carte des pros.

- **L'agrégat `RetailSale`** fige la commande, son numéro, la société, le jour du
  solde, le TTC, et HT et TVA par taux. Ces montants viennent de `ttc_by_rate` : celui
  de la commande si elle se solde par recopie, la somme de ceux des bons remis sinon,
  la même règle que le solde. Il refuse si Σ ≠ `billable_total_cents`, ou si la TVA
  d'un taux ≠ `billable_vat_shares`.
- Une commande publique `line_ht`, sans `ttc_by_rate`, ne s'enregistre pas : elle est
  signalée.
- **Les mouvements** sont des lignes à part, `retail_sale_movement`, jamais une
  modification de la vente :

  | Mouvement     | Quand                                                      |
  | ------------- | ---------------------------------------------------------- |
  | remboursement | un remboursement réussi après la vente, ajustement compris |
  | annulation    | ce remboursement échoue ensuite (`order.refund_reversed`)  |

  Un remboursement total rend chaque taux à l'identique ; un partiel se partage au
  prorata de ce qui reste, annulations comptées. L'annulation reprend exactement les
  montants inverses.

- **À l'enregistrement**, tous les remboursements déjà réussis sont relus. Un
  ajustement est noté absorbé : le solde est déjà baissé. Les autres créent leur
  mouvement aussitôt.
- Le prorata est celui de l'avoir (`refundCreditNote`), interne à `invoicing`. Il
  passe dans `@lfd/money` : une seule arithmétique pour les deux.
- Tables immuables (déclencheur) : `order_id` unique sur la vente ; `refund_id` et
  sorte uniques sur le mouvement.
- **La vente gèle le solde** : elle entre dans l'engagement lu par
  `OrderBillingCloser` et dans le déclencheur `orders_billable_frozen`. Sans quoi un
  livré corrigé ferait diverger les deux.

### 2.2 Quand elle s'enregistre

- Quatre faits durables : `order.paid`, `order.billing_settled`,
  `order.refund_succeeded`, `order.refund_reversed`. Sous le verrou de la commande,
  rejouable sans effet.
- Il faut : `clientele = public`, payée par carte, soldée, l'argent qui tombe juste
  (même égalité que la facture carte), passée depuis la date de départ, et pas
  remboursée en totalité.
- **La date de départ**, une par société, vide au déploiement : rien ne
  s'enregistre tant que la comptabilité ne l'a pas posée. Jamais antérieure au jour où
  on la pose ; figée dès la première vente ; refusée tant que la société n'a pas son
  premier fichier d'export (`CRZ` l'a depuis le 2026-12-17).
- Une commande publique rattachée ensuite à une société reste une vente à un
  particulier.
- Une vente qui ne peut pas s'enregistrer est montrée à la comptabilité, avec sa raison
  et « Réessayer », qui relit la date de départ. Jamais de silence.

- **Une commande d'avant la date de départ** n'est pas une vente pour ce passage ;
  la comptabilité peut l'enregistrer à la main (§ 2.6).

### 2.3 Le reçu

- Un PDF titré « Reçu », bâti sur la vente : société, numéro de commande, jour,
  lignes livrées en TTC, remises, port, total, TVA par taux, « payé par carte en
  ligne ». Un remboursement s'y ajoute.
- Jamais « ticket de caisse » ni « facture » : notre système n'est pas une caisse
  certifiée ([`../caisse/pas-de-logiciel-de-caisse.md`](../caisse/pas-de-logiciel-de-caisse.md)).
- Le client connecté le télécharge depuis sa commande (`placed_by_user_id` dans le
  `where`) ; l'équipe, depuis la fiche. **Aucun e-mail neuf** : la confirmation
  part déjà. Un invité n'a pas de route : il passe par l'équipe.
- **Les routes** : `GET /orders/:orderId/recu.pdf` et
  `GET /admin/orders/:orderId/recu.pdf` (`b2b_orders`). Au client, un seul `404` ; à
  l'équipe, le `404` dit pourquoi la vente manque. `receiptAvailable`, sur le détail
  de la commande des deux côtés, dit si le reçu existe ; absent pour un pro.
- **Rendu à la demande, jamais archivé**, sans numéro propre : sa référence est le
  numéro de commande. Un remboursement et son annulation y ont chacun leur ligne,
  datée du jour où la vente l'a enregistré, puis « Net payé ».
- **Les articles viennent du papier dont le solde vient** : la commande, ou la somme
  de ses bons remis. S'ils ne font pas la vente au centime, le reçu est refusé.

### 2.4 La facture sur demande

- Un geste de l'équipe sur la fiche commande, « Établir la facture »
  (`b2b_accounting:write`, clé d'intention) : nom, adresse et pays saisis, préremplis
  quand on les a. Refusé sans vente enregistrée, ou si la facture existe.
- **Le chemin** : `OrderInvoiceRequests` gagne une demande à un particulier, qui passe
  `one_off_person` au lieu de `company` et **cite la commande**. Elle n'est pas dans
  `manual_invoice` : l'avoir libre ne la voit pas. Le rapprochement des
  remboursements la trouve par son bon et émet ses avoirs, comme pour un pro.
- L'acheteur est un `one_off_buyer` dont `ledger_choice` vaut `retail`, inséré une fois
  la demande jugée bonne. La recherche d'acheteurs de la facture libre l'exclut.
- **Elle reprend HT et TVA de la vente sans les recalculer.** Recalculée depuis le HT,
  la TVA tomberait un centime sous le payé environ une fois sur deux. Remise, bon et
  port se répartissent pour retomber sur le HT de chaque taux (BR-S-08).
- **L'écart admis** entre TVA et base × taux est de moins d'un centime et demi **par
  bon de livraison**, pour un `one_off_person` seulement. Le contrôle maison
  (`rateRules`) reçoit cette borne de la facture. Le Schematron EN 16931 officiel
  tolère moins d'un euro (BR-S-09, BR-CO-17, lu le 2026-12-22). Un avoir y ajoute un
  centime par avoir antérieur : celui qui solde hérite de leurs arrondis (mesuré,
  jusqu'à 2,6 centimes après trois remboursements partiels).
- **Le XML se juge avant le numéro** : un refus ne laisse ni trou, ni facture sans PDF.
- Un remboursement annulé après son avoir se signale : comme pour un pro, aucune pièce
  inverse n'est émise. L'export, lui, est juste, puisqu'il lit les mouvements.
- L'e-mail n'est jamais automatique : l'équipe télécharge le PDF ou clique
  « Envoyer ». La retenue s'écrit dans la transaction d'émission, sinon
  `SendInvoiceNotice` enverrait.

### 2.5 L'export comptable

- Un fichier mêle les pièces des pros, puis les ventes et mouvements des particuliers
  qui ne sont encore dans aucun fichier. `ledger_export_retail_entry` porte leur
  identifiant en clé primaire : la base refuse un second départ.
- **Un fichier de ventes seules** est permis. Le nombre de pièces et le total comptent
  les deux ; le nom garde la première et la dernière référence du fichier, facture ou
  commande. Le premier fichier d'une société ne contient aucune vente.
- **Une facture à un particulier n'entre jamais dans un fichier**, ni son avoir, qui
  hérite de l'acheteur. L'export l'écarte (`LedgerPending.byEntity`), et un déclencheur
  sur `ledger_export_piece` refuse une pièce dont l'acheteur est `retail`. Même une
  ancienne version de l'API remise en ligne ne peut donc pas compter deux fois.
- L'écran dit que ces factures sont écartées : le cabinet verra des numéros manquer
  dans la suite (Q3).
- Compte client `CLFCCLIENPART`, constante de l'application. La migration s'arrête si un
  client ou un « clients divers » le porte déjà ; ensuite, la saisie, la proposition et
  ce réglage le refusent.
- Une activité neuve, `btoc-sales-pf` (« BTOC - ventes PF »), porte `701410`,
  `701411`, `701412`.
- **Une écriture par vente**, et une par remboursement (Hugo, 2026-12-22), pour
  recouper avec Stripe : le n° de pièce est le numéro de commande. Le jour est celui du
  retrait ou de la livraison, pas celui du paiement.

- **Le libellé** d'une vente est `Particulier <n° de commande>`, suivi de
  `remboursement` ou `remboursement annulé` pour un mouvement (Hugo, 2026-12-22). Aucun
  nom de client ne part dans le fichier. Celui d'une pièce pro reste le nom du client.
- **Une huitième colonne, `Canal`**, à la fin du fichier et sur chaque ligne (Hugo,
  2026-12-22), pour les ventes comme pour les pièces des pros :

  | Pièce                                                  | Canal         |
  | ------------------------------------------------------ | ------------- |
  | vente à un particulier, ou facture pro payée par carte | `stripe_lfc`  |
  | facture à prélever                                     | `prelevement` |
  | facture à régler par virement                          | `virement`    |
  | facture à payer par lien                               | `lien`        |
  | rien à payer, ou sans moyen                            | vide          |

  `stripe_lfc` dit un argent **reçu**. Les trois autres disent le moyen **prévu** : un
  prélèvement peut être rejeté, donc aucun compte n'y figure. Un avoir prend le canal de
  la facture qu'il corrige, un mouvement celui de son paiement.

- **`stripe_lfc`** vient du compte qui a reçu le paiement (`card_payment.account`,
  `lfc-stripe`), figé sur la vente et sur chaque mouvement. Le compte prévu à la Caisse
  d'Épargne (`lfc-caisse-epargne`) s'écrira `ce_lfc`. Un compte sans abréviation s'écrit
  sous son nom, jamais sous celui d'un autre.
- Les fichiers déjà partis se retéléchargent à l'identique, à sept colonnes.
- Pas de fichier d'essai (Hugo, 2026-12-22) : le premier vrai fichier en tient lieu. Si
  l'import refusait la huitième colonne, la retirer du fichier suffit, les sept autres
  n'ont pas bougé.

### 2.6 La vente passée, enregistrée à la main

Décidé par Hugo le 2026-12-22 ; en production depuis le 2026-12-23. Une commande
de particulier passée avant la date de départ a sa vente par **un geste, une commande à
la fois** : reçu, facture possible, et une écriture à l'export datée de son vrai jour de
retrait ou de livraison. Aucun passage de masse.

```mermaid
flowchart LR
  C["Commande d'avant<br/>la date de départ"] --> G["Enregistrer la vente passée"]
  G -->|"jugée comme toute vente"| V["Vente, à sa vraie date"]
  G -->|"refus"| M["La raison, à l'écran"]
```

- **La route** : `POST admin/accounting/retail-sales/:orderId/record-past`
  (`b2b_accounting:write`, clé d'intention), `204`. Un refus répond `409`, nommé, et
  n'entre pas dans la file des ventes à reprendre.
- **Mêmes conditions que l'enregistrement automatique, sauf la date**, par les mêmes
  fonctions : payée par carte en ligne, soldée, l'argent qui tombe juste, pas remboursée
  en totalité. L'écriture passe par `RetailSaleRecorder`.
- **La date de départ doit être posée** : la première vente la fige, celle-ci comprise.
  Une commande passée depuis cette date est refusée : elle s'enregistre seule, ou par
  « Réessayer ».
- **Ses remboursements**, déjà passés ou à venir, se suivent comme pour toute vente.
- **Une commande sans montants par taux** (`line_ht`, passée avant le 2026-10-27) n'est
  acceptée que si le calcul de la facture carte (`simulateInvoiceDossier`), sur ce qu'elle
  a figé, redonne au centime le solde et la TVA de chacun de ses taux. Sinon elle est
  refusée, et se passe à la main avec le cabinet. Son reçu se lit **hors taxe** jusqu'au
  total TTC payé : un TTC reconstitué ligne à ligne ne ferait pas toujours ce total.
- **Qui l'a enregistrée** se garde sur la vente (`retail_sale.recorded_by_staff_id`, vide
  pour une vente automatique) et au journal (`order.retail_sale_recorded_by_hand`).
- **L'écran** lit `pastSale` sur `GET admin/accounting/orders/:orderId/retail-invoice` :
  `refusal` (vide : le geste est offert) et `entryDay`, le jour de l'écriture à l'export.
  Le champ est absent dès que la vente existe, et pour un pro.
- Le système ne sait pas ce que le cabinet a déjà compté : c'est à l'équipe de le
  vérifier avant le geste (Q2).

## 3. Les lots

| Lot | Contenu                                                                                   |
| --- | ----------------------------------------------------------------------------------------- |
| R1  | La vente : agrégat, tables, date de départ, mouvements, gel du solde                      |
| R2  | L'export : code, activité BTOC, ventes au fichier, sorte `retail` et déclencheur de refus |
| R3  | Le reçu : PDF, téléchargement client et équipe                                            |
| R4  | La facture sur demande et son avoir                                                       |

- R1 et R2 partent ensemble. La date de départ ne se pose qu'une fois R2 en
  production. Le déclencheur est en base **avant** R4.
- **Retour arrière** : vider la date avant la première vente arrête tout. Après, les
  tables restent ; une vente exportée se corrige avec le cabinet. Retirer R4 laisse les
  factures émises, que le déclencheur tient hors de l'export.
- Documents à corriger avec les lots : `export-comptable-ve3.md`,
  `facture-carte-et-remboursements.md`, `le-ttc-fait-foi.md`, le registre RGPD.

## 4. Les tests qui comptent

Vente égale au payé, TVA égale à celle de la commande, à un et trois taux ; remise,
bon de fidélité, port, livraison en deux bons ; remboursement partiel puis total,
avant et après l'export ; remboursement qui échoue après avoir réussi ; ajustement avant
et après la vente ; fichier de ventes seules ; caisse de la boutique et application tierce jamais
enregistrées ; faits rejoués et concurrents, une seule vente ; facture demandée avant
ou après l'export, jamais exportée ; facture passée au Schematron ; un client ne lit
pas le reçu d'un autre ; suites de la facture carte et de l'export pro vertes **sans
spec modifiée**.

## 5. À trancher

| N°  | Question                                                                                                              | Qui   |
| --- | --------------------------------------------------------------------------------------------------------------------- | ----- |
| Q1  | Une écriture par vente, avec le numéro de commande comme n° de pièce : son logiciel l'accepte ?                       | Necoh |
| Q2  | Les ventes en ligne aux particuliers sont-elles déjà comptées autrement (relevé Stripe) ? Si oui, l'arrêter au départ | Necoh |
| Q3  | Reçu pour tous et facture sur demande : d'accord ? Et des numéros de facture absents du fichier ?                     | Necoh |
