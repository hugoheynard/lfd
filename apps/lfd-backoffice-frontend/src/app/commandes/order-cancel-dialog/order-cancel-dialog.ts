import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelDefaults,
} from 'fold-ng';

/** La borne du motif — celle que le domaine refuse au-delà (`CancellationReason`). */
export const CANCEL_REASON_MAX_LENGTH = 500;

/** La commande qu'on annule, et ce que l'annulation emporte, dans les mots du serveur. */
export interface OrderCancelDialogData {
  readonly orderNumber: string;
  /** Ce que deviendra le bon de fidélité ; `null` sans bon. */
  readonly voucherSentence: string | null;
  /** L'argent rendu sur la carte ; `null` hors commande payée par carte. */
  readonly refundSentence: string | null;
  /** Annule, et rend le refus à afficher ; `null` : c'est fait. */
  readonly cancel: (reason: string) => Promise<string | null>;
}

/**
 * **Confirmer l'annulation d'une commande**, au centre de l'écran (demandé par
 * Hugo le 2026-12-24). Un refus se lit ici et garde le motif saisi.
 *
 * Ni Échap ni un clic à côté ne la ferment : le motif serait perdu, et une
 * annulation en route paraîtrait abandonnée.
 */
@Component({
  selector: 'app-order-cancel-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './order-cancel-dialog.html',
  styleUrl: './order-cancel-dialog.scss',
})
export class OrderCancelDialog {
  static readonly foldPanel: FoldPanelDefaults = {
    side: 'center',
    width: 'md',
    surface: 'solid',
    disableClose: true,
  };

  private readonly ref = inject<FoldPanelRef>(FoldPanelRef);
  readonly data = input.required<OrderCancelDialogData>();

  protected readonly reason = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Une confirmation tentée sans motif — le champ le dit alors. */
  private readonly attempted = signal(false);

  private readonly trimmed = computed(() => this.reason().trim());
  private readonly tooLong = computed(() => this.trimmed().length > CANCEL_REASON_MAX_LENGTH);
  protected readonly hint = computed(() => {
    const limit = `Au plus ${String(CANCEL_REASON_MAX_LENGTH)} caractères.`;
    if (this.attempted() && this.trimmed() === '') {
      return 'Le motif est obligatoire.';
    }
    return this.tooLong() ? limit : `Gardé au journal, jamais montré au client. ${limit}`;
  });

  protected async confirm(): Promise<void> {
    this.attempted.set(true);
    if (this.saving() || this.trimmed() === '' || this.tooLong()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      const refusal = await this.data().cancel(this.trimmed());
      if (refusal === null) {
        this.ref.close();
      } else {
        this.error.set(refusal);
      }
    } finally {
      this.saving.set(false);
    }
  }

  protected keep(): void {
    this.ref.close();
  }
}
