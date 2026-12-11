import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  RevenueBarsView,
  RevenueGrain,
  RevenuePeriodKey,
  RevenueReportView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

/** Le chiffre d'affaires — `GET /admin/growth/revenue`, sous `b2b_growth:read`. Transport pur. */
@Injectable({ providedIn: 'root' })
export class RevenueService {
  private readonly http = inject(HttpClient);

  read(period: RevenuePeriodKey): Promise<RevenueReportView> {
    return firstValueFrom(
      this.http.get<RevenueReportView>(`${B2B_API_BASE}/admin/growth/revenue`, {
        params: { period },
      }),
    );
  }

  bars(grain: RevenueGrain): Promise<RevenueBarsView> {
    return firstValueFrom(
      this.http.get<RevenueBarsView>(`${B2B_API_BASE}/admin/growth/revenue/bars`, {
        params: { grain },
      }),
    );
  }
}
