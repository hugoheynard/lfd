# Plan — la restauration au compte

> 📐 **Doc-first, 2026-12-17. Rien n'est bâti.** Demandé par Hugo le même jour :
> des plats servis sur place à des pros qui ont un compte, saisis **par l'équipe
> seulement**, avec un **ticket** remis au client, ajoutés à son compte, **sans
> promotion**. Un jour, ces articles seront ouverts à tous en boutique.
>
> **v2, contredite par `vitruve` le 2026-12-17** (3 bloquants, 7 sérieux, tous
> repris ci-dessous). Elle revient sur deux décisions de Hugo :
> « pas de sur place pour les pros » (2026-10-17, `../sites/sites.md`) et « le
> papier tendu au comptoir est sans prix » (2026-11-03,
> `../limites-de-commande/jour-meme-sur-stock.md`, § 8).

# Partie 1 — En simple

Un pro vient manger. Le vendeur ouvre **Comptoir › Nouvelle commande pro**,
choisit le compte, ajoute les plats, « Retrait immédiat », « au compte », puis
« Valider et remettre ». Un **ticket** sort ; le repas part sur la facture du
mois du client.

```mermaid
flowchart LR
  P["Référentiel<br/>audience « Restauration »"] --> C["Comptoir<br/>l'équipe voit les plats"]
  P -. "jamais" .-> B["Boutique"]
  C --> O["Commande sur stock,<br/>au compte, prix de la carte"]
  O --> T["Ticket remis"]
  O --> R["Remise aussitôt, bon de livraison"]
  R --> F["Facture du mois"]
```

| Qui                      | Ce qu'il voit d'un plat                                          |
| ------------------------ | ---------------------------------------------------------------- |
| L'équipe, au comptoir    | le plat, commandable, au prix de la carte                        |
| Un pro ou un particulier | rien en boutique ; le repas sur sa commande, son bon, sa facture |
| Le fournil               | rien : un repas ne se fabrique pas la veille                     |

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-17)

- **Le retrait immédiat** : une commande `shelf` passée par l'équipe, remise
  aussitôt, au compte, absente du fournil et du transport
  ([`../limites-de-commande/jour-meme-sur-stock.md`](../limites-de-commande/jour-meme-sur-stock.md),
  § 2 et § 8). Un point peut vendre sans le stock reçu
  (`counter_stock_settings.immediate_without_stock`) : réglage **du point**,
  pas de l'article.
- **Le précédent** : l'audience `resupply`
  ([`../reassort-boutiques/plan-articles-de-reassort.md`](../reassort-boutiques/plan-articles-de-reassort.md)).
  `servedTo` (`apps/lfd-api/src/lafoliecoffee/catalog/domain/served-to.ts`) la
  refuse à tout acheteur ; six CHECK portent une audience
  (`category`, `product`, `product_variant` au référentiel ; `catalog_categories`,
  `catalog_entries`, `catalog_items` au commerce).
- **L'équipe passe par le catalogue du client** : devis et passation lisent
  `CatalogViewers.forBilling(companyId, …)`
  (`orders/application/services/order-line-pricing.service.ts`, `billingViewer`).
  Un article que le client ne peut pas acheter est donc refusé aussi à l'équipe.
- **Le prix** : quatre étages, puis le plancher (`pricing/domain/resolve-price.ts`).
  Les promotions de ligne entrent à l'étage `promotion` ; celles du panier
  portent un ensemble de SKU non éligibles (`ineligibleSkus`,
  `orders/domain/services/basket-promotion-choice.ts`).
- **La TVA d'un pro** est `catalog_items.vat_rate_percent`, la case **B2B** de
  la famille. La case « Sur place » (`eatIn`) traverse le fil dans
  `public_by_context`, et aucun chemin de commande ne la lit.
- **Les papiers** : la confirmation A4 (`orders/domain/services/order-sheet-pdf.ts`),
  servie au comptoir par `bon.pdf`, et le bon de livraison de transport, sans
  prix. Aucun format ticket.

## 2. Ce qu'on bâtit

### 2.1 L'audience `dining` — « Restauration (équipe seulement) »

Une cinquième audience au référentiel, sur le modèle de `resupply` : `servedTo` la
refuse à tout acheteur, donc la boutique ne la voit pas **par construction**.
Contrairement à `resupply`, elle **se vend** : la fiche exige son prix pro et son
taux B2B avant d'être active, sans quoi elle serait publiée puis « SKU inconnu »
au comptoir.

**Un lecteur à elle**, `counter` (« le comptoir, pour ce compte »), jamais ouvert
dans `staffViewer("pro")`, que lisent aussi promotions, suggestions et gabarits.
Seuls l'emploient : la liste et les prix de la saisie du comptoir, le devis, la
passation, la révision avant remise et le complément d'une commande du comptoir.

🔴 Les prix de la saisie lisent aujourd'hui `RecognisedShelf`, **le rayon en cache
du client lui-même**. Les plats passent par une lecture à part, jamais rangée dans
ce cache. Une e2e le tient : après une saisie au comptoir, le rayon du client ne
contient aucun plat.

