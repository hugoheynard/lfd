# La restauration au compte

> 🟦 Décidé par Hugo le 2026-12-17. Attend le réglage « Équipe seulement »
> ([`plan-qui-peut-commander.md`](../catalogue/plan-qui-peut-commander.md)).

Des pros qui ont un compte viennent manger et veulent mettre le repas au
compte. Les plats sont des **produits normaux**, d'audience pro, au même calcul
de prix que les autres (HT pour le pro). Il n'y a ni audience, ni circuit, ni
ticket à part : le jour où l'offre s'ouvre, on change deux réglages.

**Préparer, une fois** — au back-office, sans code :

1. Une famille « Restauration » au référentiel, avec sa TVA, puis les plats.
2. Au Catalogue publié, chaque plat sur « Équipe seulement », puis validé.
3. La famille exclue de chaque promotion et de chaque remise générale de
   mercuriale qui vise « tout le catalogue ». Une remise négociée sur la
   restauration se donne au contraire en nommant la famille : c'est au choix,
   client par client.

**Servir** : le comptoir saisit une commande pro, retrait immédiat, au compte.
Le ticket est le bon de commande A4 déjà ouvert depuis le comptoir
(`GET /admin/counter/orders/:orderId/bon.pdf`).

## Ce qui reste

- La signature du client à l'écran, sur le bon.
- Un plat n'est jamais reçu en vitrine : le retrait immédiat le refuse, sauf si
  le point accepte la vente sans stock reçu (Réglages › Comptoir).
- Les points de fidélité n'ont pas d'exclusion par famille
  (`order-earning.ts`, vérifié le 2026-12-17).
- **Pour Necoh** : taux de TVA des plats, des boissons et de l'alcool ;
  mentions du ticket ; compte de produit des ventes à 10 %.
