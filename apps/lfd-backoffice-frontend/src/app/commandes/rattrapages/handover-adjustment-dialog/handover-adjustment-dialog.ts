import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  ADJUSTMENT_REASON_TEXT_MAX,
  HANDOVER_ADJUSTMENT_REASON_CODES,
  HANDOVER_ADJUSTMENT_REASON_LABELS,
  instantToLocal,
  localToInstant,
  type HandoverAdjustmentReasonCode,
} from '@lfd/contracts';
import { type UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  FoldTimeComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
  type FoldSelectOption,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { receptionSentence } from '../../../comptabilite/handover-adjustment-wording';

/** Ce que le dialogue reçoit : le bon à constater, et l'instant présent pour les tests. */
export interface HandoverAdjustmentDialogData {
  readonly order: UnconfirmedDeliveryView;
  /** L'instant présent — injecté pour que le test ne lise pas le mur. */
  readonly now?: Date;
}

/** L'heure saisie, lue : inconnue, un instant, ou ce qui l'empêche. */
type MomentReading =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'known'; readonly iso: string; readonly day: string }
  | { readonly kind: 'problem'; readonly text: string };

const REASON_OPTIONS: readonly FoldSelectOption<HandoverAdjustmentReasonCode>[] =
  HANDOVER_ADJUSTMENT_REASON_CODES.map((code) => ({
    value: code,
    label: HANDOVER_ADJUSTMENT_REASON_LABELS[code],
  }));

/** Le motif qui exige un texte. */
const OTHER: HandoverAdjustmentReasonCode = 'other';

/**
 * **« Enregistrer le retrait »** d'une commande servie que personne n'a
 * constatée (plan `le-pointage-et-les-rattrapages.md`) : le motif
 * (liste fermée, texte obligatoire pour « Autre »), l'heure si on la connaît
 * — jour et heure de Paris ; vides tous les deux, la commande est reçue le
 * jour prévu, « heure non connue » (décidé par Hugo le 2026-11-30) — et la
 * phrase qui dit le jour de réception et la facture qui en découlent, avant
 * qu'on ne le grave. Une livraison jamais mise sur une tournée s'y enregistre
 * aussi, sous le titre « Enregistrer la livraison ».
 *
 * Le serveur tranche les bornes (ni futur, ni avant la passation, ni une
 * livraison qui a été sur une tournée) ; son refus s'affiche tel quel, le dialogue reste
 * ouvert. La clé d'intention est celle de la commande tant que le geste n'a
 * pas abouti : un double clic n'enregistre pas deux rattrapages.
 */
@Component({
  selector: 'app-handover-adjustment-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
    FoldTimeComponent,
  ],
  templateUrl: './handover-adjustment-dialog.html',
  styleUrl: './handover-adjustment-dialog.scss',
})
export class HandoverAdjustmentDialog implements FoldPanelContent<HandoverAdjustmentDialogData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  readonly data = input.required<HandoverAdjustmentDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  protected readonly reasonOptions = REASON_OPTIONS;
  protected readonly reasonMax = ADJUSTMENT_REASON_TEXT_MAX;

  protected readonly reasonCode = signal<HandoverAdjustmentReasonCode | null>(null);
  protected readonly reason = signal('');
  protected readonly day = signal('');
  protected readonly time = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly now = computed(() => this.data().now ?? new Date());
  protected readonly today = computed(() => instantToLocal(this.now()).day);

  protected readonly subtitle = computed(() => {
    const order = this.data().order;
    const trade = order.companyTradeName.trim();
    return `${order.orderNumber} — ${trade === '' ? order.companyName : trade}`;
  });

  /** Une livraison sans tournée : « livraison » partout où le retrait se dit. */
  protected readonly isDelivery = computed(
    () => this.data().order.fulfillmentMethod === 'delivery',
  );
  protected readonly title = computed(() =>
    this.isDelivery() ? 'Enregistrer la livraison' : 'Enregistrer le retrait',
  );
  protected readonly dayLabel = computed(() =>
    this.isDelivery() ? 'Jour de la livraison' : 'Jour du retrait',
  );

  protected readonly asksText = computed(() => this.reasonCode() === OTHER);
  protected readonly reasonHint = computed(() => {
    const count = `${this.reason().length} / ${this.reasonMax} caractères.`;
    return this.asksText() ? `Obligatoire pour « Autre ». ${count}` : `Facultatif. ${count}`;
  });
  protected readonly reasonTooLong = computed(() => this.reason().length > this.reasonMax);
  private readonly reasonComplete = computed(
    () =>
      this.reasonCode() !== null &&
      !this.reasonTooLong() &&
      (!this.asksText() || this.reason().trim() !== ''),
  );

  /** L'heure saisie : rien, un instant de Paris, ou la phrase qui dit ce qui manque. */
  protected readonly moment = computed<MomentReading>(() => {
    const day = this.day();
    const time = this.time();
    if (day === '' && time === '') {
      return { kind: 'unknown' };
    }
    if (day === '' || time === '') {
      return {
        kind: 'problem',
        text: 'Renseignez le jour et l’heure, ou laissez les deux vides : l’heure sera « non connue ».',
      };
    }
    const instant = localToInstant(day, time);
    if (instant === null) {
      return { kind: 'problem', text: 'Cette heure n’existe pas à Paris ce jour-là.' };
    }
    if (instant.getTime() > this.now().getTime()) {
      return {
        kind: 'problem',
        text: this.isDelivery()
          ? 'L’heure de la livraison ne peut pas être dans le futur.'
          : 'L’heure du retrait ne peut pas être dans le futur.',
      };
    }
    return { kind: 'known', iso: instant.toISOString(), day };
  });

  protected readonly momentProblem = computed(() => {
    const moment = this.moment();
    return moment.kind === 'problem' ? moment.text : null;
  });

  /**
   * Le jour de réception que le geste gravera : celui de l'heure saisie, ou
   * le jour prévu de la commande — jamais après aujourd'hui, comme le serveur.
   */
  protected readonly sentence = computed(() => {
    const moment = this.moment();
    if (moment.kind === 'problem') {
      return null;
    }
    if (moment.kind === 'known') {
      return receptionSentence(moment.day);
    }
    const planned = this.data().order.serviceDay;
    return receptionSentence(planned < this.today() ? planned : this.today());
  });

  protected readonly canSubmit = computed(
    () => this.reasonComplete() && this.moment().kind !== 'problem' && !this.saving(),
  );

  protected async submit(): Promise<void> {
    const reasonCode = this.reasonCode();
    const moment = this.moment();
    if (reasonCode === null || moment.kind === 'problem' || !this.canSubmit()) {
      return;
    }
    const orderId = this.data().order.orderId;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.recordHandover(
        orderId,
        {
          reasonCode,
          reason: this.reason().trim(),
          handedOverAt: moment.kind === 'known' ? moment.iso : null,
        },
        this.intents.keyFor(orderId),
      );
      this.intents.done(orderId);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(
        httpErrorMessage(
          caught,
          this.isDelivery()
            ? "La livraison n'a pas pu être enregistrée."
            : "Le retrait n'a pas pu être enregistré.",
        ),
      );
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }
}
