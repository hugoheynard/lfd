import { instantToLocal } from "@lfd/contracts";
import { type UsualSuggestionView } from "@lfd/shop-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { LatestSaleReferenceReader } from "../../domain/ports/latest-sale-reference.reader.js";
import { PurchaseHistoryReader } from "../../domain/ports/purchase-history.reader.js";
import { SuggestedArticleReader } from "../../domain/ports/suggested-article.reader.js";
import {
  rankUsuals,
  regroupHistory,
  USUALS_PLACES,
  usualsWindowStart,
  type UsualCandidate,
} from "../../domain/services/usuals.js";
import { RecommendationFilter } from "../services/recommendation-filter.js";
import { ListMyUsualsQuery } from "./list-my-usuals.query.js";
import { CatalogViewers } from "../../../catalog/application/catalog-viewers.service.js";

/** Les habituels ne se lisent que dans la vitrine des pros. */
const USUALS_AUDIENCE = "pro";

/**
 * « Vos habituels » : l'historique de la SOCIÉTÉ sous son mur
 * (`PurchaseHistoryReader`), une déclinaison détachée réunie sous sa
 * référence la plus récente (`regroupHistory`, L7d-bis), classé (`rankUsuals` : trois commandes au moins,
 * rythme hebdomadaire ou fréquence), puis le MÊME filtre que toute
 * suggestion (`RecommendationFilter` : servi au pro, commandable au jour
 * visé, absent du panier), puis la vitrine au prix de la société, puis la
 * place. Sans société, rien : un particulier n'a pas d'habituels avant l'avis
 * du cabinet (lot R3).
 */
@QueryHandler(ListMyUsualsQuery)
export class ListMyUsualsHandler implements IQueryHandler<
  ListMyUsualsQuery,
  readonly UsualSuggestionView[]
> {
  constructor(
    private readonly history: PurchaseHistoryReader,
    private readonly filter: RecommendationFilter,
    private readonly articles: SuggestedArticleReader,
    private readonly clock: Clock,
    private readonly lineage: LatestSaleReferenceReader,
    private readonly viewers: CatalogViewers,
  ) {}

  async execute(query: ListMyUsualsQuery): Promise<readonly UsualSuggestionView[]> {
    const { companyId } = query;
    if (companyId === null) {
      return [];
    }
    const today = instantToLocal(this.clock.now()).day;
    const bought = await this.history.ofCompany({ companyId, since: usualsWindowStart(today) });
    const history = regroupHistory(
      bought,
      await this.lineage.latestOf(bought.map((entry) => entry.sku)),
    );
    const ranked = rankUsuals(history, query.skus);
    if (ranked.length === 0) {
      return [];
    }
    const kept = await this.filter.keep({
      candidates: ranked.map((candidate) => candidate.sku),
      // Le lecteur de la société : un article réservé à un autre compte et
      // réglé « visible, non commandable » reste, verrouillé (S7).
      viewer: await this.viewers.forCompany(companyId, "served_and_locked"),
      inCart: query.skus,
      target: query.target,
    });
    const keptSkus = new Set(kept.map((item) => item.sku));
    return this.placed(
      ranked.filter((candidate) => keptSkus.has(candidate.sku)),
      companyId,
    );
  }

  /** Le rayon d'abord, la place ensuite : un article que la vitrine ne montre pas cède sa place. */
  private async placed(
    candidates: readonly UsualCandidate[],
    companyId: string,
  ): Promise<readonly UsualSuggestionView[]> {
    if (candidates.length === 0) {
      return [];
    }
    const items = await this.articles.articles(
      candidates.map((candidate) => candidate.sku),
      companyId,
      USUALS_AUDIENCE,
    );
    return candidates
      .flatMap(({ sku, reason }): UsualSuggestionView[] => {
        const item = items.get(sku);
        return item === undefined ? [] : [{ sku, item, reason }];
      })
      .slice(0, USUALS_PLACES);
  }
}
