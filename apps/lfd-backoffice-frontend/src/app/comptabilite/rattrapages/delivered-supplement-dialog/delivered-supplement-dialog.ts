import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type {
  DeliveredSupplementPreviewView,
  DeliveredSupplementReasonCode,
  OrderSaleUnit,
  ProposeDeliveredSupplementPayload,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { AdjustmentReasonDraft } from '../../adjustment-reason-draft';
import { PROPOSAL_GESTURE_WORDS } from '../../adjustment-proposal-wording';
import {
  DELIVERED_SUPPLEMENT_REASON_OPTIONS,
  SALE_UNIT_OPTIONS,
} from '../../delivered-adjustment-wording';
import type { DeliveredGestureDialogData } from '../../delivered-gesture';
import { KeyedPreview } from '../../keyed-preview';
import { SupplementPreview } from '../supplement-preview/supplement-preview';

type Possible = Extract<DeliveredSupplementPreviewView, { kind: 'possible' }>;

/**
 * **« Un article en plus »** livré sur un bon remis, jamais saisi (plan
 * `plan-pointage-avant-facture.md`, § 35 révisé par le § 36) : l'article,
 * désigné par sa référence (le contrat ne prend qu'un SKU), son unité et sa
 * quantité, le motif, sa précision, et l'aperçu — le complément au prix de la
 * passation de l'origine, remis le jour de l'origine, sans frais de port —
 * ou le refus tel que le serveur le rédige.
 *
 * L'aperçu se lit à la demande ; une saisie changée le fait disparaître, et
 * une réponse arrivée après un autre changement est jetée. « Proposer »
 * envoie le `seen` de l'aperçu affiché, sous une clé tirée du contenu du
 * geste. Rien n'est écrit ici : une autre personne valide.
 */
@Component({
  selector: 'app-delivered-supplement-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
    SupplementPreview,
  ],
  templateUrl: './delivered-supplement-dialog.html',
  styleUrl: './delivered-supplement-dialog.scss',
})
export class DeliveredSupplementDialog implements FoldPanelContent<DeliveredGestureDialogData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'lg', surface: 'solid' };

  readonly data = input.required<DeliveredGestureDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  protected readonly reasonOptions = DELIVERED_SUPPLEMENT_REASON_OPTIONS;
  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly guard = PROPOSAL_GESTURE_WORDS.supplement.guard;
  protected readonly reason = new AdjustmentReasonDraft<DeliveredSupplementReasonCode>();

  protected readonly sku = signal('');
  protected readonly saleUnit = signal<OrderSaleUnit>('piece');
  protected readonly quantity = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly subtitle = computed(
    () => `${this.data().orderNumber} — ${this.data().payerName}`,
  );
  protected readonly quantityLabel = computed(() =>
    this.saleUnit() === 'weight' ? 'Quantité en plus, en grammes' : 'Quantité en plus',
  );

  /** L'article saisi ; `null` tant qu'il manque la référence ou une quantité positive. */
  private readonly lines = computed(() => {
    const sku = this.sku().trim();
    const quantity = this.quantity();
    return sku === '' || quantity === null || quantity < 1
      ? null
      : [{ sku, quantity, saleUnit: this.saleUnit() }];
  });
  private readonly previewKey = computed(() => {
    const lines = this.lines();
    return lines === null ? null : JSON.stringify(lines);
  });
  protected readonly preview = new KeyedPreview<DeliveredSupplementPreviewView>(this.previewKey);

  protected readonly possible = computed<Possible | null>(() => {
    const view = this.preview.view();
    return view?.kind === 'possible' ? view : null;
  });
  protected readonly refused = computed(() => {
    const view = this.preview.view();
    return view?.kind === 'refused' ? view.message : null;
  });

  protected readonly canPreview = computed(
    () => this.lines() !== null && !this.preview.previewing() && !this.saving(),
  );
  protected readonly canSubmit = computed(
    () =>
      this.possible() !== null &&
      this.reason.complete() &&
      !this.preview.previewing() &&
      !this.saving(),
  );

  protected async readPreview(): Promise<void> {
    const lines = this.lines();
    if (lines === null) {
      return;
    }
    const orderId = this.data().orderId;
    await this.preview.read(
      () => this.api.previewSupplement(orderId, lines),
      'L’aperçu n’a pas pu être lu.',
    );
  }

  /** « Proposer » : le `seen` de l'aperçu affiché, sous la clé de ce geste précis. */
  protected async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const orderId = this.data().orderId;
    const subject = `supplement|${orderId}|${JSON.stringify(payload)}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.proposeSupplement(orderId, payload, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Le complément n’a pas pu être proposé.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  private payload(): ProposeDeliveredSupplementPayload | null {
    const lines = this.lines();
    const view = this.possible();
    const reasonCode = this.reason.code();
    if (lines === null || view === null || reasonCode === null) {
      return null;
    }
    return { lines, reasonCode, reason: this.reason.text().trim(), seen: view.seen };
  }
}
