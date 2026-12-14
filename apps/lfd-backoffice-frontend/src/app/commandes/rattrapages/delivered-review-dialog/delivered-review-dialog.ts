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
import type {
  AdjustmentDraftGesture,
  CatalogItemView,
  DeliveredCorrectionLineView,
  DeliveredReviewPreviewView,
  DeliveredReviewReasonCode,
  ProposeDeliveredReviewPayload,
  SubstitutionPricing,
} from '@lfd/contracts';
import type {
  DeliveredReviewDraftPayload,
  DeliveredReviewDraftView,
  DeliveredReviewTakenOverPayload,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { AdminCatalogService } from '../../catalog.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { DeliveredReviewService } from '../../../comptabilite/delivered-review.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AdjustmentDraftSession } from '../adjustment-draft-session';
import { ADJUSTMENT_PAUSES } from '../adjustment-pauses';
import { AdjustmentReasonDraft } from '../adjustment-reason-draft';
import {
  DELIVERED_REVIEW_REASON_OPTIONS,
  droppedChangeSentence,
  SUBSTITUTION_PRICING_OPTIONS,
} from '../delivered-adjustment-wording';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import { draftPayloadOf, inputOfDraft, isEmptyReviewDraft } from '../delivered-review-draft';
import {
  hasTakenBack,
  initialRows,
  previewKeyOf,
  reasonsComplete,
  reviewInputOf,
  reviewSummary,
  type ExtraInput,
  type ReviewInputState,
  type ReviewRowInput,
} from '../delivered-review-input';
import {
  FourEyesSetting,
  gestureErrorMessage,
  gestureOutcomeOf,
  type GestureOutcome,
} from '../gesture-outcome';
import type { HandedOverNote } from '../handed-over-note';
import { HandedOverNoteService } from '../handed-over-note.service';
import { KeyedPreview } from '../keyed-preview';
import { takenOverSentence, takeOverOldDrafts, type OldDrafts } from '../delivered-review-takeover';
import { DeliveredReviewExtras } from '../delivered-review-extras/delivered-review-extras';
import { DeliveredReviewLine } from '../delivered-review-line/delivered-review-line';
import { DeliveredReviewPreview } from '../delivered-review-preview/delivered-review-preview';

type Possible = Extract<DeliveredReviewPreviewView, { kind: 'possible' }>;

/** Le refus du serveur sur un bon qui porte un remplacement au prix d'origine. */
export const ORIGINAL_PRICE_LOCKED = 'delivery_notes.original_price_locked';

/**
 * **« Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`, partie 1 et
 * lot C), en quatre étapes numérotées : ce qui est parti, article par
 * article — le livré, un remplacement déplié dessous — ; ce qui est parti en
 * plus ; pourquoi — un motif commun, des motifs propres — ; et ce qui va se
 * passer, UN aperçu pour tout, avec le bouton qui l'applique.
 *
 * Aucun montant n'est chiffré ici : les phrases des lignes et le
 * récapitulatif lisent l'aperçu serveur, et attendent pendant qu'il se
 * recalcule.
 *
 * Le panneau ne se ferme jamais tout seul (`disableClose`) : ni clic à côté,
 * ni Échap ; seuls « Fermer » et la validation. La saisie s'enregistre au
 * brouillon serveur après une pause, et rouvrir reprend tout ; appliquer
 * reste un clic, une fois pour tout le bon.
 *
 * Sans brouillon à lui, le panneau reprend les brouillons vivants des trois
 * anciens gestes du livré, fusionnés, et le dit ; ils se closent avec la
 * proposition de la revue.
 *
 * Un bon qui porte un remplacement au prix d'origine n'accepte plus que des
 * articles en plus : le premier aperçu refusé pour cette raison grise le
 * livré et les remplacements, avec la phrase du serveur.
 */
