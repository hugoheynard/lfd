import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { EventSupplyDraftView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';

/**
 * **Ce qui préremplit une commande à l'atelier**, lu sur le bon figé d'un
 * événement (`documentation/evenements/plan-bons-de-commande.md`, § 5). La
 * passation et son estimation restent celles du comptoir.
 */
@Injectable({ providedIn: 'root' })
export class EventSupplyService {
  private readonly http = inject(HttpClient);

  draft(eventId: string, purchaseOrderId: string): Promise<EventSupplyDraftView> {
    return firstValueFrom(
      this.http.get<EventSupplyDraftView>(
        `${B2B_API_BASE}/admin/events/${encodeURIComponent(eventId)}/purchase-orders/${encodeURIComponent(purchaseOrderId)}/supply`,
      ),
    );
  }
}
