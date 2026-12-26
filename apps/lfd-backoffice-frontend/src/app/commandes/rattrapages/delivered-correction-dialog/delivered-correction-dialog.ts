import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { maxError } from '@angular/forms/signals';
import type {
  AdjustmentDraftView,
  DeliveredCorrectionPreviewView,
  DeliveredCorrectionReasonCode,
  ProposeDeliveredCorrectionPayload,
} from '@lfd/contracts';
import type { DeliveredCorrectionDraftPayload } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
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

import {
  FourEyesSetting,
  gestureErrorMessage,
  gestureOutcomeOf,
  gestureSubmitLabel,
  type GestureOutcome,
} from '../gesture-outcome';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { AdjustmentDraftSession } from '../adjustment-draft-session';
import { ADJUSTMENT_PAUSES } from '../adjustment-pauses';
import { AdjustmentReasonDraft } from '../adjustment-reason-draft';
import { PROPOSAL_GESTURE_WORDS } from '../adjustment-proposal-wording';
import {
  aboveOrderedMessage,
  DELIVERED_CORRECTION_REASON_OPTIONS,
  deliveredFieldHint,
  droppedChangeSentence,
  quantityFieldLabel,
} from '../delivered-adjustment-wording';
import {
  correctionDraftPayloadOf,
  correctionInputOfDraft,
  departingOf,
  handedOverQuantities,
  isEmptyCorrectionDraft,
  outOfBounds,
  type CorrectionInputState,
} from '../delivered-correction-draft';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import { type HandedOverArticle, type HandedOverNote } from '../handed-over-note';
import { HandedOverNoteService } from '../handed-over-note.service';
import { KeyedPreview } from '../keyed-preview';
import { WITHOUT_MONEY_GUARDS } from '../without-money-wording';
import { CorrectionPreview } from '../correction-preview/correction-preview';
import { WithoutMoneyRecap } from '../without-money-recap/without-money-recap';

type Correctable = Extract<DeliveredCorrectionPreviewView, { kind: 'correctable' }>;

type FieldErrors = readonly ReturnType<typeof maxError>[];
const NO_ERRORS: FieldErrors = [];

/**
 * **« Corriger le livré »** d'un bon remis (doc d'état
 * `le-pointage-et-les-rattrapages.md`) : chaque article de la commande avec
 * ce qui est vraiment parti, pré-rempli au bon remis, le motif et sa
 * précision.
 *
 * Un seul écran : dès qu'une quantité s'écarte du bon, l'aperçu — le bon
 * remis et le bon corrigé ligne à ligne, le facturable avant et après, ou le
 * refus tel que le serveur le rédige — se relit après une courte pause à
 * chaque changement. « Proposer » envoie le `seen` affiché ; il attend tant
 * que l'aperçu se recalcule ou qu'il est refusé.
 *
 * La saisie est un brouillon partagé, rangé au serveur en ÉCARTS au bon
 * remis, lu après le bon et rejoué sur lui. Rien n'est corrigé ici : une
 * autre personne valide.
 */
