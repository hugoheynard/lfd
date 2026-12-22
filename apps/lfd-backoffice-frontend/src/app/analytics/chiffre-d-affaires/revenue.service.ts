import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  RevenueBarsView,
  RevenueGrain,
  RevenuePaymentModeGrain,
  RevenuePaymentModesTrendView,
  RevenuePaymentModesView,
  RevenuePeriodKey,
  RevenueReportView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

/** Le chiffre d'affaires — `GET /admin/growth/revenue`, sous `b2b_growth:read`. Transport pur. */
@Injectable({ providedIn: 'root' })
export class RevenueService {
  private readonly http = inject(HttpClient);

  /** `month` (`AAAA-MM`) lit un mois passé entier ; absent, le mois en cours. */
  read(period: RevenuePeriodKey, month: string | null = null): Promise<RevenueReportView> {
    return firstValueFrom(
      this.http.get<RevenueReportView>(`${B2B_API_BASE}/admin/growth/revenue`, {
        params: month === null ? { period } : { period, month },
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

  /** Les comptes pros et leur CA par mode de paiement, sur la période de la page. */
  paymentModes(
    period: RevenuePeriodKey,
    month: string | null = null,
  ): Promise<RevenuePaymentModesView> {
    return firstValueFrom(
      this.http.get<RevenuePaymentModesView>(`${B2B_API_BASE}/admin/growth/revenue/payment-modes`, {
        params: month === null ? { period } : { period, month },
      }),
    );
  }

  paymentModesTrend(grain: RevenuePaymentModeGrain): Promise<RevenuePaymentModesTrendView> {
    return firstValueFrom(
      this.http.get<RevenuePaymentModesTrendView>(
        `${B2B_API_BASE}/admin/growth/revenue/payment-modes/trend`,
        { params: { grain } },
      ),
    );
  }
}
