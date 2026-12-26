# Offrir un article qu'on vend aussi

> ✅ **Lots 1 et 2 en production** (`1a6a9f9568` le 2026-12-25, `9f507eb3fe` le 2026-12-26). Restent le
> retrait de la « bouteille offerte » (§ 5) et celui de l'ancienne ligne marquée (lot 3). Demandé par
> Hugo le même jour ; prolonge
> [`plan-cadeaux-de-commande.md`](plan-cadeaux-de-commande.md) : offrir du cidre
> demande aujourd'hui une seconde déclinaison, la « bouteille offerte ». Et l'offert
> doit se lire **sur le reçu et sur la facture** (Hugo, le même jour).

# Partie 1 — En simple

**Une seule bouteille au catalogue**, vendue et offerte. La commande range le cadeau **à
part** de ce que le client paie :

```mermaid
flowchart LR
  L["Ce que le client paie<br/>2 cidres"] --> A["Total, TVA, remises,<br/>statistiques de vente"]
  L --> P["Fournil, colisage, livraison<br/>5 cidres"]
  G["Le cadeau, à part<br/>3 cidres"] --> P
  L --> F["Reçu et facture<br/>2 payés, 3 offerts"]
  G --> F
```

Ce que le client lit, avec un cidre à 8 € (prix inventé) :

| Reçu                    | Quantité |                Prix |   Total |
| ----------------------- | -------: | ------------------: | ------: |
| Cidre doux              |        2 |              8,00 € | 16,00 € |
| Cidre doux — **offert** |        3 | valeur 8,00 € pièce |  0,00 € |

La facture dit la même chose hors taxe : prix d'origine, « Remise 100 % : offert », 0 €.

- **S'il manque des bouteilles, ce sont les offertes qui manquent d'abord.** Sur 5, 4
  partent : le client reçoit ses 2 payées et 2 offertes, rien n'est remboursé.
- **Un geste commercial** ne porte que sur les bouteilles payées.
- **Remplacer une bouteille** touche d'abord les payées, puis les offertes. Ce qui remplace une
  bouteille offerte est offert.
- **Ce qui ne change pas** : le montant payé, « une bouteille par galette », le compte des
  500 commandes. Acheter un cidre n'en offre toujours pas.
- **Les commandes déjà passées** affichent « offert, 0 € », sans prix d'origine : il n'a pas
  été enregistré, et on ne l'invente pas.

## Décidé

1. **Les offertes manquent d'abord** : le client reçoit d'abord ce qu'il a payé.
2. **Le remplaçant d'un cadeau est offert.**
3. **La « bouteille offerte » disparaît du catalogue** (Hugo, 2026-12-25). L'offre de la galette passe
   donc sur la bouteille vendue, dans l'ordre du § 5.

**Au comptable** : la TVA des bouteilles offertes ([`tva-des-cadeaux.md`](tva-des-cadeaux.md)). Les
afficher ne la tranche pas.

# Partie 2 — Technique

Les chemins sont sous `apps/lfd-api/src/lafoliecoffee/`, sauf mention. Vérifié dans le code
le 2026-12-25.

## 1. Les formes comparées

| Forme                                                   | Ce qui se passe si un lecteur est oublié                | Retenue                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Une ligne de 5, dont 3 offerts (`quantity` compte tout) | le client **paie** son cadeau                           | non                                                                                             |
| Deux lignes du même article dans `order_lines`          | la facture **oublie** les bouteilles payées, sans bruit | non                                                                                             |
| Une ligne de 2, plus un compteur de 3 offerts           | un cadeau n'est pas préparé                             | non : une commande sans cidre payé n'a pas de ligne où le poser (quantité strictement positive) |
| **Le cadeau dans sa table**                             | un cadeau n'est pas préparé, et cela se voit            | **oui**                                                                                         |

La dernière rend la faute d'argent **inexprimable** : un calcul qui lit `order_lines` ne peut
pas rencontrer un cadeau. L'agrégat le tient déjà ainsi (`Order.giftValue`) ; seule
l'écriture le remettait parmi les lignes.

