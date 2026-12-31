import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { OrderCutoffWaiversService } from '../../order-cutoff-waivers.service';

/** Un motif réel, comme le serveur l'exige. « ok » n'explique rien. */
const MIN_REASON_LENGTH = 5;

/**
 * **L'heure limite est passée, mais rattrapable** : accorder une dérogation, ou choisir une
 * autre date. La saisie reste à l'écran : le client est en ligne.
 *
 * Accorder ne passe pas la commande. La dérogation ouvre la surtaxe de retard, et une
 * commande ne naît jamais à un montant qu'on n'a pas vu : la page remontre le total, et le
 * commercial valide.
 */
@Component({
  selector: 'app-late-order',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent],
  templateUrl: './late-order.html',
  styleUrl: './late-order.scss',
})
export class LateOrder {
  private readonly waivers = inject(OrderCutoffWaiversService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);

  readonly companyId = input.required<string>();
  /** La journée demandée, `YYYY-MM-DD`. */
  readonly serviceDay = input.required<string>();
  readonly granted = output();
  readonly dismissed = output();

  protected readonly reason = signal('');
  protected readonly granting = signal(false);
  /** Déroger est un droit distinct de celui de saisir : sans lui, on dit à qui s'adresser. */
  protected readonly canWaive = computed(() => this.permissions.can('b2b_order_waivers:write'));
  protected readonly ready = computed(
    () => this.reason().trim().length >= MIN_REASON_LENGTH && !this.granting(),
  );

  protected async grant(): Promise<void> {
    if (!this.ready()) {
      return;
    }
    this.granting.set(true);
    try {
      await this.waivers.grant({
        companyId: this.companyId(),
        fulfillmentDate: this.serviceDay(),
        reason: this.reason().trim(),
      });
      this.granted.emit();
    } catch (error) {
      this.notify.error(error, "La dérogation n'a pas pu être accordée.");
    } finally {
      this.granting.set(false);
    }
  }
}
