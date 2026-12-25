import type { ShopCatalogueView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CatalogViewers } from "../../../catalog/application/catalog-viewers.service.js";
import { narrowedToOperation } from "../../../catalog/application/narrowed-to-operation.js";
import { RecognisedShelf } from "../../../catalog/application/recognised-shelf.service.js";
import { OrderOpeningReader } from "../../../order-opening/domain/ports/order-opening.reader.js";

/**
 * **La vitrine au prix du client** — le second chemin annoncé par
 * `shop-catalogue.controller.ts`.
 *
 * ## Ce qu'elle répare
 *
 * La boutique est publique par décision : on visite d'abord, on s'identifie pour
 * régler. Sa vitrine et son devis servaient donc le prix CANONIQUE, même à un
 * client reconnu — pendant que la commande, elle, était établie avec son
 * `companyId` et donc à sa mercuriale. Un compte négocié naviguait à 2,13 €,
 * voyait son panier totalisé à 2,13 €, et était débité à 1,60 €. L'écart était
 * en sa faveur, donc personne ne réclamait : rien de ce qu'on lui avait négocié
 * ne lui était montré avant la confirmation.
 *
 * ## Pourquoi ici, dans `orders/`, et pas dans `catalog/`
 *
 * Parce que la question n'est pas « qu'est-ce qui est en vente » mais « qu'est-ce
 * que CE client paierait » — celle à laquelle `quote-order` répond déjà pour un
 * panier. Et parce que le graphe l'impose : `OrdersModule` importe
 * `CatalogModule`, l'inverse serait un cycle.
 *
 * Ce qui est vendable, son rangement ET son prix viennent désormais de
 * `ShopCataloguePricing`, que la route publique appelle à l'identique — seul le
 * `companyId` diffère. Deux implémentations avaient divergé, et c'est ainsi que
 * la promotion publique s'est retrouvée invisible au rayon (R22, 2026-09-09).
 *
 * ## Le mur, et pourquoi il n'y en a pas besoin ici
 *
 * La société n'est **pas un paramètre** : elle vient du contexte de la requête,
 * résolu par le guard depuis les rattachements du demandeur. Il n'y a donc rien
 * à vérifier — et surtout rien à deviner. Sonder la mercuriale d'un concurrent
 * demanderait un identifiant à passer, et il n'y en a pas.
 *
 * C'est la hiérarchie du dépôt appliquée : inexprimable avant refusé. La
 * première version de cette route prenait la société dans l'URL et la
 * confrontait aux rattachements ; ça marchait, et ça laissait exister la
 * question.
 *
 * ## Le coût
 *
 * Depuis C2 (`documentation/caching-usage/le-rayon-en-cache.md`), le
 * rayon passe par le magasin des rayons pro : à chaud, les seules lectures
 * sont celles des droits ; à froid, le calcul ci-dessous.
 *
 * Une résolution pour tout le catalogue, à la quantité **1**, et les matériaux
 * chargés **en un lot** : le coût ne suit pas le nombre d'articles. C'est ce qui
 * rend la route tenable sur une vitrine de quatre-vingt-douze pièces.
 *
 * ⚠️ Elle passait par `OrderLinePricing` jusqu'au 2026-09-09 — c'est-à-dire
 * qu'elle composait un **panier** (acheminement, TVA, totaux) pour n'en garder
 * que des prix unitaires. Un catalogue n'est pas un panier.
 *
 * ⚠️ **La quantité 1, et c'est une limite assumée.** `minQuantity` existe à tous
 * les étages : un palier « à partir de 50 » ne se voit donc pas en vitrine. Le
 * panier, lui, résout à la quantité réelle. C'est la même règle que la route
 * publique, et la raison est écrite au §3 de
 * [`documentation/pricing/boutique-et-panier/architecture-prix-boutique.md`](../../../../../../documentation/pricing/boutique-et-panier/architecture-prix-boutique.md).
 */
export class ReadMyShopCatalogueQuery {
  /** `null` = aucune société résolue : la lecture rend alors le tarif catalogue. */
  constructor(readonly companyId: string | null) {}
}

@QueryHandler(ReadMyShopCatalogueQuery)
export class ReadMyShopCatalogueHandler implements IQueryHandler<
  ReadMyShopCatalogueQuery,
  ShopCatalogueView
> {
  constructor(
    private readonly shelf: RecognisedShelf,
    private readonly opening: OrderOpeningReader,
    private readonly viewers: CatalogViewers,
  ) {}

  async execute(query: ReadMyShopCatalogueQuery): Promise<ShopCatalogueView> {
    // La route reconnue : le `Principal` a été résolu en base (L10), et la
    // société aussi — c'est la clé du magasin des rayons pro (C2). La langue
    // reste le français (lot des langues, 2026-10-18 — seule la vue publique
    // en a reçu une).
    const [view, shownAlone] = await Promise.all([
      this.shelf.read(query.companyId),
      this.shownAlone(),
    ]);
    // Réduit APRÈS le magasin : son entrée sans société sert aussi la saisie
    // d'un particulier par l'équipe, qui garde tout le catalogue.
    return shownAlone !== null && (await this.isServedPublic(query.companyId))
      ? narrowedToOperation(view, shownAlone)
      : view;
  }

  /** L'opération montrée seule aux particuliers, ou `null`. */
  private async shownAlone(): Promise<string | null> {
    return (await this.opening.current()).b2cOperationKey ?? null;
  }

  /** Une société fermée lit elle aussi le rayon public : c'est la fabrique du lecteur qui tranche. */
  private async isServedPublic(companyId: string | null): Promise<boolean> {
    return (await this.viewers.forCompany(companyId)).kind === "public";
  }
}