Deux lignes du même article ont été étudiées en premier et contredites. Trois bloquants,
qu'aucune table séparée ne connaît ou que le § 3 traite :

- une remise de panier sur le cidre payé ferait lever `SplitSkuCoverageError`
  (`orders/domain/services/frozen-basket-discounts.ts`) à la remise, au départ incomplet, à la
  modification et au reliquat ;
- le livré se dit par article : remplacer un cidre payé retirerait une bouteille offerte, et
  le client paierait le cidre **et** son remplaçant ;
- le manifeste d'un transfert perdrait les offertes (`skipDuplicates` sur
  `(transferId, itemId, sku)`).

## 2. Décisions

- **U1 — `order_gifts`, une ligne au plus par commande** (`order_id` en clé). Elle porte ce que
  porte `OrderGiftLine` (offre, article, nom, taux, quantité, allergènes, produit, famille, sur
  mesure), et la **valeur unitaire** : `value_millicents` hors taxe et `value_ttc_cents` pour un
  particulier, chacune facultative (un pro n'a pas de TTC), et
  strictement positive quand elle est là (CHECK) : un brut nul ferait refuser la facture. `@@unique([orderId, sku])` de `order_lines` ne bouge pas.
- **U2 — La valeur est le prix d'entrée de la clientèle, avant promotion**, figé à la
  passation : hors taxe en millicentimes, et l'étiquette TTC pour un particulier. L'un ne se
  dérive jamais de l'autre au rendu. `GiftArticlesReader.describe` ne peut pas la donner : il
  lit la gamme pro d'abord, et un reçu de particulier porterait un prix pro. Le palier se
  lit pour une pièce. Un article que ce client ne peut pas acheter n'est pas demandé au chiffrage,
  qui lèverait `UnknownSkuError` : la valeur reste nulle et le papier dit « offert » seul. Elle
  n'entre dans aucun total, et une modification la garde.
- **U3 — Toute lecture des lignes dit ce qu'elle veut** : le **payé** (argent, remises,
  statistiques) ou le **préparé** (payé plus cadeau, une ligne par article). Une seule fonction
  du commerce rend le préparé.
- **U4 — Les vues gagnent `gifts`, facultatif, sans rien retirer.** Au lot 1, l'API sert `gifts`
  **et** la ligne marquée `gift` que les fronts en ligne lisent. Les fronts neufs lisent `gifts`
  et écartent la ligne marquée. Son retrait est un troisième déploiement. Sont concernés la
  commande, le devis du panier et le devis de modification.
- **U5 — Le livré dit la part offerte.** L'entrée `{ sku, quantity }` du départ gagne
  `offered`, facultatif, compris dans `quantity`. Absent : les payées sont servies d'abord. Le
  plafond d'un geste est `quantity − offered`. Un remplacement retire du payé, puis de l'offert.
- **U6 — Le bon remis marque sa ligne** : `delivery_note_line.gift`, facultatif. `NULL` veut dire
  « écrit avant la colonne », pas « payé » : la facture garde alors le repli par article, juste
  sur ces commandes puisqu'elles n'ont qu'une ligne par article.
- **U7 — Les papiers d'argent lisent le cadeau exprès.** Le reçu et la facture ajoutent la
  ligne offerte, à la quantité **livrée** du bon et à la valeur figée de la commande. C7 du
  plan des cadeaux, qui les écartait, tombe.

## 3. Où cela touche

### La facture

Elle sait déjà écrire un offert : c'est la forme du geste commercial
([`le-geste-commercial.md`](../comptabilite/facturation/le-geste-commercial.md)). La valeur
devient le prix brut (BT-148), le rabais est entier (BT-147), le net vaut 0 (BT-146), et la
note dit « Remise 100 % : offert » (`priceDiscountNote`).

- `noteLinesOf` et `frozenInvoiceOrderOf` : ajouter la ligne offerte, au lieu de l'écarter.
- Sans valeur figée, une remise ne peut pas s'écrire (`assertLineAllowance` exige un brut
  au-dessus du net) : la ligne porte la note « Offert ». `invoiceDocumentLinesOf` ne remplit
  aujourd'hui `note` que pour un remplacement : à ouvrir.
