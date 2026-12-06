import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  ADJUSTMENT_REASON_TEXT_MAX,
  HANDOVER_ADJUSTMENT_REASON_CODES,
  HANDOVER_ADJUSTMENT_REASON_LABELS,
  instantToLocal,
  localToInstant,
  type HandoverAdjustmentReasonCode,
  type OpenStopView,
  type ResolveStopAdjustmentPayload,
  type StopAdjustmentOutcome,
} from '@lfd/contracts';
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

import { roundLabel } from '../../../livraison/delivery-rounds';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import {
  offeredStopOutcomes,
  parisMomentLabel,
  receptionSentence,
  STOP_OUTCOME_LABELS,
  stopOutcomeSentence,
  undatedHandoverSentence,
} from '../../../comptabilite/handover-adjustment-wording';
import { day as shortDay } from '../../../comptabilite/invoice-dossier-format';

/** Ce que le dialogue reçoit : l'arrêt resté ouvert, et l'instant présent pour les tests. */
export interface StopAdjustmentDialogData {
  readonly stop: OpenStopView;
  /** L'instant présent — injecté pour que le test ne lise pas le mur. */
  readonly now?: Date;
}

/** L'heure saisie d'une remise, lue : inconnue, un instant, ou ce qui l'empêche. */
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

/** La seule issue qui admet une heure. */
const HANDED_OVER: StopAdjustmentOutcome = 'handed_over';

/**
 * **« Constater l'arrêt »** resté ouvert d'une tournée partie (plan
 * `le-pointage-et-les-rattrapages.md` B2, § 19 « P4, précisé ») :
 * l'issue — seulement celles qui disent vrai de la commande —, le motif
 * (liste fermée, texte obligatoire pour « Autre »), et pour une remise
 * seulement l'heure si on la connaît, bornée par le départ de la tournée et
 * maintenant. Sans heure, la remise est datée du départ. La phrase dit, avant
 * d'enregistrer, ce que l'issue fera.
 *
 * Le serveur tranche (arrêt déjà clos, commande qui a changé d'état depuis la
 * lecture…) ; son refus s'affiche tel quel, le dialogue reste ouvert. La clé
 * d'intention est celle de l'arrêt tant que le geste n'a pas abouti : un
 * double clic ne constate pas deux fois.
 */
