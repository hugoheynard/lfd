import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { BillingRhythmsCalendarView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';

/** Le calendrier des rythmes de facturation d'une entité, calculé par le serveur. */
@Injectable({ providedIn: 'root' })
export class BillingRhythmsService {
  private readonly http = inject(HttpClient);

  /** Clôtures, avis et échéances d'un mois (`AAAA-MM`) ; sans lui, le mois en cours. */
  calendar(legalEntityId: string, month: string | null): Promise<BillingRhythmsCalendarView> {
    return firstValueFrom(
      this.http.get<BillingRhythmsCalendarView>(
        `${B2B_API_BASE}/admin/accounting/legal-entities/${encodeURIComponent(legalEntityId)}/billing-modes/calendar`,
        month === null ? {} : { params: { month } },
      ),
    );
  }
}
