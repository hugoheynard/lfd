# Plan — les cadeaux de commande

> 📐 **Doc-first** (2026-12-25), construction commencée puis arrêtée pour cette
> révision. Demande de Hugo : du cidre offert aux 500 premières commandes de galette,
> compté **à la commande** et non sur un stock ; « on fait ça bien, c'est une action
> récurrente ». Premier usage :
> [`plan-galette-des-rois-b2c.md`](../operations-datees/plan-galette-des-rois-b2c.md).

# Partie 1 — en simple

L'équipe crée une **offre cadeau** : quel article, pour qui, sur quelle opération,
pour combien de commandes. Le système compte. La prochaine fois, on en crée une
autre, sans développement.

| Champ    | Pour la galette                         |
| -------- | --------------------------------------- |
| Article  | le cidre, l'article normal du catalogue |
| Combien  | **une bouteille par galette**           |
| Seuil    | les 500 premières **commandes**         |
| Pour qui | les particuliers, commande en ligne     |
| Sur quoi | les articles de l'opération galette     |
| Dates    | dès l'ouverture, sans fin               |

**Tant que le seuil n'est pas passé, l'article s'ajoute tout seul à la commande, prix
offert** (Hugo, 2026-12-25). Il n'y a pas de fiche « Cidre offert » : c'est le cidre du
catalogue, et la commande dit combien de bouteilles sont offertes. Il suit la commande
sans process particulier : panier, confirmation, e-mail, fournil, colisage, retrait.

Trois galettes donnent trois cidres offerts. Un client qui en achète aussi deux lit
**une seule ligne**, « Cidre × 5, dont 3 offerts », et en paie deux.

```mermaid
flowchart LR
  P["Panier : 3 galettes"] --> L["+ 3 cidres<br/>remise « offert » : − 3 cidres"]
  L --> C["Commande passée<br/>il reste 499 commandes"]
  C --> R["Colisage et retrait,<br/>comme une autre ligne"]
  C -.->|"annulée ou jamais payée"| B["La place revient<br/>à la commande suivante"]
```

Le seuil passé, l'offre disparaît de la boutique.

⚠️ **Le seuil compte des commandes, pas des bouteilles** : 500 commandes de deux
galettes font 1 000 bouteilles. L'équipe lit les deux nombres.

## Décidé par Hugo (2026-12-25)

- L'article normal, ajouté automatiquement, prix offert ; aucun geste au comptoir.
- Une bouteille offerte **par galette**.
- Proposé, sans objection : une commande annulée rend sa place.

## Ce que l'équipe prépare

Le cidre au catalogue, avec son prix pour les particuliers : c'est ce prix que la
remise annule. Il peut rester masqué si l'on ne veut pas le vendre. Le ranger à un
poste du fournil qui ne fabrique pas (« Revente »).

# Partie 2 — technique

## 1. L'existant (ouvert le 2026-12-25)

- **Une promotion ne sait pas le faire** : ses effets baissent un prix ou offrent la
  livraison (`promotions.prisma`). Sa limite d'usage est prévue, pas bâtie.
- 🔴 **Une ligne par article et par commande** : `@@unique([orderId, sku])`. Le colisage
  et la livraison identifient eux aussi par commande et article (`packing.prisma`,
  `delivery.prisma`). Deux lignes de cidre sont exclues.
- **Une remise de commande sait déjà ne pas être une promotion** :
  `order_discounts.kind` vaut `promotion` ou `ceiling`, avec ses lignes couvertes, sa
  TVA par taux, sa part sur les bons, et un déclencheur qui tient la somme au centime.
- Quatre chemins écrivent `cancelled` : abandon, expiration, clôture, annulation.

## 2. Décisions

- **C1 — Un contexte à part, `lafoliecoffee/order-gifts/`**, qui tient les offres et
  leur compte.
- **C2 — L'agrégat `GiftOffer`** : article, seuil en commandes, clientèle, opération,
  début, fin facultative, pause, archivage, et la règle de quantité : `per_item` (une
  pièce par article éligible, la galette) ou `per_order` (une par commande). L'article
  et la règle ne changent plus une fois l'offre engagée ; le seuil ne descend pas sous
  l'engagé (409).
