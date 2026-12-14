import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  ADJUSTMENT_REASON_TEXT_MAX,
  type ObservedCancellationCause,
  type ObservedCancellationPreviewView,
  type ProposeObservedCancellationPayload,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
  type FoldSelectOption,
} from 'fold-ng';

import {
  FourEyesSetting,
  gestureErrorMessage,
  gestureOutcomeOf,
  gestureSubmitLabel,
  type GestureOutcome,
} from '../gesture-outcome';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import {
  GOODS_SENTENCES,
  OBSERVED_CANCELLATION_CAUSE_OPTIONS,
  previewMoneySentences,
  PROPOSAL_GESTURE_WORDS,
  seenBefore,
  workshopStageSentence,
  type ClosablePreview,
} from '../adjustment-proposal-wording';

/** Un autre bon du même payeur, qu'un doublon peut nommer comme la commande gardée. */
export interface KeptOrderChoice {
  readonly orderId: string;
  /** « CMD-2026-0043 — livré le 12 nov. 2026 — 42,50 € ». */
  readonly label: string;
}

/**
 * D'où viennent les bons candidats à la commande gardée : les bons du client
 * dans une clôture, ou ses autres bons « À constater ».
 */
export type KeptChoicesScope = 'closure' | 'unconfirmed' | 'order';

/** Ce que le dialogue reçoit : le bon, son client, et les autres bons de ce client. */
export interface ObservedCancellationDialogData {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly payerName: string;
  readonly keptChoices: readonly KeptOrderChoice[];
  /** Où `keptChoices` a été lu ; `closure` faute de le dire. */
  readonly keptScope?: KeptChoicesScope | undefined;
}

/** Ce que le dialogue dit d'un doublon sans autre bon où choisir la commande gardée. */
const NO_KEPT_CHOICE: Readonly<Record<KeptChoicesScope, string>> = {
  closure:
    'Aucun autre bon de ce client dans cette clôture : la commande gardée se choisit parmi eux. Constatez le doublon depuis la clôture où vit la commande gardée.',
  unconfirmed:
    'Aucun autre bon de ce client n’attend d’être constaté : la commande gardée se choisit parmi eux.',
  order:
    'Depuis la fiche, la commande gardée ne se choisit pas : constatez le doublon depuis « À constater » ou depuis la clôture, où les autres bons du client sont listés.',
};

/** L'aperçu lu pour une cause et une commande gardée : il ne vaut que pour elles. */
interface PreviewReading {
  readonly key: string;
  readonly view: ObservedCancellationPreviewView;
}

const DUPLICATE: ObservedCancellationCause = 'duplicate';
/** La seule cause qui demande sa précision. */
const OTHER: ObservedCancellationCause = 'other';

/** La clé d'un aperçu : la cause et la commande gardée qui l'ont demandé. */
function previewKey(cause: ObservedCancellationCause, kept: string | null): string {
  return `${cause}|${kept ?? ''}`;
}

/**
 * **« Constater l'annulation »** d'un bon qui ne partira jamais (plan
 * `le-pointage-et-les-rattrapages.md`) : la cause, la commande
 * gardée d'un doublon, le motif, « Prévenir le client par e-mail » (décochée),
 * et l'aperçu relu à chaque changement de cause ou de commande gardée —
 * jusqu'où la commande est allée, ce que devient sa marchandise, ce que fait
 * l'argent, ou le refus tel que le serveur le rédige.
 *
 * « Proposer » envoie le `seen` de l'aperçu affiché : le serveur refait
 * l'aperçu et refuse s'il diffère. Rien n'est annulé ici — une autre personne
 * valide. La clé d'intention suit le contenu du geste : un double clic ne
 * propose pas deux fois, un geste changé est une intention neuve.
 */
