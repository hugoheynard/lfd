# Plan — les commandes à zéro se facturent, les offertes se corrigent

> 📝 **Plan à valider par Hugo** (écrit le 2026-11-30, v2 après `vitruve`). Aucune ligne n'est
> bâtie. Il touche la facturation (ce qui entre dans la facture du mois) :
> il passe par `vitruve` avant Hugo (CLAUDE.md, § 9 bis).
>
> Décisions de Hugo le 2026-11-30 :
>
> - une commande au compte **à total nul** (une remise, un bon de fidélité)
>   reste **une vraie vente** : elle entre dans la facture du mois et se
>   pointe ;
> - une commande **offerte** (un geste commercial, une dégustation) n'est pas
>   facturée et ne se pointe pas, **mais son contenu se corrige** : ce qui est
>   parti doit être juste ;
> - une commande **interne** (nos restaurants) se refacture : elle se corrige
>   et se pointe.

# Partie 1 — En simple

Deux trous, une même racine : les rattrapages et la facture ne connaissent
qu'**une** sorte de commande, la commande au compte à montant positif.

| Commande                   | Facture du mois         | Pointage                | Corriger le contenu (livré, remplacement, annulation) |
| -------------------------- | ----------------------- | ----------------------- | ----------------------------------------------------- |
| au compte, montant positif | oui                     | oui                     | oui                                                   |
| au compte, **à zéro**      | **non → oui**           | **non → oui**           | **non → oui**                                         |
| **offerte**                | non (inchangé)          | non (« pas concernée ») | **non → oui**, sans aucun effet d'argent              |
| **interne** (restaurant)   | non (son récapitulatif) | à trancher (§ 2.3)      | **non → oui** ; le récapitulatif se réémet            |
| payée par carte, caisse    | non (inchangé)          | non (inchangé)          | non (inchangé)                                        |

```mermaid
flowchart LR
  Z["Au compte à zéro"] --> F["Facture du mois<br/>(lignes et remise, total 0)"]
  Z --> P["Pointage"]
  O["Offerte"] --> C["Corriger le contenu<br/>sans argent"]
  I["Interne"] --> C
  I --> R["Récapitulatif réémis<br/>(existe déjà)"]
```

# Partie 2 — Technique

## 1. Ce qui bloque (vérifié le 2026-11-30)

- **La facture** : `accountOrderWhere()`
  (`accounting/infrastructure/billable-order-criterion.ts:150-157`) exige
  `totalCents > 0`. Ce n'est pas une optimisation : `Order.deferPayment()`
  passe **toute** commande à zéro en `not_required`, terme ou pas (commentaire
  l. 65-68). Le filtre est la traduction SQL du régime `account` de
  `settlementRegimeOf` (`orders/domain/services/settlement-regime.ts:62-63` :
  `not_required` + total nul → `free`). Il est partagé par la facture,
  l'aperçu du lot de prélèvement, la constitution du lot et l'état
  d'encaissement.
- **Les rattrapages de contenu** : `DeliveredCorrectionJudge`
  (`delivery-notes/application/services/delivered-correction-judge.ts:38`)
  n'admet que le régime `account` ; `DeliveredSupplementJudge`
  (`orders/supplement/application/services/delivered-supplement-judge.ts`)
  de même. Le remplacement passe par les deux.

## 2. Ce qui change

### 2.1 La commande au compte à zéro

**Le régime se fige à la passation, il ne se déduit plus.** `settlementRegimeOf`
déduit aujourd'hui le régime à chaque lecture (`not_required` + total nul →
`free`). Rendre `account` toute commande de société à zéro serait faux :
`deferPayment()` (`order-settlement.ts:45-50`) efface le choix fait par
`requiresCardFor` (`:79-109`) — un client qui avait choisi la carte
deviendrait « au compte », et une révision qui monte sa commande de 0 à 30 €
serait acceptée en silence et prélevée (`revisionOf`,
`order-revision.ts:267-272`, ne refuse aujourd'hui que parce que la commande
était `free`).

- **Une colonne** `orders.intended_settlement` (`account` | `card`), posée à
  la passation par le résultat de `requiresCardFor`, comme `settlement_venue`
  l'est déjà (`order.ts:142-143`). Migration **additive**, nullable.
- **Le régime** : `not_required`, total nul et `intended_settlement =
'account'` → `account` ; sinon `free` comme aujourd'hui.
- **Pas de rétroactivité** : une commande d'avant la colonne (`NULL`) reste
  `free`. Rien ne bascule le jour du déploiement ; aucun cycle clos ne bouge.
- **La révision** garde sa règle : `account` → `account` n'est accepté que si
  la commande était **voulue** au compte.

**La facture.** `accountOrderWhere`
(`billable-order-criterion.ts:150-157`) perd `totalCents > 0`, mais gagne
**explicitement** ce que ce filtre écartait sans le dire : `offerNature: null`
(les offertes et les internes sont à 0, `orders_offered_is_free`) et
`settlementVenue ≠ shop_till`, et lit `intended_settlement = 'account'` pour
un total nul. Ses **neuf** lecteurs (la facture, l'aperçu et la constitution
du lot, l'état d'encaissement, la clôture du cycle, le dossier, l'historique
du payeur, les livraisons non confirmées, les bons non facturés, la
procédure) se relisent un par un, avec un test chacun.

