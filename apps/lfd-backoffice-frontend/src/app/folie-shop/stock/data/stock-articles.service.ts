import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FolieShopArticleCodeView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE } from '../../data/folie-shop-api';

/** Le plus de codes par appel (`CODES_MAX` du serveur, vérifié le 2026-12-16). */
const CODES_MAX = 200;

/** **Du code à l'article** (`plan-stock.md`, § 6), pour un écran qui scanne hors d'un comptage. */
@Injectable({ providedIn: 'root' })
export class StockArticlesService {
  private readonly http = inject(HttpClient);

  /** Une réponse par code, dans l'ordre ; un code inconnu est dit inconnu. 1 appel par 200 codes. */
  async byCode(codes: readonly string[]): Promise<readonly FolieShopArticleCodeView[]> {
    const batches: (readonly string[])[] = [];
    for (let start = 0; start < codes.length; start += CODES_MAX) {
      batches.push(codes.slice(start, start + CODES_MAX));
    }
    const answers = await Promise.all(
      batches.map((batch) =>
        firstValueFrom(
          this.http.get<readonly FolieShopArticleCodeView[]>(
            `${FOLIE_SHOP_ADMIN_BASE}/stock/articles/by-code`,
            { params: { code: [...batch] } },
          ),
        ),
      ),
    );
    return answers.flat();
  }
}
