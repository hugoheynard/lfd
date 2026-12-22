# Nos restaurants — une seule règle, et une valeur qu'on peut remettre

> 📝 **Doc-first** (2026-12-20) — rien n'est bâti. La cession à zéro reste
> (décidé par Hugo le 2026-12-20) : l'app ne refacture pas, le directeur
> financier et l'expert-comptable s'en chargent. Le plan corrige ce qui
> entoure ce zéro. Contredit par `vitruve` le 2026-12-20 : ses objections
> sont reprises dans le texte (§ 9). État d'aujourd'hui :
> [`restaurants-maison.md`](restaurants-maison.md).

# Partie 1 — En simple

Deux choses ne vont pas aujourd'hui.

**1. Deux règles qui peuvent se contredire.** Une commande d'un restaurant
porte son régime (« interne » ou « au compte »), figé à la passation. Depuis
le 2026-12-15, un **barrage** juge aussi le payeur au moment de facturer ou de
prélever. Quand on marque un restaurant « maison » alors qu'il a encore des
commandes au compte non facturées, ces commandes :

- ne sont **pas facturées**, et le tableau de la clôture les retire **sans le
  dire** ;
- sont écartées du prélèvement, avec la raison « restaurant maison » : c'est
  le seul endroit où elles restent visibles ;
- ne sont **ni au pointage des restaurants ni au récapitulatif des BL**, qui
  ne lisent que les commandes internes.

Elles gardent un montant à payer que personne ne réclamera, et ne comptent
dans aucune valeur remise aux comptables.

**2. Une valeur gardée que personne ne reçoit.** Chaque commande interne
garde ce qu'elle aurait coûté (TTC, TVA, TVA par taux). Aucun écran ne fait la
somme par restaurant et par mois : pour refacturer, les comptables
reconstituent à la main.

**Ce que le plan fait :**

```mermaid
flowchart LR
  M["Marquer un restaurant maison"] --> Q{"Commandes au compte<br/>non facturées ?"}
  Q -- "non" --> OK["Marqué"]
  Q -- "oui" --> L["L'écran les liste"]
  L --> I["Geste : les passer en interne<br/>(nouveau BL sans prix, rien à encaisser)"]
  I --> OK
  OK --> R["Toutes ses commandes sont internes :<br/>pointage, récapitulatif, relevé valorisé"]
  R --> C["Relevé du mois par restaurant :<br/>HT, TVA par taux, TTC, CSV<br/>→ directeur financier, expert-comptable"]
```

Après le plan, **une commande d'un restaurant maison est interne, sans
exception** : la règle se lit sur la commande. Le barrage ne porte plus la
règle ; il ne sert plus qu'à signaler un oubli.

⚠️ **Passer une commande en interne est sans retour** : aucun geste ne remet
une commande interne au compte. Le geste le dit avant de s'appliquer.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-20)

- **Le marquage** : `account/domain/entities/in-house-payer.ts`
  (`InHousePayer.declare` / `withdraw`) et
  `account/application/commands/set-in-house-payer.handler.ts`. Il ne lit
  aucune commande.
- **Le régime de la commande** : l'offre `in_house`
  (`orders/domain/value-objects/order-offer.ts`, `IN_HOUSE_ORDER_REASON`),
  posée par `OrderDrafting` avant `Order.draft`. Aucune méthode de `Order` ne
  pose une offre après la passation ; la révision refuse de rendre une
  commande gratuite (`order-revision-recording.ts`, l. 104) ; l'équipe ne
  peut pas poser `in_house` à la main (`staffOfferReasonOf`).
- **La valeur gardée** : `offered_total_cents`, `offered_vat_cents`,
  `offered_vat_shares` de `orders`. Toujours présentes sur une commande
  offerte (CHECK `orders_offer_together`). Il n'y a pas de HT par taux
  (`order-offer.ts`, `OrderOfferedValue`) : seulement le HT total, déduit.
- **Ce que la facture et le lot lisent** : les colonnes `billable_*` d'une
  commande soldée (`accounting/infrastructure/billable-order-criterion.ts`),
  pas `total_cents`. Le CHECK `orders_offered_is_free` ne porte que sur
  `total_cents`.
- **La ligne d'encaissement** (`accounting/domain/entities/order-collection.ts`) :
  une commande d'un payeur maison y est `excluded`, raison `in_house_payer`.
  `revalue` refuse un montant nul ; un bon à zéro est `nothing_due`
  (`OrderCollection.nothingDue`).
