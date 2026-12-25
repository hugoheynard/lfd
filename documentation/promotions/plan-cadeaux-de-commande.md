# Plan — les cadeaux de commande

> 🟦 **Lot 1 bâti (l'API seule), lots 2 à 4 à faire** (2026-12-25). Demande de Hugo : une bouteille
> de cidre offerte aux 500 premières commandes de la galette, comptée **à la
> commande** et non sur un stock ; « on fait ça bien, c'est une action récurrente ».
> Premier usage : [`plan-galette-des-rois-b2c.md`](../operations-datees/plan-galette-des-rois-b2c.md).

# Partie 1 — en simple

L'équipe crée une **offre cadeau** : quel article, pour qui, sur quelle opération,
combien. Le système compte. La prochaine fois, on en crée une autre, sans
développement.

| Champ     | Pour la galette                            |
| --------- | ------------------------------------------ |
| Article   | « Cidre offert », une fiche du catalogue   |
| Quantité  | 500                                        |
| Pour qui  | les particuliers, commande en ligne        |
| Condition | au moins un article de l'opération galette |
| Dates     | dès l'ouverture, sans fin                  |

**Le cadeau est une ligne de la commande, à 0 €, marquée « offert »** (décidé par
Hugo le 2026-12-25 : « pas de process particulier »). Il suit donc la commande tout
seul : panier, confirmation, e-mail, fournil, colisage, fiche de retrait. Le comptoir
ne coche rien.

```mermaid
flowchart LR
  P["Panier avec une galette"] --> L["Ligne « Cidre offert », 0 €"]
  L --> C["Commande passée<br/>il en reste 499"]
  C --> R["Colisage et retrait,<br/>comme une autre ligne"]
  C -.->|"annulée ou jamais payée"| B["La bouteille revient<br/>au client suivant"]
```

Épuisée, l'offre disparaît de la boutique.

## Décidé

- **Un cadeau par commande**, et **une commande annulée rend le sien** (proposé à
  Hugo le 2026-12-25, sans objection).
- **Aucun geste au comptoir** (Hugo, même jour). Le cidre et la licence : en règle.

## Ce que l'équipe prépare

Une fiche **« Cidre offert »** au référentiel, réglée **« Équipe seulement »** dans le
Catalogue publié : elle n'est jamais vendue en ligne, et l'offre refuse un autre
réglage. Un cidre à vendre a sa propre fiche. Ranger l'article à un poste du fournil
qui ne fabrique pas (« Revente »).

# Partie 2 — technique

## 1. L'existant (ouvert le 2026-12-25)

- **Une promotion ne sait pas le faire** : ses effets baissent un prix ou offrent la
  livraison (`promotions.prisma`). Sa limite d'usage est prévue, pas bâtie.
- `OrderLine` admet un prix de 0 (`ensureQuantityAndPrice`).
- 🔴 **Une ligne par article et par commande** : `@@unique([orderId, sku])`, et la
  révision range les lignes par SKU. Un cadeau du même SKU qu'un article acheté est
  donc impossible : l'article d'une offre n'est jamais vendu en ligne.
- Quatre chemins écrivent `cancelled` : abandon, expiration, clôture, annulation.

## 2. Décisions

- **C1 — Un contexte à part, `lafoliecoffee/order-gifts/`**, qui tient les offres. Une
  promotion change un prix ; un cadeau ajoute une ligne.
- **C2 — L'agrégat `GiftOffer`** : article, quantité, clientèle, opération
  facultative, début, fin facultative, pause, archivage. L'article ne change plus une
  fois l'offre engagée ; la quantité ne descend pas sous l'engagé (409).
- **C3 — La ligne EST le cadeau.** `order_lines.gift_offer_id`, facultatif, sans autre
  table. Une ligne qui le porte vaut 0 € et une pièce (CHECK).
- **C4 — Le compte** est le nombre de lignes de cette offre dont la commande n'est pas
  `cancelled`. Une annulation libère donc d'elle-même, quel que soit son chemin.
- **C5 — À la composition**, une passation en ligne demande l'offre applicable et
  ajoute la ligne avant les totaux. **À l'écriture**, dans la transaction de la
  commande, l'offre est verrouillée (`FOR UPDATE`) et recomptée **avant** d'écrire la
  ligne. Deux commandes simultanées ne prennent pas la 500ᵉ bouteille.
- **C6 — Pas de promesse retirée en silence.** Épuisée entre la composition et
  l'écriture : 409 `orders.gift_exhausted`, rien n'est écrit, l'intention Stripe est
  rendue. Le client repasse, sans cadeau. `expectedGiftOfferId`, facultatif, couvre
  l'épuisement entre l'affichage et la composition.
- **C7 — L'argent ne bouge pas.** Total, TVA et facture d'une commande sont identiques
  avec et sans la ligne ; aucun taux à 0 € ne s'ajoute à la ventilation. Le cadeau ne
  compte ni pour un minimum de commande, ni pour une promotion.
- **C8 — Une modification** garde la ligne telle quelle. Elle part si le dernier
  article éligible part, et n'apparaît jamais sur une commande qui n'en avait pas. Le
  client ne peut ni la retirer ni en changer la quantité.
- **C9 — Qui compte.** Les passations en ligne de la clientèle de l'offre. Ni la saisie
  de l'équipe, ni les commandes non surveillées.
- **C10 — Le droit** : une ressource neuve, `lfc_order_gifts`, accordée à l'écran.

Rien ne change tant qu'aucune offre n'est ouverte.

## 2 bis. Le lot 1, précisément

- **Éligibilité** : offre ouverte à l'instant, clientèle de la commande, et au moins un
  article de l'opération (`CatalogOperationsReader`) quand l'offre en nomme une. Une
  seule par commande : la plus ancienne ouverte.
- **Port déclaré par la commande** (`OrderGifts`, dans ses ports), implémenté par
  `order-gifts/`, relié par un module global d'`appBootstrap/`.
- **Nom, TVA et poste de la ligne** viennent du catalogue, lus en lecteur d'équipe : le
  rayon d'un client ne porte pas un article « Équipe seulement ».
- **Lectures** : `GET /shop/gifts` (publique, clientèle `public`) et
  `GET /shop/gifts/mine` rendent les offres encore disponibles : identifiant, nom,
  articles éligibles. Le nombre restant n'est servi qu'à l'équipe. Le devis montre la
  ligne offerte.
- **Équipe** (`/admin/gift-offers`) : lister, lire, créer, modifier, suspendre,
  reprendre, archiver ; chaque geste au journal. La lecture porte engagés, payés,
  restants.
- **Vues de commande** : `gift: true` facultatif sur la ligne.

## 3. Lots

| Lot | Contenu                                                                    |
| --- | -------------------------------------------------------------------------- |
| 1   | API : offres, ligne offerte, compteur, révision, routes, journal (§ 2 bis) |
| 2   | Boutique, documents et e-mail : l'offre et la mention « offert »           |
| 3   | Back-office : créer, suspendre, archiver, suivre                           |

**Preuves attendues** : dix passations simultanées pour une bouteille restante, une
seule la prend ; chacun des quatre chemins d'annulation libère la bouteille ; totaux
et ventilation de TVA identiques avec et sans cadeau ; la ligne arrive au fournil, au
colisage et au retrait.

## 4. Risque

Des commandes jamais payées retiennent des bouteilles jusqu'à leur expiration. En fin
de quota, l'offre peut disparaître puis revenir quelques minutes.