**Où elle se vend** : une commande passée par le raccourci « Retrait immédiat »
(`entry_shortcut = immediate_pickup`), et le complément d'une telle commande. La
règle vit dans l'agrégat. « `shelf` saisie par l'équipe » ne suffit pas : le
commercial en passe en livraison, où le taux sur place serait faux.

### 2.2 Hors du stock de la vitrine

Un plat n'est jamais réceptionné : le stock le jugerait à zéro et refuserait la
vente. Activer « vendre sans le stock reçu » débriderait aussi les croissants du
point. Les lignes `dining` sortent donc du jugement du stock **et** de ses
prélèvements. La ligne de commande fige sa marque (`is_dining`), parce que ces
lecteurs ne relisent pas le catalogue.

### 2.3 Le prix de la carte, et la remise au choix

Le prix d'un article `dining` est son prix pro de base : ni règle, ni barème, ni
promotion, ni plancher, ni remise au panier, ni points de fidélité. C'est jugé
dans `LoadedPricer`, qui porte les deux appels à `resolvePrice`, pour que la
grille et la caisse s'accordent ; au panier, la ligne entre dans `ineligibleSkus`.

**La remise générale d'un client, au choix, client par client** (décidé par Hugo
le 2026-12-17). Elle sait déjà porter une ligne par famille
(`GeneralDiscount.rules`). Un plat ne la reçoit **que si une ligne le nomme**, lui
ou sa famille « Restauration » ; le taux de base (« tout sauf ») ne l'atteint
jamais. Sans rien faire, un client paie donc la carte, remise négociée ou pas.

Pas de champ « prix ferme » : l'audience suffit tant que les plats ne sont pas
ouverts. **Le jour où on les ouvre**, changer d'audience réveillerait les
promotions : ce champ se bâtira avant l'ouverture.

Un geste ponctuel passe par la revue du bon livré : il n'existe pas à la saisie.

### 2.4 Le ticket, numérique, en A4

Un PDF A4 sur le dessin de la confirmation de commande, tiré de la commande : le
point et son adresse, la date et l'heure, le numéro, le compte (« principal -
sous-compte »), les plats, le total HT, la TVA par taux, le total TTC, « **Mis au
compte** », le nom du convive et sa signature, « Ce n'est pas une facture ». Les
montants se LISENT sur la commande.

**Signé à l'écran** : le convive donne son nom et signe au doigt sur la tablette
du comptoir. C'est la preuve de remise que le livreur recueille déjà
(`handover/domain/entities/handover-proof.ts`) ; le comptoir ne la demande pas
encore. Le ticket s'affiche, se télécharge, s'imprime au besoin, et le client le
retrouve sur sa commande.

Il **remplace**, pour un repas, le bon sans prix que le comptoir tend (décidé par
Hugo le 2026-12-17, qui revient pour ce cas sur le 2026-11-03). Le bon de
livraison naît quand même : il déclenche la facture.

### 2.5 La TVA et le centime

La famille « Restauration » porte le taux sur place dans sa case B2B ; l'alcool a
sa famille. Le taux est figé sur la ligne et va jusqu'à la facture et Factur-X.

- Un article de boutique mangé sur place (un croissant) garde son taux B2B : il
  lui faut une déclinaison ou une fiche `dining`.
- Un plat vendu un jour sur place **et** à emporter demandera deux taux pour un
  article : un chantier à part.
- **Le calcul est celui de tous les produits** (décidé par Hugo le 2026-12-17) :
  le prix public se fixe en TTC, le prix pro en HT. Un pro étant chiffré en HT
  ligne par ligne, son TTC peut s'écarter d'un centime du prix de la carte ; le
  ticket et la facture disent le même montant.

## 3. Les lots

| Lot | Contenu                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Le commerce comprend `dining` : `servedTo`, le lecteur `counter`, la règle de l'agrégat, la marque de ligne, hors stock, prix de base |
| R2  | Le référentiel l'ouvre : les six CHECK, l'exigence du prix et du taux, les écrans de la fiche                                         |
| R3  | L'écran du comptoir : les plats, leur badge, l'ajout après coup                                                                       |
| R4  | Le ticket, son exemple à la planche, son bouton                                                                                       |

**L'ordre** : R1 en production avant R2. Le commerce lit une audience inconnue
comme `both`.

🔴 **Retour arrière** : dès qu'une fiche `dining` existe, remettre en ligne une
version d'avant R1 la vendrait à tout le monde. Il faut d'abord la désactiver. À
écrire au runbook avec R1.

Avant le premier repas : vérifier que le compte de produit à 10 % existe pour
l'activité de vente, sinon l'export comptable du mois est refusé.

## 4. Ce qui reste à confirmer

- **Necoh** : les taux (plats, boissons, alcool) et les mentions du ticket.
- Les décisions de Hugo du 2026-12-17 : ticket numérique en A4 ; un seul papier,
  avec les prix, signé ; même calcul que les autres produits ; remise négociée au
  choix, client par client.
