import {
  DefaultsCatalog,
  InMemoryCatalogOperations,
} from "../../../catalog/application/__tests__/sale-operations-doubles.js";
import type { SellableOperation } from "../../../catalog/domain/ports/catalog-operations.reader.js";
import type { ResolvedCatalogItem } from "../../../catalog/domain/ports/catalog.reader.js";
import { SameDayArticles } from "../same-day-articles.service.js";

/** Le service réel, sur un catalogue et des opérations en mémoire — vides par défaut. */
export function sameDayArticlesOver(
  operations: readonly SellableOperation[] = [],
  items: readonly ResolvedCatalogItem[] = [],
): SameDayArticles {
  return new SameDayArticles(new InMemoryCatalogOperations(operations), new DefaultsCatalog(items));
}
