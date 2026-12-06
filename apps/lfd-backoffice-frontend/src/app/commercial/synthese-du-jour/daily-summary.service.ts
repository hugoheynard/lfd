import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DayOrderMixView,
  NewAccountsReadinessView,
  RegularAbsenteesView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

/** La Synthèse du jour : `GET /admin/daily-summary/*` (droit `b2b_orders`). */
@Injectable({ providedIn: 'root' })
export class DailySummaryService {
  private readonly http = inject(HttpClient);

  /** Les commandes d'une date de service, par point / livraison et clientèle. */
  orderMix(day: string): Promise<DayOrderMixView> {
    const params = new HttpParams().set('date', day);
    return firstValueFrom(
      this.http.get<DayOrderMixView>(`${B2B_API_BASE}/admin/daily-summary/order-mix`, { params }),
    );
  }

  /** Les comptes réguliers sans commande pour `day`, sous le seuil choisi à l'écran. */
  regularAbsentees(
    day: string,
    minDaysPerWeek: number,
    weeks: number,
  ): Promise<RegularAbsenteesView> {
    const params = new HttpParams()
      .set('date', day)
      .set('minDaysPerWeek', minDaysPerWeek)
      .set('weeks', weeks);
    return firstValueFrom(
      this.http.get<RegularAbsenteesView>(`${B2B_API_BASE}/admin/daily-summary/regular-absentees`, {
        params,
      }),
    );
  }

  /** Les comptes entrés aujourd'hui, et ce qui leur manque pour commander demain (`b2b_growth`). */
  newAccounts(): Promise<NewAccountsReadinessView> {
    return firstValueFrom(
      this.http.get<NewAccountsReadinessView>(`${B2B_API_BASE}/admin/daily-summary/new-accounts`),
    );
  }
}
