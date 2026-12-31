import { computed, inject, signal } from '@angular/core';
import type { CustomerSkuStat } from '@lfd/contracts';
import type { CounterParticularPastOrderView } from '@lfd/backoffice-contracts';

import { CounterParticularsService } from './counter-particulars.service';

/**
 * **Ce que la personne servie a déjà commandé**, pour refaire « la même que mardi ». Un
 * échec n'empêche pas la saisie, mais se dit : une liste vide ferait croire qu'elle n'a
 * jamais rien pris. À créer dans un contexte d'injection.
 */
export class ParticularHistory {
  private readonly api = inject(CounterParticularsService);
  private buyerUserId: string | null = null;

  readonly orders = signal<readonly CounterParticularPastOrderView[]>([]);
  readonly habits = signal<readonly CustomerSkuStat[]>([]);
  readonly unread = signal(false);
  /** La commande passée qu'on relit : ses lignes sont déjà là. */
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(
    () => this.orders().find((order) => order.id === this.selectedId()) ?? null,
  );

  /** Une réponse arrivée après un changement de personne est jetée. */
  async read(buyerUserId: string): Promise<void> {
    this.forget();
    this.buyerUserId = buyerUserId;
    try {
      const [orders, habits] = await Promise.all([
        this.api.pastOrders(buyerUserId),
        this.api.habits(buyerUserId),
      ]);
      if (this.buyerUserId === buyerUserId) {
        this.orders.set(orders);
        this.habits.set(habits);
      }
    } catch {
      if (this.buyerUserId === buyerUserId) {
        this.unread.set(true);
      }
    }
  }

  /** Plus personne à l'écran. */
  forget(): void {
    this.buyerUserId = null;
    this.orders.set([]);
    this.habits.set([]);
    this.selectedId.set(null);
    this.unread.set(false);
  }
}