- La ligne offerte du bon se reconnaît à sa marque (U6), jamais à son prix nul :
  `priceDiscountOfNoteLine` cherche par article et prix, et confondrait un cadeau avec un geste
  « offert ». Le libellé les distingue aussi : « Offert » et « Geste commercial offert ».
- `compareLines` trie par prix croissant : l'offerte passerait avant la payée. La marque départage.
- `invoiceVatBreakdown` crée une catégorie pour tout taux présent : une galette à 5,5 % et un
  cidre offert à 20 % donnent « 20 % : base 0, TVA 0 ». La norme veut une catégorie par taux
  de ligne ; c'est donc attendu. À éprouver avec le validateur Factur-X avant la mise en ligne.
- Le montant, la correspondance avec les bons et les avoirs ne bougent pas : la ligne vaut 0.
- **Le devis de période** imprime la ligne offerte comme la facture qu'il annonce, mais son
  empreinte l'ignore (`period-quote-fingerprint.ts`) : un devis en attente ne se périme pas.
  Revers admis : un cadeau livré en moins après le devis ne le périme pas non plus.

### Le reçu

`papersOf` écarte aujourd'hui les cadeaux. La marque et la valeur passent par `DeliveredPaper`
et `ReceiptLine`, en TTC comme hors taxe (`pretax`), et entrent dans la clé de `mergedLines` :
sans elles, un cadeau et un geste offert du même article se confondraient. La quantité est
celle du bon : 4 bouteilles parties sur 5, le reçu dit 2 offertes. Une ligne à 0 € ne change pas
`assertMakes`. Le tableau de TVA vient de la vente : il ne gagne pas de taux vide.

Un reçu se compose à la demande : celui d'une commande déjà passée gagnera la ligne « offert ».

### Les lectures du préparé, par U3

La liste part de `order_lines`, pas des ateliers :

- **fournil, colisage, retrait, livraison** : `prisma-day-orders.source.ts`,
  `prisma-expected-production.reader.ts`, `prisma-deadline-orders.reader.ts`,
  `prisma-delivery-order-lines.reader.ts`, `prisma-transfer-orders.reader.ts`,
  `handover-order.query.ts`, `prisma-shelf-draws.reader.ts`, `prisma-day-supervision.reader.ts`, le
  colisage et la production de `prisma-order.reader.ts`, et `revisedQuantitiesOf`
  (`orders/revision/domain/services/revision-after-arrest.ts`) ;
- 🔴 **la source du bon** : `delivery-note-order.row.ts`. Oubliée, le bon ne porte plus le cadeau ;
- **le manque et le reliquat** : `prisma-backorder-origin.reader.ts`, `backorder-view.mapper.ts`,
  `prisma-shortfall-letter.reader.ts` (la lettre au client), `prisma-shortfall-aftermath.reader.ts`,
  `prisma-counter-shortfall-decision.reader.ts`, et les trois appels d'`undeliveredOf` ;
- **le papier de commande** : `orders/domain/services/order-sheet.ts` ;
- **l'usage d'une référence** : `catalog/infrastructure/prisma-sale-reference-usage.ts`. Un article
  seulement offert paraîtrait jamais commandé, et le référentiel laisserait changer son unité.

🔴 **C'est le risque de cette forme** : une lecture oubliée perd le cadeau. Une porte le tient,
sur toute lecture de `order_lines` : elle nomme « payé » ou « préparé », sinon elle échoue.

### Le bon remis

C'est le seul endroit où la ligne payée et la ligne offerte du même article se côtoient, donc
**le seul risque d'argent**.

- `offered` doit faire l'aller-retour en base : `departingColumnOf` et `correctedDepartingOf`
  (`delivery-notes/infrastructure/delivered-correction.rows.ts`), `departingOf`
  (`orders/infrastructure/prisma-shortfall-decision.reader.ts`). Oublié, un bon juste devient faux
  au réalignement suivant : 16 € de cidre au lieu de 8 €.
