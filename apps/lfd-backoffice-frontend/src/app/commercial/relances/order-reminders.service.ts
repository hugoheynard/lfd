import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { OrderRemindersView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

/** Les relances : `GET /admin/order-reminders` (droit `b2b_companies`). */
@Injectable({ providedIn: 'root' })
export class OrderRemindersService {
  private readonly http = inject(HttpClient);

  /** Tous les clients et sous-comptes, et où en est leur commande pour `day`. */
  read(day: string): Promise<OrderRemindersView> {
    const params = new HttpParams().set('date', day);
    return firstValueFrom(
      this.http.get<OrderRemindersView>(`${B2B_API_BASE}/admin/order-reminders`, { params }),
    );
  }
}
