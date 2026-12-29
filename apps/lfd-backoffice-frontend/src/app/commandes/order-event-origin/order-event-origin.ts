import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AdminOrderEventOriginView } from '@lfd/contracts';
import { FoldCalloutComponent } from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';

/**
 * **« Événement Réveillon · bon BC-2026-0001 · commandé par … »**, sur la fiche
 * d'une commande passée à l'atelier depuis un bon (`AdminOrderView.eventOrigin`).
 * Rien pour une commande ordinaire.
 */
@Component({
  selector: 'app-order-event-origin',
  imports: [FoldCalloutComponent, RouterLink],
  templateUrl: './order-event-origin.html',
})
export class OrderEventOrigin {
  private readonly permissions = inject(PermissionsStore);

  readonly origin = input.required<AdminOrderEventOriginView | null>();

  /** L'événement ne s'ouvre qu'avec son droit ; sans lui, il se nomme. */
  protected readonly canOpen = computed(() => this.permissions.can('events:read'));
  /** Sans organisateur connu, la phrase s'arrête au bon. */
  protected readonly organizer = computed(() => {
    const name = this.origin()?.organizerName ?? null;
    return name === null ? '' : ` · commandé par ${name}`;
  });
}