- `departingSourceOf`, `reviewDepartingOf`, `substitutionDepartingOf`, `gesturedLinesOf`,
  `ensureGesturesHold` : U5.
- La revue du livré : `review-note-articles.ts` et `delivered-review-figures.ts` valorisent toutes
  les pièces d'un article au prix de sa première ligne ; `admin-order-adjustments-view.ts` dirait
  « commandé 2, livré 5 ». Payé et offert s'y comptent à part.

### Le remplaçant d'une pièce offerte

**Ce qui remplace une pièce offerte est offert** (lot 2). D'un article remplacé, `p` pièces étaient
payées et `k` offertes ; il part `m` pièces de remplacement :

- les payées d'abord : `min(m, p)` se facturent, au prix choisi comme aujourd'hui ;
- puis les offertes, jusqu'à `k` ;
- au-delà, le surplus se facture. 3 cidres offerts remplacés par 2 jus : 2 jus offerts. 1 payé et
  2 offerts remplacés par 4 jus : 2 payés, 2 offerts.

La part offerte vit dans l'`order_gifts` du **complément**, sous l'offre de l'origine, avec sa valeur :
le bon, la facture et les ateliers la lisent déjà là. Une commande n'a qu'un cadeau, et un article ne
se remplace qu'une fois par geste : une ligne suffit. Elle **ne prend pas de place à l'offre** : le
compte des engagements écarte les compléments, comme il écarte les commandes nées d'un reliquat.
La règle vaut aussi pour un article seulement offert, sous les deux formes. Le refus
`offered_replaced` disparaît.

### Le reliquat et la modification

- **Reliquat** : il naît d'un départ incomplet, où les payées partent d'abord. La part offerte du
  reste vaut donc `min(reste, offerts à l'origine)` (`backorder-gift-share.ts`). La commande née du
  reliquat porte son propre cadeau, qui ne prend pas de seconde place (C9). Un reliquat tout
  offert n'a **aucune** ligne payée : le contrôle des bons (`reconcile-delivery-notes.handler.ts`)
  et la modification doivent l'admettre ou le refuser en le disant.
- Une commande née d'un reliquat écrit dans la table dès le lot 1, si son origine avait cette forme.
- **Modification** : le cadeau se recalcule comme aujourd'hui (C8). `withoutArticle` ne
  s'applique plus qu'aux commandes d'avant. L'archive d'une révision (`revisedCompositionOf`)
  garde le cadeau remplacé.
- La table neuve reçoit les déclencheurs `record_order_change` de `order_lines`, et s'inscrit dans
  `dev/scenario/purge/purge-coverage.ts`.

### L'offre

- `GiftOffer.quantityFor` et `Order.addGift` n'écartent plus un panier qui contient l'article.
- `gift-offer-terms-check.ts` : les refus « vendu en ligne » et « dans l'opération » tombent.
  À la place, l'offre refuse une opération où aucun article ne donne droit au cadeau.
  `eligibleSkusOf` ne change pas : il écarte tout le produit offert.
- Le compte des engagements additionne `order_gifts` et les anciennes lignes marquées.

### Les écrans

- Boutique : suivi de commande, QR de retrait, modification, confirmation lisent `gifts`.
- Back-office : la fiche de commande, la modification et l'historique montrent le cadeau à part.
- L'e-mail ne donne qu'un nombre de pièces : payées et offertes.

### Les commandes d'avant

Leur cadeau reste dans `order_lines`, marqué `gift_offer_id`. **Aucune donnée n'est déplacée**, et une
commande garde la forme qu'elle a : modifiée, son cadeau se réécrit là où il était. Jamais aux deux
endroits. Le mapper les rend sous la même forme que les neuves (`gifts`), sans valeur. Les filtres
existants sur `gift_offer_id` restent tant qu'il en existe.

## 4. Lots et déploiements