- **C3 — Le cadeau est une quantité et une remise.** N pièces de plus sur la ligne de
  l'article (la ligne naît si le client n'en achète pas), et **une** remise
  `kind = gift` portant `gift_offer_id` et `gift_quantity`, qui couvre cette ligne et
  vaut exactement N pièces au prix de la ligne, HT et TTC. Aucun prix n'est faussé.
- **C4 — Le compte** est le nombre de commandes non `cancelled` qui portent une remise
  `gift` non archivée de cette offre. Une annulation libère donc d'elle-même, quel que
  soit son chemin.
- **C5 — À la composition**, une passation en ligne demande l'offre applicable et ajoute
  les pièces et la remise. **À l'écriture**, dans la transaction de la commande, l'offre
  est verrouillée (`FOR UPDATE`) et recomptée **avant** d'écrire. Deux commandes
  simultanées ne prennent pas la 500ᵉ place.
- **C6 — Pas de promesse retirée en silence.** Seuil atteint entre la composition et
  l'écriture : 409 `orders.gift_exhausted`, rien n'est écrit, l'intention Stripe est
  rendue. Le client repasse, sans cadeau. `expectedGiftOfferId`, facultatif, couvre
  l'écart entre l'affichage et la composition.
- **C7 — Ce que paie le client ne bouge pas** : total, TVA par taux et facture nette
  identiques avec et sans cadeau, au centime. La remise s'applique **avant** les autres,
  au prix de la ligne. Le cadeau ne compte ni pour un minimum de commande, ni pour le
  seuil ou l'assiette d'une promotion, ni pour les points de fidélité, ni dans le
  plafond de cinq promotions.
- **C8 — Une modification** garde la place de la commande, et le nombre de pièces
  offertes **suit** ses galettes, en plus comme en moins. Plus aucune galette : la
  remise et les pièces partent. Une commande qui n'avait pas de cadeau n'en gagne pas.
- **C9 — Qui compte.** Les passations en ligne de la clientèle de l'offre. Ni la saisie
  de l'équipe, ni les commandes non surveillées.
- **C10 — Le droit** : une ressource neuve, `lfc_order_gifts`, accordée à l'écran.

Rien ne change tant qu'aucune offre n'est ouverte.

## 2 bis. Le lot 1, précisément

- **Éligibilité** : offre ouverte à l'instant, clientèle de la commande, au moins un
  article de l'opération (`CatalogOperationsReader`). Une seule offre par commande : la
  plus ancienne ouverte. L'article offert ne peut pas être un article de l'opération.
- **Port déclaré par la commande** (`OrderGifts`, dans ses ports), implémenté par
  `order-gifts/`, relié par un module global d'`appBootstrap/`.
- **L'article offert** est lu en lecteur d'équipe, au prix de la clientèle de la
  commande : il peut lui être masqué. Vendu à la pièce seulement. Sans prix, l'offre
  refuse de s'ouvrir.
- **Lectures** : `GET /shop/gifts` (publique, clientèle `public`) et
  `GET /shop/gifts/mine` rendent les offres encore disponibles. Le nombre restant n'est
  servi qu'à l'équipe. Le devis montre les pièces et la remise.
- **Équipe** (`/admin/gift-offers`) : lister, lire, créer, modifier, suspendre,
  reprendre, archiver ; chaque geste au journal. La lecture porte les commandes
  engagées, payées, restantes, et les bouteilles.
- **Vues de commande** : la remise se nomme « Offert : Cidre » ; `giftQuantity`
  facultatif sur la ligne.

## 3. Lots

| Lot | Contenu                                                                    |
| --- | -------------------------------------------------------------------------- |
| 1   | API : offres, remise `gift`, compteur, révision, routes, journal (§ 2 bis) |
| 2   | Boutique, documents et e-mail : l'offre et la mention « offert »           |
| 3   | Back-office : créer, suspendre, archiver, suivre                           |

**Preuves attendues** : dix passations simultanées pour une place restante, une seule la
prend ; chacun des quatre chemins d'annulation libère la place ; totaux et ventilation
de TVA identiques avec et sans cadeau ; trois galettes et deux cidres achetés donnent
cinq cidres et deux payés ; les pièces arrivent au fournil, au colisage et au retrait.

## 4. Risque

Des commandes jamais payées retiennent des places jusqu'à leur expiration. En fin de
seuil, l'offre peut disparaître puis revenir quelques minutes.
