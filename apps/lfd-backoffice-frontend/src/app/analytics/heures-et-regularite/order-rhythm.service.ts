import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { OrderRhythmView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';
import type { OrderRhythmFilters } from './order-rhythm-format';

/** `GET /admin/growth/order-rhythm`, sous `b2b_growth:read`. Transport pur. */
@Injectable({ providedIn: 'root' })
export class OrderRhythmService {
  private readonly http = inject(HttpClient);

  read({ period, source, activity }: OrderRhythmFilters): Promise<OrderRhythmView> {
    let params = new HttpParams().set('period', period).set('source', source);
    if (activity !== null) params = params.set(activity.kind, activity.key);
    return firstValueFrom(
      this.http.get<OrderRhythmView>(`${B2B_API_BASE}/admin/growth/order-rhythm`, { params }),
    );
  }
}