@Component({
  selector: 'app-delivered-review-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeliveredReviewExtras,
    DeliveredReviewLine,
    DeliveredReviewPreview,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './delivered-review-dialog.html',
  styleUrl: './delivered-review-dialog.scss',
})
export class DeliveredReviewDialog implements FoldPanelContent<DeliveredGestureDialogData>, OnInit {
  static readonly foldPanel: FoldPanelDefaults = {
    side: 'center',
    width: 'xl',
    surface: 'solid',
    disableClose: true,
  };

  readonly data = input.required<DeliveredGestureDialogData>();

  private readonly api = inject(DeliveredReviewService);
  private readonly adjustments = inject(AccountingAdjustmentsService);
  private readonly notes = inject(HandedOverNoteService);
  private readonly catalogApi = inject(AdminCatalogService);
  private readonly ref = inject(FoldPanelRef<GestureOutcome>);
  private readonly pauses = inject(ADJUSTMENT_PAUSES);
  private readonly intents = new GestureIntents();
  private readonly fourEyes = new FourEyesSetting();
  private nextKey = 1;

  /** « Appliquer la correction » quand la validation à quatre yeux est éteinte. */
  protected readonly submitLabel = computed(() =>
    this.fourEyes.enabled() === false ? 'Appliquer la correction' : 'Proposer',
  );
  protected readonly reasonOptions = DELIVERED_REVIEW_REASON_OPTIONS;
  protected readonly pricingOptions = SUBSTITUTION_PRICING_OPTIONS;
  protected readonly reason = new AdjustmentReasonDraft<DeliveredReviewReasonCode>();

  protected readonly note = signal<HandedOverNote | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly rows = signal<readonly ReviewRowInput[]>([]);
  protected readonly extras = signal<readonly ExtraInput[]>([]);
  protected readonly pricing = signal<SubstitutionPricing | null>(null);
  /** La phrase du verrou du prix d'origine ; `null` : le bon se corrige encore. */
  protected readonly locked = signal<string | null>(null);
  protected readonly dropped = signal<readonly string[]>([]);
  /** Les brouillons des anciens gestes dont la saisie est passée ici. */
  private readonly takenOver = signal<readonly DeliveredReviewTakenOverPayload[]>([]);
  protected readonly takenOverSentences = computed(() => this.takenOver().map(takenOverSentence));
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly catalog = signal<readonly CatalogItemView[] | 'failed' | null>(null);

  protected readonly articles = computed(() => this.note()?.articles ?? []);
  /** Le prix des remplaçants se choisit dès qu'un article d'origine est repris. */
  protected readonly hasTakenBack = computed(() => hasTakenBack(this.rows()));

  private readonly state = computed<ReviewInputState>(() => ({
    rows: this.rows(),
    extras: this.extras(),
    pricing: this.pricing(),
    reasonCode: this.reason.code(),
    reason: this.reason.text(),
  }));
  private readonly input = computed(() =>
    reviewInputOf(this.state(), this.articles(), this.locked() !== null),
  );
  private readonly previewKey = computed(() => previewKeyOf(this.input()));
  protected readonly preview = new KeyedPreview<DeliveredReviewPreviewView>(this.previewKey);
  protected readonly summary = computed(() => reviewSummary(this.input()));

  protected readonly possible = computed<Possible | null>(() => {
    const view = this.preview.view();
    return view?.kind === 'possible' ? view : null;
  });
  protected readonly refused = computed(() => {
    const view = this.preview.view();
    return view?.kind === 'refused' ? view.message : null;
  });
  protected readonly moneyless = computed(() => this.possible()?.withoutMoney !== undefined);

  /** La ligne du bon dans l'aperçu, par référence : le montant de la phrase de chaque ligne. */
  protected readonly lineEffects = computed(() => {
    const lines = this.possible()?.correctionLines ?? [];
    return new Map<string, DeliveredCorrectionLineView>(lines.map((line) => [line.sku, line]));
  });

