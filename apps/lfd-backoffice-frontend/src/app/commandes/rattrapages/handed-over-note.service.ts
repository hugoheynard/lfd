import { inject, Injectable } from '@angular/core';
import { linesWithGiftsOf } from '@lfd/b2b-ui/order';

import { DeliveryNotesService } from '../delivery-notes.service';
import { AdminOrdersService } from '../orders.service';
import { handedOverNoteOf, type HandedOverNote } from './handed-over-note';

/**
 * **Le bon remis d'une commande, article par article**, pour les dialogues
 * « Corriger le livré » et « Un article remplacé » : la commande
 * (`GET admin/orders/:id`) et ses bons (`GET admin/orders/:id/delivery-notes`),
 * lus ensemble. Les deux routes sont celles de la fiche commande, sous
 * `b2b_orders:read` : les routes des rattrapages ne servent pas les lignes
 * d'une commande.
 */
@Injectable({ providedIn: 'root' })
export class HandedOverNoteService {
  private readonly orders = inject(AdminOrdersService);
  private readonly notes = inject(DeliveryNotesService);

  async read(orderId: string): Promise<HandedOverNote> {
    const [order, notes] = await Promise.all([
      this.orders.byId(orderId),
      this.notes.ofOrder(orderId),
    ]);
    return handedOverNoteOf(linesWithGiftsOf(order), notes);
  }
}
