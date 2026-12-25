# Plan — les cadeaux de commande

> 📐 **Doc-first, rien n'est bâti** (2026-12-25). Demande de Hugo : une bouteille
> de cidre offerte aux 500 premières commandes de la galette, comptée **à la
> commande** et non sur un stock ; « on fait ça bien, c'est une action récurrente ».
> Premier usage : [`plan-galette-des-rois-b2c.md`](../operations-datees/plan-galette-des-rois-b2c.md).

# Partie 1 — en simple

L'équipe crée une **offre cadeau** : quoi, pour qui, sur quelle opération, combien.
Le système compte. La prochaine fois, on en crée une autre, sans développement.

| Champ     | Pour la galette                            |
| --------- | ------------------------------------------ |
| Cadeau    | une bouteille de cidre                     |
| Quantité  | 500                                        |
| Pour qui  | les particuliers, commande en ligne        |
| Condition | au moins un article de l'opération galette |
| Dates     | dès le 26, sans fin                        |

**Le cadeau est retenu quand la commande est passée, acquis quand elle est payée.**
Le client sait donc avant de payer qu'il l'a. Un paiement abandonné rend la
bouteille au suivant : on en offre 500, pas 500 moins les paniers abandonnés.

```mermaid
stateDiagram-v2
  [*] --> Retenu: commande passée
  Retenu --> Acquis: paiement réussi
  Retenu --> Rendu: paiement abandonné ou expiré
  Acquis --> Remis: retrait au comptoir
  Acquis --> Rendu: commande annulée
  Rendu --> [*]
  Remis --> [*]
```

- **Le client** lit l'offre sur la page et au panier, puis le cadeau sur sa
  confirmation, son e-mail et sa commande. Quand il n'en reste plus, l'offre
  disparaît.
- **Le comptoir** voit « Cadeau : une bouteille de cidre » en ouvrant le retrait, et coche remis ou non remis.
- **L'équipe** suit : retenus, acquis, remis, restants, et le nombre à prévoir par
  point et par jour.

## Ce que Hugo a à décider

1. **Un cadeau par commande** (proposé), ou un par personne ? Par personne se
   contourne avec une autre adresse e-mail.
2. **Une commande annulée rend le cadeau** au suivant (proposé) ?

Le cidre et la licence : en règle (Hugo, 2026-12-25).

# Partie 2 — technique

## 1. L'existant (ouvert le 2026-12-25)

- **Une promotion ne sait pas le faire** : ses effets sont `percent_off`,
  `unit_amount_off`, `fixed_unit_price`, `basket_amount_off`, `free_delivery`
  (`promotions.prisma`). Sa limite d'usage est prévue, pas bâtie.
- La passation écrit la commande dans une transaction (`PlaceShopOrderHandler.persist`),
  après avoir vérifié le total vu par le client (`ensureTotalSeen`).
- Le paiement se franchit une seule fois : `OrderSubjectSettlement.onPaid`, sous le
  verrou de la commande, dans la transaction du webhook, qui publie `order.paid`.
  L'e-mail d'une commande carte part de ce fait (`SendOrderSettledMail`).
- Le comptoir lit la commande par `HandoverSubjectReader`, déclaré par `handover` et
  implémenté par le commerce, sans aucun montant.

## 2. Décisions

- **C1 — Un contexte à part, `lafoliecoffee/order-gifts/`.** Une promotion change un
  prix ; un cadeau n'en change aucun. L'y loger ferait traverser le calcul des prix,
  la mercuriale et la facture à un objet qui vaut zéro.
- **C2 — Deux agrégats.** `GiftOffer` (cadeau, quantité, clientèle, opération, dates, pause, archivage) et `OrderGift` (une
  commande, un état, le nom **figé**). La quantité ne descend pas sous ce qui est
  déjà engagé (409).
- **C3 — Le compte est tenu en base.** Retenir verrouille la ligne de l'offre
  (`FOR UPDATE`), compte les cadeaux non rendus, puis insère, dans la transaction de
  la commande. Deux commandes simultanées ne prennent pas la 500ᵉ bouteille. Un
  index unique partiel tient « un cadeau vivant par offre et par commande ».
- **C4 — Pas de promesse retirée en silence.** Le client renvoie le cadeau qu'il a vu
  (`expectedGiftOfferId`). Épuisé entre-temps : 409 qui le dit, avant tout paiement,
  et il choisit de commander sans. Même principe que le total vu. L'intention
  Stripe déjà créée est rendue, comme sur les autres échecs de `persist`.
- **C5 — Les transitions vivent dans les transactions existantes.** Acquis : dans
  `onPaid`, au franchissement seulement. Une commande sans rien à payer (bon de
  fidélité) l'est à la passation. Rendu : à l'abandon, à l'expiration et à
  l'annulation. Remis : sur le fait du retrait.
- **C6 — Une modification** qui retire le dernier article éligible rend le cadeau.
  Elle n'en donne jamais un neuf.
- **C7 — Ce n'est pas une ligne de commande.** Ni total, ni TVA, ni facture, ni
  production ne bougent. Il s'imprime en mention sur la fiche de retrait.
- **C8 — Le comptoir** le reçoit par `HandoverSubject`, enrichi d'une liste de
  cadeaux sans montant. `handover` ne lit rien du commerce.
- **C9 — Qui compte.** La clientèle de l'offre, en ligne. La saisie de l'équipe n'en
  retient pas dans cette version.
- **C10 — Le droit** : une ressource neuve, `lfc_order_gifts`, accordée à l'écran.

Tables `order_gift_offers` et `order_gifts`, additives. Rien ne change tant
qu'aucune offre n'est ouverte.

## 3. Lots

| Lot | Contenu                                                                         |
| --- | ------------------------------------------------------------------------------- |
| 1   | API : agrégats, tables, retenir, acquérir, rendre, routes et journal            |
| 2   | Boutique et e-mail : offre, panier, refus C4, confirmation, trois langues       |
| 3   | Comptoir : mention au retrait, remis, non remis                                 |
| 4   | Back-office : créer, suspendre, archiver, suivre, prévoir par point et par jour |

**Preuves attendues** : dix passations simultanées pour une bouteille restante, une
seule la prend ; un webhook rejoué n'acquiert pas deux fois ; abandon, expiration et
annulation rendent une seule fois ; les totaux d'une commande avec et sans cadeau
sont identiques.

## 4. Risque

Des commandes jamais payées retiennent des bouteilles jusqu'à leur expiration. En
fin de quota, l'offre peut donc disparaître puis revenir quelques minutes.