- **La correction du livré** (`delivery-notes/application/services/delivered-correction-writing.ts`,
  `apply`) : réécrit le BL remis (`note.correctAfterHandover`, nouvelle
  `contentVersion`), le solde (`billing.correctLocked`) et la valeur offerte
  (`offers.revalue`), dans une transaction. Le BL d'une commande offerte ou
  interne reste à zéro (`delivery-notes/domain/services/without-money-value.ts`).
- **Le barrage** : `InHousePayersReader.inHouseAmong`, lu en six endroits —
  `collection-constitution-support.ts` (écarte et nomme),
  `issue-monthly-invoices.handler.ts`, `card-grouped-invoicer.ts`,
  `portfolio-billing-readiness.ts`, `procedure-invoices-step.ts`,
  `closure-board-source.ts` (l. 137-144 : filtre muet).
- **Le pointage des restaurants** : `InHouseOrdersReader.servedBetween`
  (`offer_nature = 'in_house'`), vue `in-house-pointage.view.ts`, qui porte
  déjà la valeur TTC par commande ; onglet « Restaurants » des rattrapages.

## 2. Lot R1 — le relevé valorisé du mois (additif, indépendant)

✅ **Bâti le 2026-12-20, sur dev.** Lecture `InHouseOrdersReader` étendue à la TVA gardée, somme pure `in-house-month-value.ts`, total `monthValue` par restaurant au contrat, carte et export CSV (`in-house-csv.ts`, une colonne Restaurant en tête). Une valeur gardée incohérente refuse la lecture du mois en nommant la commande, plutôt que d’afficher un total faux.

Sur l'onglet « Restaurants » du pointage, déjà rangé par mois et par
restaurant :

- chaque carte de restaurant affiche le total du mois : **HT total, TVA par
  taux, TTC**, sommé sur ses commandes internes non annulées ;
- « Exporter le mois » rend un CSV : une ligne par commande (numéro, jour de
  service, jour de remise, site, HT, TVA par taux, TTC) et une ligne de total
  par restaurant.

`InHouseOrdersReader` rend en plus `offeredVatCents` et `offeredVatShares` ;
le HT et les sommes se calculent dans un service pur du domaine, en centimes
entiers, sans arrondi (les parts sont déjà en centimes). La valeur lue est la
dernière, réévaluée par une correction du livré le cas échéant.

Pas de migration, pas de nouveau droit : la ressource du pointage suffit. Le
récapitulatif envoyé au restaurant reste **sans prix** (décision du
2026-11-26).

## 3. Lot R2 — passer une commande au compte en interne