  /**
   * Ce que chaque article en plus ajoute, lu sur la ligne du complément de
   * même référence. Une référence que le complément porte deux fois, ou
   * qu'un remplaçant partage, n'est pas attribuable : elle se dit sans montant.
   */
  protected readonly extraAmounts = computed(() => {
    const lines = this.possible()?.supplementLines ?? [];
    const replacing = new Set((this.input()?.replacements ?? []).map((r) => r.replacementSku));
    const amounts = new Map<string, number>();
    for (const line of lines) {
      const shared = replacing.has(line.sku) || lines.filter((l) => l.sku === line.sku).length > 1;
      if (!shared) {
        amounts.set(line.sku, line.lineTotalCents);
      }
    }
    return amounts;
  });

  protected readonly simulating = computed(
    () =>
      this.previewKey() !== null && this.preview.view() === null && this.preview.error() === null,
  );

  // ── Le brouillon ──────────────────────────────────────────────────────────
  protected readonly draft = new AdjustmentDraftSession<DeliveredReviewDraftPayload>({
    read: () => this.api.draft(this.data().orderId),
    save: (request) => this.api.saveDraft(this.data().orderId, request),
    abandon: () => this.api.abandonDraft(this.data().orderId),
    payload: computed(() => draftPayloadOf(this.state(), this.articles(), this.takenOver())),
    isEmpty: isEmptyReviewDraft,
    apply: (draft) => this.applyDraft(draft),
    held: this.saving,
    pauseMs: this.pauses.draftMs,
  });

  /** L'en-tête : chez qui, quelle commande, quel bon — et que rien n'est encore facturé. */
  protected readonly intro = computed(() => {
    const noteNumber = this.note()?.noteNumber ?? null;
    const what =
      noteNumber === null ? this.data().orderNumber : `${this.data().orderNumber} · ${noteNumber}`;
    return `Corrigez ce qui est vraiment parti chez ${this.data().payerName} (${what}). Rien n’est facturé avant que vous appliquiez.`;
  });

  /** À droite de l'en-tête : l'heure du dernier enregistrement du brouillon. */
  protected readonly draftStatus = computed(() => {
    if (this.draft.saving()) {
      return 'Enregistrement du brouillon…';
    }
    const at = this.draft.savedAt();
    return at === null
      ? 'Vous pouvez fermer et revenir'
      : `Brouillon enregistré à ${at} · Vous pouvez fermer et revenir`;
  });

  /** Ce qu'il advient du bon une fois le bouton pressé, selon le réglage des quatre yeux. */
  protected readonly outcomeNote = computed(() =>
    this.fourEyes.enabled() === false
      ? 'Appliquée, la correction change le bon et retire son pointage : le bon redevient « à pointer » et sera relu au pointage avant de partir en facture.'
      : 'Proposée, elle attend qu’une autre personne la valide.',
  );

  protected readonly canSubmit = computed(
    () =>
      this.possible() !== null &&
      reasonsComplete(this.state()) &&
      !this.reason.tooLong() &&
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
    void this.loadCatalog();
  }

  private async loadCatalog(): Promise<void> {
    try {
      this.catalog.set(await this.catalogApi.list());
    } catch {
      this.catalog.set('failed');
    }
  }

