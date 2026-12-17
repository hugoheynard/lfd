import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  OrderAdoptionTrendView,
  OrderAdoptionView,
  RevenueGrain,
  RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

/** L'adoption — `GET /admin/growth/order-adoption`, sous `b2b_growth:read`. Transport pur. */
@Injectable({ providedIn: 'root' })
export class OrderAdoptionService {
  private readonly http = inject(HttpClient);

  read(period: RevenuePeriodKey): Promise<OrderAdoptionView> {
    return firstValueFrom(
      this.http.get<OrderAdoptionView>(`${B2B_API_BASE}/admin/growth/order-adoption`, {
        params: { period },
      }),
    );
  }

  trend(grain: RevenueGrain): Promise<OrderAdoptionTrendView> {
    return firstValueFrom(
      this.http.get<OrderAdoptionTrendView>(`${B2B_API_BASE}/admin/growth/order-adoption/trend`, {
        params: { grain },
      }),
    );
  }
}
