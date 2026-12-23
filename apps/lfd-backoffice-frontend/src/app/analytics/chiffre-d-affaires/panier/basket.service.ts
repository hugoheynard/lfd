import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BasketClientele,
  BasketGrain,
  BasketReportView,
  BasketTrendView,
  RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../../api/api-config';

/** Le panier moyen — `GET /admin/growth/revenue/basket`, sous `b2b_growth:read`. Transport pur. */
@Injectable({ providedIn: 'root' })
export class BasketService {
  private readonly http = inject(HttpClient);

  report(
    period: RevenuePeriodKey,
    month: string | null,
    clientele: BasketClientele | null,
  ): Promise<BasketReportView> {
    return firstValueFrom(
      this.http.get<BasketReportView>(`${B2B_API_BASE}/admin/growth/revenue/basket`, {
        params: {
          period,
          ...(month === null ? {} : { month }),
          ...(clientele === null ? {} : { clientele }),
        },
      }),
    );
  }

  trend(grain: BasketGrain, clientele: BasketClientele | null): Promise<BasketTrendView> {
    return firstValueFrom(
      this.http.get<BasketTrendView>(`${B2B_API_BASE}/admin/growth/revenue/basket/trend`, {
        params: { grain, ...(clientele === null ? {} : { clientele }) },
      }),
    );
  }
}
