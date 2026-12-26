# Plan — les cadeaux de commande

> ✅ **En production** (2026-12-25, `be60247378`), aucune offre créée : l'API, la boutique et l'écran
> `/cadeaux-de-commande`. Demande de Hugo : du cidre offert aux 500 premières commandes de galette,
> compté **à la commande** et non sur un stock ; « on fait ça bien, c'est une action
> récurrente ». Premier usage :
> [`plan-galette-des-rois-b2c.md`](../operations-datees/plan-galette-des-rois-b2c.md).

# Partie 1 — en simple

L'équipe crée une **offre cadeau** : quel article, pour qui, sur quelle opération,
pour combien de commandes. Le système compte. La prochaine fois, on en crée une
autre, sans développement.

| Champ              | Pour la galette                         |
| ------------------ | --------------------------------------- |
| Article            | le cidre, l'article normal du catalogue |
| Combien            | **une bouteille par galette**           |
| Seuil              | les 500 premières **commandes**         |
| Maximum de cadeaux | facultatif : aucun pour la galette      |
| Pour qui           | les particuliers, commande en ligne     |
| Sur quoi           | les articles de l'opération galette     |
| Dates              | dès l'ouverture, sans fin               |

**Tant que le seuil n'est pas passé, l'article s'ajoute tout seul à la commande, prix
offert** (Hugo, 2026-12-25). Il n'y a pas de fiche « Cidre offert » : c'est le cidre du
catalogue, et la commande dit combien de bouteilles sont offertes. Il suit la commande
sans process particulier : panier, confirmation, e-mail, fournil, colisage, retrait.

Trois galettes donnent trois cidres offerts, sur une ligne « Cidre × 3 — offert ».

```mermaid
flowchart LR
  P["Panier : 3 galettes"] --> L["+ Cidre × 3, offert"]
  L --> C["Commande passée<br/>il reste 499 commandes"]
  C --> R["Colisage et retrait,<br/>comme une autre ligne"]
  C -.->|"annulée ou jamais payée"| B["La place revient<br/>à la commande suivante"]
```

Le seuil passé, l'offre disparaît de la boutique.

⚠️ **Le seuil compte des commandes, pas des bouteilles** : 500 commandes de deux
galettes font 1 000 bouteilles. L'équipe lit les deux nombres,
et peut poser un **maximum de cadeaux** (réglage facultatif, Hugo, 2026-12-25). Le premier
des deux atteint ferme l'offre.

## Décidé par Hugo (2026-12-25)

- L'article normal, ajouté automatiquement, prix offert ; aucun geste au comptoir.
- Une bouteille offerte **par galette**.
- Proposé, sans objection : une commande annulée rend sa place.

## Ce que l'équipe prépare

Le cidre au catalogue, **masqué aux particuliers** : tant que l'offre est ouverte, un
particulier ne peut pas en acheter dans la boutique en ligne. Les pros et l'équipe ne
sont pas concernés. Le ranger à un poste du fournil qui ne fabrique pas
(« Revente »).

# Partie 2 — technique

## 1. L'existant (ouvert le 2026-12-25)

- **Une promotion ne sait pas le faire** : ses effets baissent un prix ou offrent la
  livraison (`promotions.prisma`). Sa limite d'usage est prévue, pas bâtie.
- 🔴 **Une ligne par article et par commande** : `@@unique([orderId, sku])`. Le colisage
  et la livraison identifient eux aussi par commande et article (`packing.prisma`,
  `delivery.prisma`). Deux lignes de cidre sont exclues.
- `OrderLine` admet un prix de 0 (`ensureQuantityAndPrice`).
- **Une remise de commande ne sait pas dire « N pièces »** : elle est un pourcentage ou
  un montant fixe hors taxe, reconverti en TTC arrondi. À 20 %, un TTC sur six est
  inatteignable. Voie écartée (§ 5).
- Quatre chemins écrivent `cancelled` : abandon, expiration, clôture, annulation.

## 2. Décisions

- **C1 — Un contexte à part, `lafoliecoffee/order-gifts/`**, qui tient les offres et
  leur compte.
- **C2 — L'agrégat `GiftOffer`** : article, seuil en commandes, maximum de cadeaux facultatif, clientèle, opération,
  début, fin facultative, pause, archivage, et la règle de quantité : `per_item` (une
  pièce par article éligible, la galette) ou `per_order` (une par commande). L'article
  et la règle ne changent plus une fois l'offre engagée ; le seuil ne descend pas sous
  l'engagé (409).
- **C3 — Le cadeau est une ligne à 0 €.** `order_lines.gift_offer_id`, identifiant
  opaque sans clé étrangère, facultatif. Une ligne qui le porte a un prix et un total de
  0 (CHECK). Elle n'entre dans aucun calcul d'argent : ni remise, ni TVA, ni port. Un
  manquant ou un avoir y vaut 0, un reliquat la renvoie à 0, le chiffre d'affaires du
  cidre ne bouge pas.
- **C4 — Le compte** est le nombre de commandes non `cancelled` qui portent une ligne de
  cette offre. Une annulation libère donc d'elle-même, quel que
  soit son chemin.
- **C4 bis — Le maximum de cadeaux**, `max_gifts`, facultatif (`NULL` : aucun), compte les
  pièces offertes des mêmes commandes, sous le même verrou. Une commande qui le
  dépasserait reçoit ce qui reste ; s'il ne reste rien, l'offre est épuisée. Une
  modification qui ajoute des galettes est bornée de même. Comme le seuil, il ne descend
  pas sous l'engagé (409).