@Component({
  selector: 'app-observed-cancellation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './observed-cancellation-dialog.html',
  styleUrl: './observed-cancellation-dialog.scss',
})
export class ObservedCancellationDialog implements FoldPanelContent<ObservedCancellationDialogData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  readonly data = input.required<ObservedCancellationDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly ref = inject(FoldPanelRef<GestureOutcome>);
  private readonly intents = new GestureIntents();
  /** Le bouton dit « Appliquer » ou « Proposer », selon la validation à quatre yeux. */
  private readonly fourEyes = new FourEyesSetting();
  protected readonly submitLabel = computed(() => gestureSubmitLabel(this.fourEyes.enabled()));

  protected readonly causeOptions = OBSERVED_CANCELLATION_CAUSE_OPTIONS;
  protected readonly reasonMax = ADJUSTMENT_REASON_TEXT_MAX;
  protected readonly guard = PROPOSAL_GESTURE_WORDS.observed_cancellation.guard;

  protected readonly cause = signal<ObservedCancellationCause | null>(null);
  protected readonly keptOrderId = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly notifyCustomer = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly reading = signal<PreviewReading | null>(null);
  protected readonly previewing = signal(false);
  /** L'aperçu n'a pas pu être lu (transport, 400, 404) : la phrase du serveur. */
  protected readonly previewError = signal<string | null>(null);

  protected readonly subtitle = computed(
    () => `${this.data().orderNumber} — ${this.data().payerName}`,
  );

  protected readonly asksKept = computed(() => this.cause() === DUPLICATE);
  protected readonly keptOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.data().keptChoices.map((choice) => ({ value: choice.orderId, label: choice.label })),
  );
  protected readonly noKeptChoice = computed(
    () => this.asksKept() && this.data().keptChoices.length === 0,
  );
  protected readonly noKeptChoiceSentence = computed(
    () => NO_KEPT_CHOICE[this.data().keptScope ?? 'closure'],
  );

  /** La cause et la commande gardée telles qu'elles demandent un aperçu ; `null` s'il manque l'une. */
  private readonly target = computed(() => {
    const cause = this.cause();
    if (cause === null) {
      return null;
    }
    const kept = cause === DUPLICATE ? this.keptOrderId() : null;
    return cause === DUPLICATE && kept === null ? null : { cause, kept };
  });

  /** L'aperçu de la cible affichée — jamais celui d'une cible quittée entre-temps. */
  protected readonly preview = computed<ObservedCancellationPreviewView | null>(() => {
    const target = this.target();
    const reading = this.reading();
    return target === null ||
      reading === null ||
      reading.key !== previewKey(target.cause, target.kept)
      ? null
      : reading.view;
  });
  protected readonly closable = computed<ClosablePreview | null>(() => {
    const preview = this.preview();
    return preview?.kind === 'closable' ? preview : null;
  });
  protected readonly refused = computed(() => {
    const preview = this.preview();
    return preview?.kind === 'refused' ? preview.message : null;
  });

  protected readonly stage = computed(() => {
    const preview = this.closable();
    return preview === null ? '' : workshopStageSentence(preview);
  });
  protected readonly goods = computed(() => {
    const preview = this.closable();
    return preview === null ? '' : GOODS_SENTENCES[preview.goods];
  });
  protected readonly settlement = computed(() => {
    const preview = this.closable();
    return preview === null ? '' : seenBefore(preview.seen);
  });
  protected readonly money = computed(() => {
    const preview = this.closable();
    return preview === null ? [] : previewMoneySentences(preview);
  });

  protected readonly reasonTooLong = computed(() => this.reason().length > this.reasonMax);
  /** « Autre » ne dit rien par elle-même : sa précision est obligatoire. */
  protected readonly asksText = computed(() => this.cause() === OTHER);
  protected readonly reasonHint = computed(() => {
    const count = `${String(this.reason().length)} / ${String(this.reasonMax)} caractères.`;
    return this.asksText()
      ? `Obligatoire pour « Autre » : dites pourquoi la commande ne partira pas. ${count}`
      : `Facultatif : la cause est le motif, ce texte la précise. ${count}`;
  });
  private readonly reasonComplete = computed(
    () => !this.reasonTooLong() && (!this.asksText() || this.reason().trim() !== ''),
  );

  protected readonly canSubmit = computed(
    () => this.closable() !== null && this.reasonComplete() && !this.previewing() && !this.saving(),
  );

  protected chooseCause(cause: ObservedCancellationCause): void {
    this.cause.set(cause);
    if (cause !== DUPLICATE) {
      this.keptOrderId.set(null);
    }
    void this.readPreview();
  }

  protected chooseKept(orderId: string): void {
    this.keptOrderId.set(orderId);
    void this.readPreview();
  }

  /**
   * Relit l'aperçu de la cible affichée. Une réponse arrivée après un autre
   * choix est jetée : elle écraserait l'aperçu de la cible courante.
   */
  protected async readPreview(): Promise<void> {
    const target = this.target();
    if (target === null) {
      // Un doublon sans commande gardée : rien à lire, et rien d'une lecture d'avant.
      this.previewing.set(false);
      this.previewError.set(null);
      return;
    }
    const key = previewKey(target.cause, target.kept);
    this.previewing.set(true);
    this.previewError.set(null);
    try {
      const view = await this.api.previewObservedCancellation(
        this.data().orderId,
        target.cause,
        target.kept,
      );
      if (this.isShown(key)) {
        this.reading.set({ key, view });
      }
    } catch (caught) {
      if (this.isShown(key)) {
        this.previewError.set(httpErrorMessage(caught, 'L’aperçu n’a pas pu être lu.'));
      }
    } finally {
      if (this.isShown(key)) {
        this.previewing.set(false);
      }
    }
  }

  /** « Proposer » : le `seen` de l'aperçu affiché, sous la clé de ce geste précis. */
  protected async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const orderId = this.data().orderId;
    const seen = payload.seen;
    const subject = [
      orderId,
      payload.cause,
      payload.keptOrderId ?? '',
      String(payload.notifyCustomer),
      payload.reason,
      seen.regime,
      String(seen.totalCents),
      String(seen.capturedCents),
    ].join('|');
    this.saving.set(true);
    this.error.set(null);
    try {
      const outcome = await this.api.proposeObservedCancellation(
        orderId,
        payload,
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.ref.close(gestureOutcomeOf(outcome));
    } catch (caught) {
      this.error.set(gestureErrorMessage(caught, 'L’annulation n’a pas pu être proposée.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  private isShown(key: string): boolean {
    const target = this.target();
    return target !== null && previewKey(target.cause, target.kept) === key;
  }

  private payload(): ProposeObservedCancellationPayload | null {
    const target = this.target();
    const preview = this.closable();
    if (target === null || preview === null) {
      return null;
    }
    return {
      cause: target.cause,
      keptOrderId: target.kept,
      reason: this.reason().trim(),
      notifyCustomer: this.notifyCustomer(),
      seen: preview.seen,
    };
  }
}