@Component({
  selector: 'app-stop-adjustment-dialog',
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
  templateUrl: './stop-adjustment-dialog.html',
  styleUrl: './stop-adjustment-dialog.scss',
})
export class StopAdjustmentDialog implements FoldPanelContent<StopAdjustmentDialogData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  readonly data = input.required<StopAdjustmentDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  protected readonly reasonOptions = REASON_OPTIONS;
  protected readonly reasonMax = ADJUSTMENT_REASON_TEXT_MAX;

  /** Les issues que la commande admet ; une seule se propose d'office. */
  protected readonly outcomeOptions = computed<readonly FoldSelectOption<StopAdjustmentOutcome>[]>(
    () =>
      offeredStopOutcomes(this.data().stop.orderState).map((outcome) => ({
        value: outcome,
        label: STOP_OUTCOME_LABELS[outcome],
      })),
  );
  private readonly chosenOutcome = signal<StopAdjustmentOutcome | null>(null);
  protected readonly outcome = computed<StopAdjustmentOutcome | null>(() => {
    const offered = this.outcomeOptions();
    const only = offered.length === 1 ? offered[0] : undefined;
    return only === undefined ? this.chosenOutcome() : only.value;
  });

  /** Une seule issue possible : la liste la montre, figée, et dit pourquoi. */
  protected readonly outcomeFixed = computed(() => this.outcomeOptions().length === 1);
  protected readonly outcomeHint = computed(() => {
    switch (this.data().stop.orderState) {
      case 'handed_over':
        return 'La commande est déjà retirée : l’arrêt ne peut que se fermer.';
      case 'cancelled':
        return 'La commande est annulée : l’arrêt ne peut que se fermer.';
      case 'open':
        return 'Ce qui est réellement arrivé à la commande de cet arrêt.';
    }
  });

  protected readonly reasonCode = signal<HandoverAdjustmentReasonCode | null>(null);
  protected readonly reason = signal('');
  protected readonly day = signal('');
  protected readonly time = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly now = computed(() => this.data().now ?? new Date());
  protected readonly today = computed(() => instantToLocal(this.now()).day);
  protected readonly departureDay = computed(
    () => instantToLocal(new Date(this.data().stop.departedAt)).day,
  );

  protected readonly subtitle = computed(() => {
    const stop = this.data().stop;
    const order = stop.orderNumber === '' ? 'Commande sans numéro' : stop.orderNumber;
    const customer = stop.customerLabel === '' ? '' : ` — ${stop.customerLabel}`;
    return `${order}${customer} · ${roundLabel(stop)}, ${shortDay(stop.serviceDay)}`;
  });

  protected readonly asksTime = computed(() => this.outcome() === HANDED_OVER);
  protected readonly momentHint = computed(
    () =>
      `Heure de Paris, entre le départ de la tournée (le ${parisMomentLabel(this.data().stop.departedAt)}) ` +
      'et maintenant. Vide avec l’heure : remise datée du départ, « heure non connue ».',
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

  /** L'heure saisie d'une remise : rien, un instant de Paris, ou ce qui manque. */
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
    const departedAt = this.data().stop.departedAt;
    if (instant.getTime() < new Date(departedAt).getTime()) {
      return {
        kind: 'problem',
        text: `La remise ne peut pas précéder le départ de la tournée (le ${parisMomentLabel(departedAt)}).`,
      };
    }
    if (instant.getTime() > this.now().getTime()) {
      return { kind: 'problem', text: 'L’heure de la remise ne peut pas être dans le futur.' };
    }
    return { kind: 'known', iso: instant.toISOString(), day };
  });

  protected readonly momentProblem = computed(() => {
    const moment = this.moment();
    return this.asksTime() && moment.kind === 'problem' ? moment.text : null;
  });

  /** Ce que l'issue fera, dit avant d'enregistrer ; rien tant qu'aucune issue n'est choisie. */
  protected readonly sentence = computed(() => {
    const outcome = this.outcome();
    if (outcome === null) {
      return null;
    }
    if (outcome !== 'handed_over') {
      return stopOutcomeSentence(outcome);
    }
    const moment = this.moment();
    switch (moment.kind) {
      case 'problem':
        return null;
      case 'known':
        return receptionSentence(moment.day);
      case 'unknown':
        return undatedHandoverSentence(this.data().stop.departedAt);
    }
  });

  protected readonly canSubmit = computed(
    () =>
      this.outcome() !== null &&
      this.reasonComplete() &&
      this.momentProblem() === null &&
      !this.saving(),
  );

  protected chooseOutcome(outcome: StopAdjustmentOutcome): void {
    this.chosenOutcome.set(outcome);
  }

  protected async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const stopId = this.data().stop.stopId;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.resolveStop(stopId, payload, this.intents.keyFor(stopId));
      this.intents.done(stopId);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, "L'arrêt n'a pas pu être constaté."));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  /** Le corps de la demande : l'heure n'y figure que pour une remise, le serveur refuse ailleurs. */
  private payload(): ResolveStopAdjustmentPayload | null {
    const outcome = this.outcome();
    const reasonCode = this.reasonCode();
    if (outcome === null || reasonCode === null) {
      return null;
    }
    const reason = this.reason().trim();
    if (outcome !== 'handed_over') {
      return { outcome, reasonCode, reason };
    }
    const moment = this.moment();
    if (moment.kind === 'problem') {
      return null;
    }
    return {
      outcome,
      reasonCode,
      reason,
      handedOverAt: moment.kind === 'known' ? moment.iso : null,
    };
  }
}