| Lot | Contenu                                                                                                                                          | Déploiement |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| 1   | Table, colonne du bon, toutes les lectures, les fronts ; une modification sait réécrire un cadeau de l'une ou l'autre forme ; `addGift` assoupli | premier     |
| 2   | La passation écrit dans la table ; la garde d'`OrderGiftHolding` contre l'article déjà au panier tombe ; les refus de l'offre levés              | second      |
| 3   | Les vues cessent de servir la ligne marquée `gift`                                                                                               | plus tard   |

🔴 **Entre les lots 1 et 2, laisser recharger les écrans du back-office.** Un onglet ouvert depuis
avant le lot 1 renvoie la ligne marquée comme un achat : sur une commande du lot 2, il
demanderait 5 cidres payés. Son devis le montrerait avant l'enregistrement, mais rien ne le
refuserait.

La migration est additive. **Retour arrière** : du lot 2 au lot 1, parce que le lot 1 sait lire
**et modifier** une commande du lot 2. Plus loin, un cadeau écrit dans la table ne serait plus
préparé ; le montant de la commande resterait juste.

**Preuves attendues**, en e2e, sur 2 payés + 3 offerts :

- le total et la TVA sont ceux de 2 cidres, avec et sans remise de panier sur le cidre ;
- le reçu et la facture disent 2 payés et 3 offerts, avec la valeur ; le Factur-X se valide,
  y compris une galette à 5,5 % et un cidre offert à 20 % sans cidre payé ;
- le fournil, le colisage, le retrait, la livraison et le manifeste d'un transfert en
  comptent 5, avant et après une modification ;
- 4 partent : rien n'est remboursé, le reçu dit 2 offerts ; 1 part : une payée manque, et le
  reliquat porte 1 payée et 3 offertes ;
- un cidre payé remplacé, puis le bon **réaligné** : même montant ; un cidre offert remplacé : rien à
  payer ; un geste ne touche que les payées ;
- une commande du lot 2 modifiée par le code du lot 1, et une commande d'avant modifiée par le lot 2 :
  un seul cadeau, à la bonne quantité ;
- un cadeau et un geste « offert » du même article restent deux lignes, sur le reçu et la facture ;
- un changement de prix après la commande ne change pas la valeur imprimée ;
- une commande d'avant garde son total, et son reçu dit « offert » sans prix.

## 5. Retirer la « bouteille offerte »

Dans cet ordre, une fois le lot 2 en production :

1. **Suspendre** l'offre actuelle et lire les commandes restantes. L'article d'une offre ne change
   plus dès qu'une commande l'a reçue (`GiftOfferEngagedError`) : il faut une offre neuve. Si aucune
   commande ne l'a encore reçue, il suffit de changer son article.
2. **Créer** l'offre sur la bouteille vendue, avec ce reste pour seuil, puis l'essayer par une vraie
   commande : reçu, bon et facture disent « offert ».
3. **Attendre** que toute commande portant l'ancienne bouteille soit remise ou annulée, reliquats
   compris.
4. **Archiver** la déclinaison au référentiel, sans l'effacer : les commandes, bons et reçus passés
   la citent.

Entre 1 et 2, aucun cidre n'est offert, et un panier ouvert lit « votre cadeau a changé » : le faire
boutique calme. Une commande de l'ancienne offre annulée ensuite libère sa place sur l'ancienne :
l'offre peut s'arrêter à quelques commandes de 500.

## 6. Hors du plan

- Le stock du jour même ne juge pas un cadeau (C5) : partagé avec l'article vendu, il peut
  laisser vendre une bouteille promise en cadeau.
- Un seul cadeau par commande, à la pièce : inchangé.
- **L'export des ventes** ne montre pas un cadeau rangé à part ; un cadeau d'avant y paraît à 0 €, sans
  marque. Le script du poste de la direction recopie une liste fixe de colonnes : les deux changent
  ensemble. Les montants sont justes.
- La valeur d'un cadeau est le tarif catalogue de la clientèle : un pro à prix négocié y lit le tarif
  pro.
- Une pièce offerte ne se remplace pas par un article au poids (`offered_by_weight`).
