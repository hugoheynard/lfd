# Le chiffrage du staff en mémoire

> ✅ **P0 à P4 bâtis le 2026-12-05.** P0 : 12 devis de modification en 14 jours en production, ~14 lectures du catalogue chacun ; aucun devis du staff (simulateur) sur la période.
>
> 📐 **Plan, 2026-12-05.** Il touche l'argent (le prix servi
> par un devis) : contredit par `vitruve` le 2026-12-05 (aucun bloquant ;
> quatre sérieux, corrigés ci-dessous). Affirmations sur le code
> relues le 2026-12-05 sur `dev` (`cc38b6644`). Doc d'état de la mémoire :
> [`le-catalogue-en-memoire.md`](le-catalogue-en-memoire.md).

# Partie 1 — L'explication simple

Un prix se fabrique avec deux mémoires
([`le-catalogue-en-memoire.md`](le-catalogue-en-memoire.md), « Deux mémoires
pour un prix ») :

- **les règles** (mercuriales, planchers, barèmes, promotions) : leur mémoire
  sert **tout le monde**, staff compris ;
- **le catalogue** (l'article, son prix d'entrée, sa TVA, ce qu'on a le droit
  de vendre) : sa mémoire ne sert **que les chemins qui l'ont demandée**, par
  une portée explicite, `withCatalogueSnapshot`.

Cette portée a été posée sur les devis de la boutique, le rayon, la vitrine,
les suggestions — et, côté staff, sur la seule estimation de la saisie. Les
autres devis du staff n'ont jamais été basculés : **personne ne l'a refusé,
aucun chantier ne l'a fait.** Ils relisent donc le catalogue en base à chaque
calcul, alors que la boutique le lit en une lecture.

```mermaid
flowchart LR
  subgraph IN["dans la portée : le catalogue en mémoire"]
    A["devis de la boutique"]
    B["estimation de la saisie du staff"]
    C["rayon, vitrine, suggestions"]
  end
  subgraph OUT["hors portée : le catalogue relu en base"]
    D["devis du staff, simulateur"]
    E["devis d'une modification"]
    F["devis d'une demande de changement"]
    G["paniers ouverts du staff"]
  end
  subgraph NEVER["hors portée, et c'est voulu"]
    H["passation, modification écrite"]
  end
```

**Le plan** : poser la portée sur les quatre devis du staff qui manquent, ne
rien changer à ce qui écrit, et tenir le nombre de lectures par un budget e2e,
comme la boutique.

