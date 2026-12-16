import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopArticleCodeView,
  FolieShopArticlePrintLabelView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE } from '../../data/folie-shop-api';

/** Le plus de codes, ou de SKU, par appel (`CODES_MAX` du serveur, vérifié le 2026-12-16). */
const CODES_MAX = 200;

/** **Du code à l'article, et de l'article à son étiquette** (`plan-stock.md`, § 6), hors d'un comptage. */
@Injectable({ providedIn: 'root' })
export class StockArticlesService {
  private readonly http = inject(HttpClient);

  /** Une réponse par code, dans l'ordre ; un code inconnu est dit inconnu. 1 appel par 200 codes. */
  byCode(codes: readonly string[]): Promise<readonly FolieShopArticleCodeView[]> {
    return this.byBatch<FolieShopArticleCodeView>('by-code', 'code', codes);
  }

  /** Ce que porte l'étiquette de chaque SKU, dans l'ordre ; un inconnu a `article` à `null`. 1 appel par 200 SKU. */
  labels(skus: readonly string[]): Promise<readonly FolieShopArticlePrintLabelView[]> {
    return this.byBatch<FolieShopArticlePrintLabelView>('labels', 'sku', skus);
  }

  private async byBatch<T>(
    path: string,
    param: string,
    values: readonly string[],
  ): Promise<readonly T[]> {
    const batches: (readonly string[])[] = [];
    for (let start = 0; start < values.length; start += CODES_MAX) {
      batches.push(values.slice(start, start + CODES_MAX));
    }
    const answers = await Promise.all(
      batches.map((batch) =>
        firstValueFrom(
          this.http.get<readonly T[]>(`${FOLIE_SHOP_ADMIN_BASE}/stock/articles/${path}`, {
            params: { [param]: [...batch] },
          }),
        ),
      ),
    );
    return answers.flat();
  }
}