  /** Lit le bon remis — les lignes du panneau —, puis le brouillon. */
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const note = await this.notes.read(this.data().orderId);
      this.note.set(note);
      this.rows.set(initialRows(note.articles));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le bon remis de cette commande est illisible.'));
      this.loading.set(false);
      return;
    }
    await this.draft.load();
    if (!this.draft.hasDraft() && this.draft.error() === null) {
      await this.takeOver();
    }
    this.loading.set(false);
  }

  /** Aucun brouillon de revue : la saisie part des brouillons vivants des anciens gestes. */
  private async takeOver(): Promise<void> {
    const orderId = this.data().orderId;
    // Seuls les brouillons que l'état de la commande nomme se lisent.
    const named = this.data().draftGestures ?? [];
    const read = async <T>(
      gesture: AdjustmentDraftGesture,
      load: () => Promise<{ readonly draft: T | null }>,
    ): Promise<T | null> => {
      if (!named.includes(gesture)) {
        return null;
      }
      try {
        return (await load()).draft;
      } catch {
        return null;
      }
    };
    const [correction, substitution, supplement] = await Promise.all([
      read('delivered_correction', () => this.adjustments.deliveredCorrectionDraft(orderId)),
      read('substitution', () => this.adjustments.substitutionDraft(orderId)),
      read('supplement', () => this.adjustments.supplementDraft(orderId)),
    ]);
    const drafts: OldDrafts = { correction, substitution, supplement };
    const taken = takeOverOldDrafts(drafts, this.articles(), this.nextKey);
    if (taken === null) {
      return;
    }
    this.nextKey += taken.state.extras.length;
    this.setState(taken.state);
    this.takenOver.set(taken.takenOver);
    this.dropped.set(taken.dropped.map(droppedChangeSentence));
  }

  private applyDraft(draft: DeliveredReviewDraftView | null): void {
    const restored = inputOfDraft(draft?.payload ?? {}, this.articles(), this.nextKey);
    this.nextKey += restored.state.extras.length;
    this.setState(restored.state);
    this.takenOver.set(restored.takenOver);
    this.dropped.set(restored.dropped.map(droppedChangeSentence));
  }

  private setState(state: ReviewInputState): void {
    this.rows.set(state.rows);
    this.extras.set(state.extras);
    this.pricing.set(state.pricing);
    this.reason.code.set(state.reasonCode);
    this.reason.text.set(state.reason);
  }

  // ── La saisie ─────────────────────────────────────────────────────────────
  protected setRow(index: number, row: ReviewRowInput): void {
    this.rows.update((rows) => rows.map((current, at) => (at === index ? row : current)));
  }

  protected addExtra(): void {
    this.extras.update((extras) => [
      ...extras,
      { key: this.nextKey++, sku: '', unit: 'piece', quantity: null, reason: null },
    ]);
  }

  protected setExtra(extra: ExtraInput): void {
    this.extras.update((extras) =>
      extras.map((current) => (current.key === extra.key ? extra : current)),
    );
  }

  protected removeExtra(key: number): void {
    this.extras.update((extras) => extras.filter((extra) => extra.key !== key));
  }

  // ── L'aperçu et l'envoi ───────────────────────────────────────────────────
  protected async readPreview(): Promise<void> {
    const input = this.input();
    if (input === null) {
      return;
    }
    await this.preview.read(
      () => this.api.preview(this.data().orderId, input),
      'L’aperçu n’a pas pu être lu.',
    );
    const view = this.preview.view();
    if (view?.kind === 'refused' && view.code === ORIGINAL_PRICE_LOCKED) {
      this.lock(view.message);
    }
  }

  /** Le verrou : le livré et les remplacements reviennent au bon, et se grisent. */
  private lock(message: string): void {
    this.locked.set(message);
    this.rows.set(initialRows(this.articles()));
    this.pricing.set(null);
  }

  protected async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const orderId = this.data().orderId;
    const subject = `delivered_review|${orderId}|${JSON.stringify(payload)}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      const outcome = await this.api.propose(orderId, payload, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.ref.close(gestureOutcomeOf(outcome));
    } catch (caught) {
      this.error.set(gestureErrorMessage(caught, 'La revue du bon n’a pas pu être envoyée.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  private payload(): ProposeDeliveredReviewPayload | null {
    const input = this.input();
    const view = this.possible();
    const reasonCode = this.reason.code();
    if (input === null || view === null || reasonCode === null) {
      return null;
    }
    const draft = this.draft.reference();
    return {
      ...input,
      reasonCode,
      reason: this.reason.text().trim(),
      seen: view.seen,
      ...(draft === null ? {} : { draft }),
      takenOverDrafts: this.takenOver().map(({ id, revision }) => ({ id, revision })),
    };
  }
}