@Component({
  selector: 'app-delivered-correction-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CorrectionPreview,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
    WithoutMoneyRecap,
  ],
  templateUrl: './delivered-correction-dialog.html',
  styleUrl: './delivered-correction-dialog.scss',
})
export class DeliveredCorrectionDialog
  implements FoldPanelContent<DeliveredGestureDialogData>, OnInit
{
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'lg', surface: 'solid' };

  readonly data = input.required<DeliveredGestureDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly notes = inject(HandedOverNoteService);
  private readonly ref = inject(FoldPanelRef<GestureOutcome>);
  private readonly pauses = inject(ADJUSTMENT_PAUSES);
  private readonly intents = new GestureIntents();
  /** Le bouton dit « Appliquer » ou « Proposer », selon la validation à quatre yeux. */
  private readonly fourEyes = new FourEyesSetting();
  protected readonly submitLabel = computed(() => gestureSubmitLabel(this.fourEyes.enabled()));

  protected readonly reasonOptions = DELIVERED_CORRECTION_REASON_OPTIONS;
  protected readonly reason = new AdjustmentReasonDraft<DeliveredCorrectionReasonCode>();

  protected readonly note = signal<HandedOverNote | null>(null);
  /** Le bon remis, puis le brouillon, se lisent avant que la saisie s'affiche. */
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  /** Ce qui est vraiment parti, par article ; `null` : champ vidé. */
  private readonly quantities = signal<ReadonlyMap<string, number | null>>(new Map());
  /** Les écarts du brouillon retirés : leur article n'est plus sur le bon. */
  protected readonly dropped = signal<readonly string[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly subtitle = computed(
    () => `${this.data().orderNumber} — ${this.data().payerName}`,
  );
  protected readonly intro = computed(() => {
    const number = this.note()?.noteNumber ?? null;
    return number === null
      ? 'Aucun bon remis n’est lu : les quantités commandées sont pré-remplies.'
      : `Ce qui est vraiment parti, article par article — pré-rempli au bon remis ${number}.`;
  });
  protected readonly droppedSentences = computed(() => this.dropped().map(droppedChangeSentence));

  private readonly articles = computed(() => this.note()?.articles ?? []);
  private readonly state = computed<CorrectionInputState>(() => ({
    quantities: this.quantities(),
    reasonCode: this.reason.code(),
    reason: this.reason.text(),
  }));

  /** Un champ au-delà du commandé dit pourquoi la simulation attend. */
  private readonly fieldErrors = computed(() => {
    const errors = new Map<string, FieldErrors>();
    for (const article of this.articles()) {
      if (outOfBounds(article, this.quantities().get(article.sku) ?? null)) {
        const message = aboveOrderedMessage(article.ordered, article.saleUnit);
        errors.set(article.sku, [maxError(article.ordered, { message })]);
      }
    }
    return errors;
  });

  /** Le livré saisi ; `null` sans écart au bon, ou si un champ est vide ou hors bornes. */
  private readonly departing = computed(() => departingOf(this.articles(), this.quantities()));
  private readonly previewKey = computed(() => {
    const departing = this.departing();
    return departing === null ? null : JSON.stringify(departing);
  });
  protected readonly preview = new KeyedPreview<DeliveredCorrectionPreviewView>(this.previewKey);

  protected readonly correctable = computed<Correctable | null>(() => {
    const view = this.preview.view();
    return view?.kind === 'correctable' ? view : null;
  });
  /** Offerte ou interne : la correction est sans argent, et l'aperçu dit ce que vaut le bon. */
  protected readonly withoutMoney = computed(() => this.correctable()?.withoutMoney ?? null);
  protected readonly guard = computed(() =>
    this.withoutMoney() === null
      ? PROPOSAL_GESTURE_WORDS.delivered_correction.guard
      : WITHOUT_MONEY_GUARDS.delivered_correction,
  );
  protected readonly refused = computed(() => {
    const view = this.preview.view();
    return view?.kind === 'refused' ? view.message : null;
  });
  /** La saisie s'écarte du bon, et son aperçu n'est pas encore là : en pause ou en lecture. */
  protected readonly simulating = computed(
    () =>
      this.previewKey() !== null && this.preview.view() === null && this.preview.error() === null,
  );

  // ── Le brouillon ──────────────────────────────────────────────────────────
  protected readonly draft = new AdjustmentDraftSession<DeliveredCorrectionDraftPayload>({
    read: () => this.api.deliveredCorrectionDraft(this.data().orderId),
    save: (request) => this.api.saveDeliveredCorrectionDraft(this.data().orderId, request),
    abandon: () => this.api.abandonDeliveredCorrectionDraft(this.data().orderId),
    payload: computed(() => correctionDraftPayloadOf(this.articles(), this.state())),
    isEmpty: isEmptyCorrectionDraft,
    apply: (draft) => this.applyDraft(draft),
    held: this.saving,
    pauseMs: this.pauses.draftMs,
  });

  /** « Proposer » : l'aperçu affiché dit la saisie, et le brouillon est à jour. */
  protected readonly canSubmit = computed(
    () =>
      this.correctable() !== null &&
      this.reason.complete() &&
      !this.saving() &&
      !this.draft.saving(),
  );

  constructor() {
    // L'aperçu suit la saisie, après une pause : pas à chaque frappe.
    effect((onCleanup) => {
      if (this.previewKey() === null) {
        return;
      }
      const timer = setTimeout(() => void this.readPreview(), this.pauses.previewMs);
      onCleanup(() => clearTimeout(timer));
    });
  }

  // Pas au constructeur : `data` n'est posé qu'après.
  ngOnInit(): void {
    void this.load();
  }

  /**
   * Lit le bon remis et le pré-remplit, puis lit le brouillon et rejoue ses
   * écarts dessus : la session n'enregistre qu'après ces deux lectures.
   */
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const note = await this.notes.read(this.data().orderId);
      this.note.set(note);
      this.quantities.set(handedOverQuantities(note.articles));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le bon remis de cette commande est illisible.'));
      this.loading.set(false);
      return;
    }
    await this.draft.load();
    this.loading.set(false);
  }

  /** Pose le brouillon lu sur le bon d'aujourd'hui ; `null` : la saisie repart du bon. */
  private applyDraft(draft: AdjustmentDraftView<DeliveredCorrectionDraftPayload> | null): void {
    const state = correctionInputOfDraft(this.articles(), draft?.payload ?? {});
    this.quantities.set(state.quantities);
    this.dropped.set(state.dropped);
    this.reason.code.set(state.reasonCode);
    this.reason.text.set(state.reason);
  }

  protected labelOf(article: HandedOverArticle): string {
    return quantityFieldLabel(article.productName, article.saleUnit);
  }

  protected hintOf(article: HandedOverArticle): string {
    return deliveredFieldHint(
      article.ordered,
      article.handedOver,
      article.saleUnit,
      article.orderedOffered,
    );
  }

  protected errorsOf(sku: string): FieldErrors {
    return this.fieldErrors().get(sku) ?? NO_ERRORS;
  }

  protected quantityOf(sku: string): number | null {
    return this.quantities().get(sku) ?? null;
  }

  protected setQuantity(sku: string, quantity: number | null): void {
    this.quantities.update((current) => new Map(current).set(sku, quantity));
  }

  // ── L'aperçu et la proposition ────────────────────────────────────────────
  protected async readPreview(): Promise<void> {
    const departing = this.departing();
    if (departing === null) {
      return;
    }
    const orderId = this.data().orderId;
    await this.preview.read(
      () => this.api.previewDeliveredCorrection(orderId, departing),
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
    const subject = `delivered_correction|${orderId}|${JSON.stringify(payload)}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      const outcome = await this.api.proposeDeliveredCorrection(
        orderId,
        payload,
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.ref.close(gestureOutcomeOf(outcome));
    } catch (caught) {
      this.error.set(gestureErrorMessage(caught, 'La correction n’a pas pu être proposée.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  private payload(): ProposeDeliveredCorrectionPayload | null {
    const departing = this.departing();
    const view = this.correctable();
    const reasonCode = this.reason.code();
    if (departing === null || view === null || reasonCode === null) {
      return null;
    }
    const draft = this.draft.reference();
    return {
      departing,
      reasonCode,
      reason: this.reason.text().trim(),
      seen: view.seen,
      ...(draft === null ? {} : { draft }),
    };
  }
}
