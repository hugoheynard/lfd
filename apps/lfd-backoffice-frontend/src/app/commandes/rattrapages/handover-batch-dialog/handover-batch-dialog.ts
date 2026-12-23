import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  ADJUSTMENT_REASON_TEXT_MAX,
  HANDOVER_ADJUSTMENT_REASON_CODES,
  HANDOVER_ADJUSTMENT_REASON_LABELS,
  HANDOVER_BATCH_MAX_ORDERS,
  instantToLocal,
  type HandoverAdjustmentReasonCode,
  type RecordHandoverBatchResult,
} from '@lfd/contracts';
import { type UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldDisclosureComponent,
  FoldListboxComponent,
  FoldMeterComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldSpinnerComponent,
  FoldTextareaComponent,
  FoldTimeComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
  type FoldSelectOption,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import {
  receptionBuyersOf,
  receptionSentence,
} from '../../../comptabilite/handover-adjustment-wording';
import { day } from '../../../comptabilite/invoice-dossier-format';
import { eachOnPlannedDaySentence, batchGestureLabel, chunksOf } from '../handover-batch-wording';
import { readHandoverMoment, type HandoverMomentReading } from '../handover-moment';

/** Ce que la boîte reçoit : les commandes cochées, et l'instant présent pour les tests. */
export interface HandoverBatchDialogData {
  readonly orders: readonly UnconfirmedDeliveryView[];
  /** L'instant présent — injecté pour que le test ne lise pas le mur. */
  readonly now?: Date;
}

/**
 * Ce que la boîte rend à la table : le sort de chaque commande envoyée, et
 * si l'envoi s'est interrompu avant la dernière tranche.
 */
export interface HandoverBatchOutcome {
  readonly results: readonly RecordHandoverBatchResult[];
  readonly interrupted: boolean;
}

/** Une tranche : ses commandes et sa clé d'intention, fabriquée à l'ouverture. */
interface BatchChunk {
  readonly orderIds: readonly string[];
  readonly intentKey: string;
}

const REASON_OPTIONS: readonly FoldSelectOption<HandoverAdjustmentReasonCode>[] =
  HANDOVER_ADJUSTMENT_REASON_CODES.map((code) => ({
    value: code,
    label: HANDOVER_ADJUSTMENT_REASON_LABELS[code],
  }));

/** Le motif qui exige un texte. */
const OTHER: HandoverAdjustmentReasonCode = 'other';

/** Au-delà, la liste des commandes visées se replie. */
const LIST_FOLD_AT = 5;

/**
 * La taille d'une tranche envoyée par l'écran, sous la borne du serveur
 * (`HANDOVER_BATCH_MAX_ORDERS`). Petite exprès : l'avancement ne bouge qu'entre
 * deux tranches, et une tranche de 50 laissait « 0 / N » à l'écran pendant tout
 * l'enregistrement.
 */
export const BATCH_PROGRESS_STEP = Math.min(10, HANDOVER_BATCH_MAX_ORDERS);

/** Le statut HTTP d'un lot mal formé ou d'un motif invalide : rien n'a été écrit. */
const BAD_REQUEST = 400;

/**
 * **« Enregistrer » en lot** depuis Commandes › « À constater » (doc
 * `le-pointage-et-les-rattrapages.md`) : la même règle que le geste unitaire
 * ({@link HandoverAdjustmentDialog}), appliquée aux commandes cochées. Un seul
 * motif pour tout le lot. Le jour et l'heure ne s'offrent que si toutes les
 * commandes ont le même jour prévu ; sinon la boîte dit « chacune à son jour
 * prévu » — un instant d'un jour ne s'applique jamais par mégarde à une
 * commande prévue un autre jour, ce qui déciderait de sa facture.
 *
 * Une boîte sœur plutôt que la boîte unitaire au pluriel : celle-ci garde le
 * dialogue ouvert sur un refus et ne rend qu'un booléen ; le lot rend un sort
 * par commande, envoie par tranches et s'arrête sur une coupure. Ce qu'elles
 * partagent — les motifs, la lecture de l'heure, la phrase du jour — vient des
 * mêmes sources.
 *
 * L'envoi se fait par tranches de {@link BATCH_PROGRESS_STEP}, une à une,
 * chacune avec sa clé d'intention fabriquée à l'ouverture : un double clic ne
 * double rien, une boîte rouverte est une intention neuve. Un 400 sur la
 * première tranche n'a rien écrit : son message s'affiche, la boîte reste
 * ouverte. Toute autre panne arrête les tranches restantes et ferme la boîte
 * en le disant : le serveur a pu écrire une partie, la table relue fait foi.
 */
@Component({
  selector: 'app-handover-batch-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldDisclosureComponent,
    FoldListboxComponent,
    FoldMeterComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldSpinnerComponent,
    FoldTextareaComponent,
    FoldTimeComponent,
  ],
  templateUrl: './handover-batch-dialog.html',
  styleUrl: './handover-batch-dialog.scss',
})
export class HandoverBatchDialog implements FoldPanelContent<HandoverBatchDialogData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  readonly data = input.required<HandoverBatchDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly ref = inject(FoldPanelRef<HandoverBatchOutcome>);

  protected readonly reasonOptions = REASON_OPTIONS;
  protected readonly reasonMax = ADJUSTMENT_REASON_TEXT_MAX;

  protected readonly reasonCode = signal<HandoverAdjustmentReasonCode | null>(null);
  protected readonly reason = signal('');
  protected readonly day = signal('');
  protected readonly time = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Les commandes déjà envoyées pendant l'enregistrement : « 50 / 120 ». */
  protected readonly sent = signal(0);

  private readonly now = computed(() => this.data().now ?? new Date());
  protected readonly today = computed(() => instantToLocal(this.now()).day);

  protected readonly total = computed(() => this.data().orders.length);
  protected readonly title = computed(() =>
    batchGestureLabel(this.data().orders.map((order) => order.fulfillmentMethod)),
  );
  protected readonly subtitle = computed(() => {
    const count = this.total();
    return count > 1 ? `${count} commandes` : '1 commande';
  });

  /** Les commandes visées, une ligne chacune : « CMD-… — Client — 27 nov. 2026 ». */
  protected readonly lines = computed(() =>
    this.data().orders.map((order) => {
      const trade = order.companyTradeName.trim();
      return {
        orderId: order.orderId,
        text: `${order.orderNumber} — ${trade === '' ? order.companyName : trade} — ${day(order.serviceDay)}`,
      };
    }),
  );
  /** Au-delà de cinq, la liste se replie : la boîte reste lisible. */
  protected readonly folded = computed(() => this.total() > LIST_FOLD_AT);

  /** Le jour prévu commun à toutes les commandes, ou `null` s'il y en a plusieurs. */
  protected readonly sharedDay = computed<string | null>(() => {
    const days = new Set(this.data().orders.map((order) => order.serviceDay));
    const [only] = days;
    return days.size === 1 && only !== undefined ? only : null;
  });

  private readonly onlyDeliveries = computed(() =>
    this.data().orders.every((order) => order.fulfillmentMethod === 'delivery'),
  );
  protected readonly dayLabel = computed(() =>
    this.onlyDeliveries() ? 'Jour de la livraison' : 'Jour du retrait',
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

  /** L'heure saisie — toujours inconnue quand les jours prévus diffèrent. */
  protected readonly moment = computed<HandoverMomentReading>(() =>
    this.sharedDay() === null
      ? { kind: 'unknown' }
      : readHandoverMoment(
          this.day(),
          this.time(),
          this.now(),
          this.onlyDeliveries() ? 'de la livraison' : 'du retrait',
        ),
  );
  protected readonly momentProblem = computed(() => {
    const moment = this.moment();
    return moment.kind === 'problem' ? moment.text : null;
  });

  /**
   * Le jour de réception que le geste gravera : celui de l'heure saisie, le
   * jour prévu commun — jamais après aujourd'hui, comme le serveur —, ou
   * « chacune à son jour prévu ».
   */
  protected readonly sentence = computed(() => {
    const buyers = receptionBuyersOf(this.data().orders);
    const moment = this.moment();
    if (moment.kind === 'problem') {
      return null;
    }
    if (moment.kind === 'known') {
      return receptionSentence(moment.day, buyers);
    }
    const shared = this.sharedDay();
    if (shared === null) {
      return eachOnPlannedDaySentence(buyers);
    }
    return receptionSentence(shared < this.today() ? shared : this.today(), buyers);
  });

  /**
   * Les tranches et leurs clés, fabriquées une fois à l'ouverture : un double
   * clic, ou un nouvel essai après un 400, renvoie les mêmes.
   */
  private readonly chunks = computed<readonly BatchChunk[]>(() =>
    chunksOf(
      this.data().orders.map((order) => order.orderId),
      BATCH_PROGRESS_STEP,
    ).map((orderIds) => ({ orderIds, intentKey: crypto.randomUUID() })),
  );

  protected readonly canSubmit = computed(
    () => this.reasonComplete() && this.moment().kind !== 'problem' && !this.saving(),
  );

  protected async submit(): Promise<void> {
    const reasonCode = this.reasonCode();
    const moment = this.moment();
    if (reasonCode === null || moment.kind === 'problem' || !this.canSubmit()) {
      return;
    }
    const payload = {
      reasonCode,
      reason: this.reason().trim(),
      handedOverAt: moment.kind === 'known' ? moment.iso : null,
    };
    this.saving.set(true);
    this.error.set(null);
    this.sent.set(0);
    const results: RecordHandoverBatchResult[] = [];
    for (const chunk of this.chunks()) {
      try {
        const response = await this.api.recordHandovers(chunk.orderIds, payload, chunk.intentKey);
        results.push(...response.results);
        this.sent.update((count) => count + chunk.orderIds.length);
      } catch (caught) {
        this.saving.set(false);
        if (results.length === 0 && isBadRequest(caught)) {
          // Rien n'a été écrit : la saisie se corrige, la boîte reste ouverte.
          this.error.set(httpErrorMessage(caught, "Le lot n'a pas pu être enregistré."));
          return;
        }
        this.ref.close({ results, interrupted: true });
        return;
      }
    }
    this.saving.set(false);
    this.ref.close({ results, interrupted: false });
  }

  protected close(): void {
    this.ref.close();
  }
}

function isBadRequest(caught: unknown): boolean {
  return caught instanceof HttpErrorResponse && caught.status === BAD_REQUEST;
}
