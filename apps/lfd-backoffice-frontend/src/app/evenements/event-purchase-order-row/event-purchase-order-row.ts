import { Component, computed, ElementRef, input, output, viewChild } from '@angular/core';
import type { EventPurchaseOrderView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldDisclosureComponent,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import { linesCountLabel } from '../event-line-draft';
import { EventPurchaseOrderChanges } from '../event-purchase-order-changes/event-purchase-order-changes';
import {
  canBeIssued,
  issueBlocker,
  stateLabel,
  versionLabel,
  type PurchaseOrderRow,
} from '../event-purchase-orders';

const BADGES = {
  none: 'neutral',
  current: 'success',
  late: 'warning',
  cancelled: 'neutral',
} as const;

/**
 * **Le bon d'un fournisseur** : où il en est, ce qui a changé depuis, et ses
 * gestes. Il ne parle pas au serveur : la carte agit et relit.
 */
@Component({
  selector: 'app-event-purchase-order-row',
  imports: [
    EventPurchaseOrderChanges,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDisclosureComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './event-purchase-order-row.html',
  styleUrl: './event-purchase-order-row.scss',
})
export class EventPurchaseOrderRow {
  readonly row = input.required<PurchaseOrderRow>();
  readonly canWrite = input.required<boolean>();
  /** Une raison commune à tous les bons retient l'émission ; la carte la dit. */
  readonly held = input.required<boolean>();
  /** Un geste de la carte est en cours. */
  readonly busy = input.required<boolean>();
  /** Ce bon est en train de partir. */
  readonly issuing = input.required<boolean>();
  /** La commande à l'atelier qui continue si ce bon s'annule ; `null` : aucune. */
  readonly runningOrder = input<string | null>(null);
  readonly issueAsked = output<void>();
  readonly cancelAsked = output<EventPurchaseOrderView>();
  readonly downloadAsked = output<EventPurchaseOrderView>();

  private readonly group = viewChild.required<ElementRef<HTMLElement>>('group');

  protected readonly latest = computed(() => this.row().versions[0] ?? null);
  protected readonly state = computed(() => stateLabel(this.row()));
  protected readonly badge = computed(() => BADGES[this.row().state]);
  protected readonly detail = computed(() => {
    const { lineCount, incomplete, state } = this.row();
    const latest = this.latest();
    return [
      linesCountLabel(lineCount, incomplete.length),
      ...(latest === null ? [] : [latest.number]),
      ...(latest === null || state === 'current' ? [] : [versionLabel(latest)]),
    ].join(' · ');
  });
  protected readonly issuable = computed(() => this.canWrite() && canBeIssued(this.row()));
  protected readonly blocker = computed(() => (this.issuable() ? issueBlocker(this.row()) : null));
  protected readonly issueLabel = computed(() => {
    const { nextVersion } = this.row();
    return nextVersion === 1 ? 'Émettre le bon' : `Émettre la version ${String(nextVersion)}`;
  });
  protected readonly cancelMessage = computed(() => {
    const running = this.runningOrder();
    return running === null
      ? `Annuler ce bon ? Prévenez ${this.row().supplierName} vous-même : l’application n’envoie rien.`
      : `Annuler ce bon ? La commande ${running}, elle, continue : annulez-la sur sa fiche si l’atelier ne doit plus la préparer.`;
  });
  protected readonly versionLabel = versionLabel;

  /** Le bouton cliqué disparaît une fois le geste fait : le clavier reste sur ce fournisseur. */
  focus(): void {
    this.group().nativeElement.focus();
  }
}