- **C5 — À la composition**, la ligne s'ajoute **après** les prix, les promotions, les
  minimums, l'heure limite, les opérations datées et la limite aux articles d'une
  opération : ces gardes jugent ce que le client a demandé. Le stock du jour même ne la
  juge pas non plus : pas de galette refusée faute de cidre. **À l'écriture**, dans la
  transaction de la commande, l'offre est verrouillée (`FOR UPDATE`) et recomptée
  **avant** d'écrire. Ordre des verrous : la journée (`holdSupply`), l'offre, le bon de
  fidélité, la commande.
- **C6 — Pas de promesse retirée en silence.** Seuil atteint entre la composition et
  l'écriture : 409 `orders.gift_exhausted`, rien n'est écrit, l'intention Stripe est
  rendue. Le client repasse, sans cadeau. `expectedGiftOfferId`, facultatif, couvre
  l'écart entre l'affichage et la composition.
- **C7 — Ce que paie le client ne bouge pas** : total et TVA par taux identiques avec et
  sans cadeau. Aucun effet sur un seuil, un palier, un minimum ou les points de fidélité.
  Le reçu et la facture disent la ligne offerte, à 0 €
  ([`plan-une-seule-bouteille.md`](plan-une-seule-bouteille.md), U7) ; la facture gagne le
  taux du cadeau, à base 0.
- **C8 — Une modification** met la ligne offerte de côté, révise le reste, puis la
  recalcule : elle suit les galettes, en plus comme en moins, et part avec la dernière.
  Elle n'est ni relue au catalogue ni retarifée. Ce que le client ou l'équipe renvoie
  pour cette ligne est ignoré : les écrans en ligne la renvoient telle quelle. Une
  commande qui n'avait pas de cadeau n'en gagne pas.
- **C9 — Qui compte.** Les passations en ligne de la clientèle de l'offre. Ni la saisie
  de l'équipe, ni les commandes récurrentes, ni les compléments. Un reliquat garde la
  ligne offerte sans prendre une seconde place.
- **C10 — Le droit** : une ressource neuve, `lfc_order_gifts`, accordée à l'écran.

Rien ne change tant qu'aucune offre n'est ouverte.

## 2 bis. Le lot 1, précisément

- **Éligibilité** : offre ouverte à l'instant, clientèle de la commande, au moins un
  article de l'opération (`CatalogOperationsReader`). Une seule offre par commande : la
  plus ancienne ouverte. Aucune déclinaison du produit offert n'y donne droit : acheter un
  cidre n'offre pas de cidre. Une opération dont aucun article ne donne droit au cadeau est
  refusée à la création.
- **L'article offert peut être vendu en ligne, et commandé dans le même panier** : son cadeau se
  range à part de ce que le client paie, à sa valeur du jour de la commande
  ([`plan-une-seule-bouteille.md`](plan-une-seule-bouteille.md)).
- **Port déclaré par la commande** (`OrderGifts`, dans ses ports), implémenté par
  `order-gifts/`, relié par un module global d'`appBootstrap/`.
- **L'article offert** est lu en lecteur d'équipe, puisqu'il est masqué : son nom et sa
  TVA viennent du catalogue. Sa valeur est lue pour l'acheteur, et tue s'il ne peut pas l'acheter. Vendu à la pièce seulement.
- **Lectures** : `GET /shop/gifts` (publique, clientèle `public`) et
  `GET /shop/gifts/mine` rendent les offres encore disponibles. Le nombre restant n'est
  servi qu'à l'équipe. Elles portent le nom et l'image de l'article, que le rayon ne sert pas. Le
  devis montre la ligne offerte.
- **Équipe** (`/admin/gift-offers`) : lister, lire, créer, modifier, suspendre,
  reprendre, archiver ; chaque geste au journal. La lecture porte les commandes
  engagées, payées, restantes, et les bouteilles.
- **Vues de commande** : `gift: true` facultatif sur la ligne.
- 🔴 **Aucune offre ne s'ouvre en production avant le lot 2** : un écran qui ne connaît
  pas le cadeau ne l'annoncerait pas, ni ne dirait qu'il vient de s'épuiser.

## 3. Lots

| Lot | Contenu                                                                    |
| --- | -------------------------------------------------------------------------- |
| 1   | API : offres, ligne offerte, compteur, révision, routes, journal (§ 2 bis) |
| 2   | Boutique : l'offre et la mention « offert » (panier, confirmation, suivi)  |
| 3   | Back-office : créer, suspendre, archiver, suivre                           |

**Preuves attendues** : dix passations simultanées pour une place restante, une seule la
prend ; chacun des quatre chemins d'annulation libère la place ; totaux et ventilation
de TVA identiques avec et sans cadeau, à la passation comme après révision ; trois
galettes donnent trois cidres, ramenées à deux, deux ; un manquant de cidre ne rembourse
rien ; les pièces arrivent au fournil, au colisage et au retrait.

## 4. Risque

Des commandes jamais payées retiennent des places jusqu'à leur expiration. En fin de
seuil, l'offre peut disparaître puis revenir quelques minutes.

Une commande de **pro** abandonnée reste vivante jusqu'à la clôture : une offre ouverte
aux pros garderait sa place jusque-là.

## 5. La voie écartée

Contredite par `vitruve` le 2026-12-25 : l'article à son prix, avec une remise de nature
« gift » qui l'annule. Elle permettait « Cidre × 5, dont 3 offerts », mais perdait un
centime sur certains prix à 20 %, facturait une bouteille offerte partie en reliquat ou
remboursait une bouteille payée sur un manquant, et gonflait le chiffre d'affaires du
cidre. Vendre et offrir du cidre dans une même commande passe par deux déclinaisons
(§ 2 bis, éligibilité).