**Le prélèvement.** Une facture à zéro **ne se prélève pas**, et ça se dit à
la **lecture** : l'assiette du lot écarte les factures à total nul. Sinon
`CollectionNotice.fresh` (`collection-notice.ts:161`) et
`bank-collection-limits.ts:62` lèvent sur un montant nul, et tout le lot
tombe. Un test le prouve.

**Une facture entièrement à zéro ne s'émet pas** (décidé par Hugo le
2026-11-30) : elle consommerait un numéro de la séquence de l'entité, qui ne
peut pas avoir de trou. L'émission se tait pour ce payeur, et l'issue du
mois le dit (« rien à facturer : toutes ses commandes sont à zéro ») ; ses
bons à zéro restent pointés et visibles dans le dossier.

**Le bon de fidélité.** `termsRefusalOf` (`shortfall-decidability.ts:79-81`)
refuse toute correction d'un bon qui porte un bon de fidélité (motif
`voucher`) ; changer le régime ne lève pas ce refus. Une commande à zéro
**par un bon de fidélité** reste donc **non corrigible** dans ce plan ; elle
se facture et se pointe. Lever ce refus est un autre chantier (la remise du
bon de fidélité à répartir après correction).

**Les lecteurs de `free`** à relire dans le lot : la révision, l'annulation
(`order-cancellation*.ts`, `customer-cancellability.ts`), les courriels
(`mail-templates.ts`, `order-cancelled-mail.ts`), les contrats
(`order-sheet.ts`), le rendu des documents (`packages/mailer`). Le `kind:
"free"` de l'engagement (`order-budget-commitment.ts:95`) est **un autre
mot** : il ne change pas.

### 2.2 Les offertes se corrigent, sans argent

- Les juges du livré corrigé et du complément admettent `offered` (un nouveau
  motif de refus remplace `not_account` pour ce qui reste refusé) : le bon
  remis se corrige, une nouvelle version figée le dit, le geste reste une
  **proposition validée à deux**.
- **Le complément d'une offerte** ne peut pas naître par `Order.supplement` :
  il lève sur un total nul (`order.ts:240-243`), et une offerte exige cinq
  colonnes que la fabrique ne pose pas (`orders_offer_together` : la note
  d'offre, le total et la TVA offerts, leurs parts, la notification). Il faut
  une fabrique **`Order.offeredSupplement`** qui recopie l'offre de l'origine
  (sa nature, sa note) et calcule les valeurs offertes du complément.
- **La valeur gardée** de l'offre (`offered_total_cents`, `offered_vat_*`) :
  aucun code ne la réécrit aujourd'hui. Le livré corrigé d'une offerte la
  **recalcule** sur la nouvelle version du bon, dans la même transaction. Utile
  au régime fiscal des cadeaux (à confirmer par le cabinet).

### 2.3 Les internes se corrigent ; le pointage reste à trancher

- Les juges admettent `in_house`, comme `offered` : sans argent.
- **Le récapitulatif** sait déjà réémettre un BL révisé après coup
  (`restaurants-maison.md`, § 3 : `content_version` au-delà de la figée,
  « Réémettre » fabrique un rectificatif) : rien à bâtir.
- **Le pointage d'une interne** : la refacturation se fait **hors du
  système** (`restaurants-maison.md`, § 4). Pointer une commande interne ne
  retiendrait aucune facture. Proposé : elle n'est pas pointée, mais n'est
  pas non plus « pas concernée » : son récapitulatif est son contrôle. À
  trancher par Hugo.

## 3. Lots

| Lot | Contenu                                                                                        | Touche           |
| --- | ---------------------------------------------------------------------------------------------- | ---------------- |
| Z1  | Le régime « au compte à zéro » (le point du § 2.1 tranché d'abord), la facture, le prélèvement | API, contrats    |
| Z2  | Le pointage et les clôtures suivent                                                            | API, back-office |
| O1  | Les juges admettent `offered` et `in_house`, sans argent ; le complément offert                | API              |
| O2  | Les dialogues : le récapitulatif d'une offerte ou d'une interne                                | back-office      |
| D   | La doc d'état (`le-pointage-et-les-rattrapages.md`, `restaurants-maison.md`) ; ce plan retiré  | doc              |

Tests aux trois niveaux : le régime (domaine), les juges (handler), e2e —
une commande au compte à zéro facturée et non prélevée ; une offerte dont le
livré est corrigé, validé, sans aucune ligne d'argent ; une interne corrigée
dont le récapitulatif se réémet.

## 4. Questions ouvertes

1. **Le pointage d'une interne** (§ 2.3) : ni pointée ni « pas concernée » ?
2. **Le bon de fidélité** : une commande à zéro par un bon de fidélité se
   facture et se pointe, mais ne se corrige pas — d'accord pour le laisser à
   un chantier à part ?

## 5. Ce que `vitruve` a contredit (2026-11-30)

Trois bloquants sur la v1 : déduire `account` d'une commande de société à
zéro ouvrait un prélèvement que personne n'a accepté (le choix de la carte
est effacé à la passation, et la révision d'une commande montée de 0 à 30 €
serait passée) — d'où la colonne figée ; le complément d'une offerte ne peut
pas naître par la fabrique actuelle ; le bon de fidélité reste refusé à la
correction. Et : le critère écartait aussi les offertes sans le dire ; le lot
lève sur un montant nul ; neuf lecteurs du critère, pas quatre ;
rétroactivité ; la valeur offerte jamais recalculée ; un numéro de facture
consommé à jamais.
