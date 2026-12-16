import { Injectable, inject, signal } from '@angular/core';

import { PermissionsStore } from '../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../comptabilite/accounting-adjustments.service';

/**
 * **Ce qui attend un geste de rattrapage** : les deux comptes des onglets
 * « À constater » et « Rattrapages à valider » de la liste des commandes
 * (`plan-rattrapages-dans-commandes.md`, lot R3).
 *
 * Rien ne part sans `b2b_accounting_adjustments:read` : sans ce droit, les
 * onglets n'existent pas, et leurs comptes non plus. Un échec laisse le compte
 * muet (`null`) : l'onglet ouvert dira le refus lui-même.
 *
 * Fourni par la page, pas à la racine : il naît avec la liste et meurt avec elle.
 */
@Injectable()
export class AdjustmentQueues {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly permissions = inject(PermissionsStore);

  /** Les onglets existent-ils pour cette personne ? */
  readonly visible = this.permissions.can('b2b_accounting_adjustments:read');
  /** « À pointer » lit aussi les entités émettrices et la facture : le droit comptable en plus. */
  readonly closable = this.visible && this.permissions.can('b2b_accounting:read');
  /** Les commandes servies dont personne n'a constaté le retrait ; `null` : inconnu. */
  readonly toConfirm = signal<number | null>(null);
  /** Les propositions qui attendent d'être validées ; `null` : inconnu. */
  readonly toApprove = signal<number | null>(null);

  /** Relit les deux comptes ; ne lit rien sans le droit. */
  async refresh(): Promise<void> {
    if (!this.visible) {
      return;
    }
    await Promise.all([this.countToConfirm(), this.countToApprove()]);
  }

  private async countToConfirm(): Promise<void> {
    try {
      this.toConfirm.set((await this.api.unconfirmedDeliveries()).orders.length);
    } catch {
      this.toConfirm.set(null);
    }
  }

  // « Qui attend » compte celles en cours d'exécution, comme la page de la
  // Comptabilité : une proposition validée dont l'effet n'a pas fini compte encore.
  private async countToApprove(): Promise<void> {
    try {
      const [executing, pending] = await Promise.all([
        this.api.proposals({ status: 'executing', mine: false, page: 1, pageSize: 1 }),
        this.api.proposals({ status: 'pending', mine: false, page: 1, pageSize: 1 }),
      ]);
      this.toApprove.set(executing.total + pending.total);
    } catch {
      this.toApprove.set(null);
    }
  }
}