Un **service applicatif** `OrderInternalization`, derrière la commande
`InternalizeOrderCommand` (ressource `b2b_in_house_payers`, clé
d'intention), qui orchestre trois agrégats **dans une seule unité de
travail** (`UnitOfWork`) :

1. **`Order`** — une méthode qui nomme l'intention, `internalize(value)` : elle
   pose `IN_HOUSE_ORDER_REASON`, garde la valeur courante comme valeur
   offerte et ramène `total_cents` à zéro. Sur une commande **soldée**, elle
   ramène aussi les `billable_*` à zéro, comme la passation d'une commande
   interne les aurait posés ; jamais un état que la passation ne produit pas.
2. **`DeliveryNote`** — sur une commande **remise**, le BL est réécrit par le
   chemin de la correction du livré (`correctAfterHandover`, nouvelle
   `contentVersion`, sans prix). Le récapitulatif déjà émis le voit comme un
   BL révisé et propose « Réémettre ». Sur une commande non remise, rien.
3. **`OrderCollection`** — une transition neuve, `waive()`, de `excluded` ou
   `due` vers `nothing_due`. `revalue` reste tel qu'il est.

Le geste émet `order.internalized` (numéro, valeur gardée, auteur, version du
BL). Il **ne** déclenche **aucun** e-mail au restaurant : ni réédition du BL,
ni avis de commande.

**Il refuse**, chaque fois avec une erreur qui nomme le geste de sortie :

| Cas                                                     | Geste de sortie dit par le refus                           |
| ------------------------------------------------------- | ---------------------------------------------------------- |
| le payeur facturé n'est pas maison au moment du geste   | marquer le restaurant d'abord                              |
| déjà portée par une facture                             | régularisation des comptables, hors du système             |
| réglée ou à régler par carte ou par lien                | aucun : elle a été encaissée                               |
| à régler en boutique (`settlement_venue` non nul)       | aucun : la boutique encaisse                               |
| ligne d'encaissement `batched` ou réglée                | annuler le lot, puis recommencer                           |
| pointée dans une clôture au compte                      | retirer le pointage (`retract-pointage`), puis recommencer |
| une révision, une correction ou une proposition ouverte | la terminer ou la retirer, puis recommencer                |
| annulée, ou déjà offerte                                | aucun                                                      |

Le geste est **sans retour** : il n'y a pas d'`externalize`, et
`staffOfferReasonOf` continue de refuser `in_house` à la main. L'écran le dit
dans la confirmation.

## 4. Lot R3 — le marquage montre ce qui reste

`GET /admin/companies/:companyId/in-house` rend en plus les commandes au
compte non facturées du payeur et des sites qui suivent sa facturation, avec,
pour chacune, la raison d'un éventuel refus de R2.

La carte `in-house-payer-card` les liste et propose « Les passer en interne »
(une par une ou toutes, chacune son intention). Le marquage lui-même **ne
bloque pas** : un restaurant doit pouvoir être marqué le jour où il ouvre.

## 5. Lot R4 — les commandes déjà concernées

Pas de migration de données : les commandes au compte déjà présentes chez des
restaurants marqués passent par le geste de R2, à l'écran. Avant R4, une
lecture de production donne leur nombre et leur état. Celles qui sont déjà
facturées ou prélevées (les deux d'octobre, lot du 14 décembre) restent
telles quelles : leur régularisation est l'affaire des comptables.

## 6. Lot R5 — le barrage devient un signal

Une fois R4 vidé, le barrage n'a plus de cas à porter. Il reste, mais **il ne
cache plus rien** :

- `closure-board-source.ts` cesse de filtrer en silence : la commande reste
  au tableau, marquée « restaurant maison — à passer en interne », et ne part
  pas en facture ;
- la facture mensuelle et la facture carte regroupée nomment les commandes
  écartées dans leur compte rendu ;
- le prélèvement garde son écart nommé `in_house_payer`.

L'option de le retirer des six endroits et de refuser le marquage tant qu'il
reste une commande au compte non facturée est écartée : elle contredit « le
marquage ne bloque pas » (R3). À rouvrir si Hugo préfère une règle
structurelle à un signal.

## 7. Hors du plan

- La refacturation entre sociétés et ses conséquences fiscales (TVA, prix de
  transfert) : directeur financier et expert-comptable.
- Le démarquage : inchangé.
- Renommer l'offre `in_house` : coût hors de proportion (155 fichiers de
  l'API, comptés le 2026-12-20).

## 8. Ordre

R1 seul, tout de suite : il rend service sans toucher à l'argent. Puis R2 et
R3 ensemble — R2 touche l'argent et repasse par `vitruve` sur sa conception
détaillée (§ 9). Puis R4, puis R5.

## 9. Ce que la contradiction a changé, et ce qui reste à vérifier

**Corrigé** (objections de `vitruve`, 2026-12-20) :

- R2 ne pouvait pas se limiter à `total_cents` : les `billable_*` d'une
  commande soldée et la ligne d'encaissement sont désormais traités (§ 3).
- Le BL réécrit sans prix suit le chemin existant de la correction du livré.
- Les refus manquants (boutique, pointage, révision ouverte) sont ajoutés.
- R2 est un service sur trois agrégats, dans une unité de travail.
- Le filtre muet de la clôture est nommé ; R5 n'est pas « à coût nul ».
- Le geste est dit sans retour.
- R1 : pas de branche « valeur non gardée » (impossible en base), pas de HT
  par taux.

**Non vérifié** (à ouvrir avant de bâtir R2) :

- la requête du relevé du restaurant qui affiche « à venir » ;
- le lecteur du récapitulatif des BL (filtre `in_house` supposé) ;
- les quatre lectures du barrage hors clôture et lot : nomment-elles ce
  qu'elles écartent ? ;
- `Order.save` et son mapper : écrivent-ils les colonnes d'offre après la
  passation ? ;
- le nombre réel de commandes concernées en production (R4).
