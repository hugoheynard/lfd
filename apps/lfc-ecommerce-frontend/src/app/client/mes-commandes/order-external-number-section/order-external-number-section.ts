import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FoldButtonComponent, FoldPanelHostService } from 'fold-ng';

import { ClientExternalOrderNumber } from '../../cart/external-order-number.service';
import { ClientContext } from '../../client-context.service';
import { ClientCopyService } from '../../copy/client-copy.service';
import { ExternalOrderNumberDialog } from '../external-order-number-dialog/external-order-number-dialog';
import type { HistoryOrder } from '../order-rows';

/** Ce que la section lit de la commande. */
export type ExternalOrderNumberRow = Pick<
  HistoryOrder,
  'id' | 'reference' | 'status' | 'site' | 'externalOrderNumber'
>;

/**
 * **Ajouter ou corriger sa référence de commande**, dans le tiroir d'une
 * commande de « Mes commandes » (`reference-de-commande-du-client.md`, § 3).
 *
 * Le bouton ne se propose que là où le serveur peut l'accepter : une commande
 * de la société affichée (pas celle d'un de ses sites, dont la personne n'est
 * peut-être pas membre), non annulée, qui porte déjà une référence ou dont la
 * société en donne. Une commande que la comptabilité a prise ne le propose
 * plus, dès que le serveur l'a dit. Après une correction, l'hôte relit la
 * liste.
 */
@Component({
  selector: 'app-order-external-number-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent],
  templateUrl: './order-external-number-section.html',
})
export class OrderExternalNumberSection {
  readonly order = input.required<ExternalOrderNumberRow>();

  /** La référence a changé : l'hôte relit la liste. */
  readonly corrected = output<void>();

  protected readonly t = inject(ClientCopyService).t;
  private readonly setting = inject(ClientExternalOrderNumber);
  private readonly panels = inject(FoldPanelHostService);

  /** Le serveur a dit la référence figée : plus rien ne se propose. */
  private readonly frozen = signal(false);

  protected readonly offered = computed(() => {
    const order = this.order();
    return (
      !this.frozen() &&
      order.status !== 'cancelled' &&
      order.site === null &&
      (order.externalOrderNumber !== undefined || this.setting.accepted())
    );
  });

  protected readonly label = computed(() =>
    this.order().externalOrderNumber === undefined
      ? this.t().orders.externalOrderNumberAdd
      : this.t().orders.externalOrderNumberChange,
  );

  constructor() {
    const context = inject(ClientContext);
    effect(() => {
      context.prefix();
      untracked(() => {
        this.setting.ensure();
      });
    });
  }

  protected open(): void {
    const order = this.order();
    void ExternalOrderNumberDialog.open(this.panels, {
      orderId: order.id,
      reference: order.reference,
      current: order.externalOrderNumber,
      accepted: this.setting.accepted(),
    }).closed.then((result) => {
      if (result === 'frozen') {
        this.frozen.set(true);
      } else if (result === 'saved') {
        this.corrected.emit();
      }
    });
  }
}