**Ce qu'il ne change pas** : la passation et la modification écrite relisent
toujours la base et font foi (§ 2.5 de la doc d'état). Un devis n'écrit rien.

# Partie 2 — Technique

## 1. L'inventaire, relu dans le code

| Chemin                                                                                                          | Route                                                                                                     | Portée aujourd'hui | Ce que fait le plan                 |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------- |
| `orders/application/queries/quote-order.handler.ts`                                                             | `POST /admin/orders/quote` (panier du staff, simulateur de tarification) et `POST /orders/quote` (client) | non                | portée posée (lot P1)               |
| `orders/revision/application/queries/quote-order-revision.handler.ts`                                           | `POST /admin/orders/:id/revisions/quote`, `POST /orders/:id/revisions/quote`                              | non                | portée posée sur le devis seul (P2) |
| `orders/application/queries/quote-order-change-request.handler.ts`                                              | `POST /orders/:id/revisions/change-request-quote`                                                         | non                | portée posée (P2)                   |
| `contact/application/queries/quote-order-change.handler.ts`                                                     | le devis d'une demande de changement, côté staff (`admin-order-change-requests.controller.ts`)            | non                | portée posée (P2)                   |
| `orders/application/queries/list-open-shop-carts.handler.ts`                                                    | `GET /admin/shop-carts`                                                                                   | non                | à trancher (§ 3, lot P3)            |
| `orders/application/services/staff-order-estimation.ts`                                                         | l'estimation de la saisie                                                                                 | **oui**            | rien                                |
| la passation (`place-order.handler.ts`, `staff-order-placement.ts`…), `order-revising.service.ts` côté écriture | —                                                                                                         | non, voulu         | rien                                |

Relevé Sentry du 2026-12-05 (14 h 35 UTC, visite des écrans de commande) :
`GET /admin/shop-carts` lit en direct `catalog_categories`,
`catalog_items`, `catalog_item_reservations`, `catalog_item_overrides`,
environ 8 lectures par appel. Les devis du staff n'ont pas été mesurés
pendant cette visite (aucune saisie faite) : **leur gain se mesure en P0**,
pas ici.

## 2. Pourquoi c'est sûr

- **Un devis n'écrit rien.** La portée ne s'étend jamais à un chemin qui
  écrit : la modification partage `OrderRevising` entre son devis et son
  écriture (« qui disent donc le même montant »), et la portée se pose sur
  le **handler du devis**, pas sur le service. L'écriture continue de relire
  la base.
- **Aucun écart neuf entre le devis et l'écriture.** La mémoire relit ses
  numéros à chaque requête et ne sert un morceau que sous le numéro lu avant
  son chargement : un devis en mémoire voit l'état de la base au début de sa
  requête, comme un devis en base. L'écart qui existe aujourd'hui — un prix
  qui change entre le devis et l'écriture — ne grandit pas.
  - La passation **et la modification écrite** le ferment par `ensureTotalSeen`
    (409 `orders.total_changed`) : `revise-order.handler.ts` l. 110,
    `propose-card-increase.handler.ts` l. 193 (relu le 2026-12-05). Un devis
    calculé sur un état qui vient de changer est refusé à l'écriture, sans
    écriture.
- **Aucune fuite vers une écriture.** `OrderRevising.quote` n'écrit rien ;
  `holdSupply` n'est appelé que par l'écriture (`vitruve`, 2026-12-05).
- **Le devis du contact passe par le bus** vers `QuoteOrderRevisionQuery`
  (`contact/infrastructure/bus-order-change.quoter.ts`) : la portée posée sur
  le devis de modification le couvre, sans la poser une seconde fois.
- **Le regard du staff, et celui du client, sont déjà servis.** L'estimation de la saisie passe un
  `staffViewer` dans la portée depuis le lot M1b ; les réservations de
  l'appelant sont relues en SQL à chaque requête, filtrées par la société
  visée (le mur reste dans la requête). `POST /orders/quote` (le client)
  passe aussi en mémoire, avec les réservations de SA société, comme les
  devis de la boutique.
- **L'arrêt d'urgence couvre tout** : `CATALOGUE_SNAPSHOT_MEMORY=off` fait
  relire la base à chaque chemin de la portée.

## 3. Les paniers ouverts : la portée suffit

`ListOpenShopCartsHandler` nomme les produits par
`ProductCatalogReader.resolveMany`, lié à `CatalogBackedProductCatalog`
(`catalog.module.ts` l. 295), qui appelle `CatalogReader.listByShopSkus` —
lui-même `SnapshotCatalogReader` (l. 288). Poser la portée suffit. Un article
retiré rend `null` en mémoire comme en base : la base filtre déjà
`STILL_SOLD` (`prisma-catalog.reader.ts`). Aucun écart.

## 4. Les lots

| Lot | Contenu                                                                                                                                                                                                                                                                                                                                            |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0  | Mesurer, sur la production, une saisie au simulateur et une modification de commande : lectures par appel de `POST /admin/orders/quote` et de `…/revisions/quote` (Sentry, par table). Sans chiffre, le lot suivant n'a pas de critère de réussite.                                                                                                |
| P1  | `QuoteOrderHandler.execute` dans `withCatalogueSnapshot`. Budget dans `test/catalogue-reads.e2e-spec.ts`, **fixé par la mesure de P0**, pas d'avance : ce handler appelle aussi `shelf.decide` et `cutoffNotice.forDay`, et côté client `guard.roleOf`.                                                                                            |
| P2  | Le devis de modification (`quote-order-revision.handler.ts`, qui couvre aussi le contact) et le devis de demande de changement (`quote-order-change-request.handler.ts`) dans la portée, **handler par handler** ; aucun service partagé ne la pose. Un test prouve que l'écriture s'exécute hors de la portée (`insideCatalogueSnapshot()` faux). |
| P3  | `ListOpenShopCartsHandler.execute` dans la portée (§ 3).                                                                                                                                                                                                                                                                                           |
| P4  | La doc d'état (`le-catalogue-en-memoire.md`, liste des chemins de la portée) et le commentaire de `catalogue-snapshot-scope.ts`, qui énumère les chemins.                                                                                                                                                                                          |

## 5. Ce que le plan ne fait pas

- **La parité des limites d'article et de l'heure limite.** `CatalogOrderLimits`
  lit en Prisma (`catalog.module.ts` l. 281), et `shelf.decide` ou la notice
  de l'heure limite n'ont pas été suivis jusqu'à leur lecteur : à vérifier en
  P1, avant de fixer le budget. Si l'un lit le catalogue autrement en
  mémoire, il reste en base.
- **La porte.** `lint:catalogue-door` ne voit que les lectures directes des
  tables de la mémoire, et sa liste admise couvre « administration ». Une
  porte « tout devis entre dans la portée » demanderait de savoir ce qu'est un
  devis : hors du plan.
