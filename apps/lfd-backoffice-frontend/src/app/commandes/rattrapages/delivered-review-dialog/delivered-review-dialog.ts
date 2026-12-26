import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import type {
  AdjustmentDraftGesture,
  CatalogItemView,
  DeliveredReviewFiguresView,
  DeliveredReviewNoteLineFiguresView,
  DeliveredReviewPreviewView,
  DeliveredReviewReasonCode,
  ProposeDeliveredReviewPayload,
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
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldLinkComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelContent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AdminCatalogService } from '../../catalog.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { DeliveredReviewService } from '../../../comptabilite/delivered-review.service';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AdjustmentDraftSession } from '../adjustment-draft-session';
import { ADJUSTMENT_PAUSES } from '../adjustment-pauses';
import { AdjustmentReasonDraft } from '../adjustment-reason-draft';
import { droppedChangeSentence } from '../delivered-adjustment-wording';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import { inputOfDraft, isEmptyReviewDraft } from '../delivered-review-draft';
import {
  initialRows,
  previewKeyOf,
  reviewBlocker,
  reviewInputOf,
  type ExtraChange,
  type ExtraInput,
  type ReviewInputState,
  type ReviewRowInput,
} from '../delivered-review-input';
import { takenOverSentence, takeOverOldDrafts, type OldDrafts } from '../delivered-review-takeover';
import {
  amountTone,
  deliveredDay,
  DELIVERED_REVIEW_REASON_GROUPED_OPTIONS,
  effectLabel,
  hiddenLinesSentence,
  invoiceMonth,
} from '../delivered-review-wording';
import {
  FourEyesSetting,
  gestureErrorMessage,
  gestureOutcomeOf,
  type GestureOutcome,
} from '../gesture-outcome';
import { withOfferedShares, type HandedOverNote } from '../handed-over-note';
import { HandedOverNoteService } from '../handed-over-note.service';
import { KeyedPreview } from '../keyed-preview';
import { replacementSharesOf } from '../replacement-shares';
import { ReviewGestureSession } from '../review-gesture-session';
import { DeliveredReviewExtras } from '../delivered-review-extras/delivered-review-extras';
import { DeliveredReviewLine } from '../delivered-review-line/delivered-review-line';
import { DeliveredReviewMovable } from '../delivered-review-movable/delivered-review-movable';
import { DeliveredReviewPreview } from '../delivered-review-preview/delivered-review-preview';
import {
  DeliveredReviewSearch,
  type SearchableLine,
} from '../delivered-review-search/delivered-review-search';

type Possible = Extract<DeliveredReviewPreviewView, { kind: 'possible' }>;

/** Le refus du serveur sur un bon qui porte un remplacement au prix d'origine. */
export const ORIGINAL_PRICE_LOCKED = 'delivery_notes.original_price_locked';

/** La durée du surlignage d'une ligne trouvée par la recherche (SPEC § 4). */
const FLASH_MS = 1_800;

function totalsOf(figures: DeliveredReviewFiguresView | null) {
  if (figures === null) {
    return null;
  }
  return {
    before: euros(figures.beforeCents),
    after: euros(figures.afterCents),
    diff: effectLabel(figures.diffCents),
    tone: amountTone(figures.diffCents),
  };
}

/** Ce que l'écran de confirmation montre, une fois la correction envoyée. */
interface Done {
  readonly outcome: GestureOutcome;
  readonly figures: DeliveredReviewFiguresView | null;
}

/**
 * **« Revoir le bon remis »**
 * (`documentation/commandes/back-office/revoir-le-bon-remis/`, SPEC et
 * maquette) : à gauche la saisie — la barre de recherche collante, ce qui
 * est vraiment parti ligne à ligne avec ses remplacements, les articles
 * livrés en plus, le motif commun ; à droite « Ce que paiera le client »,
 * HT, et « Valider la correction ». Sous 920 px la synthèse devient une
 * barre fixée en bas.
 *
 * Aucun montant n'est chiffré ici : tous viennent de l'aperçu serveur
 * (`figures`), relu après chaque changement ; pendant l'attente, les
 * anciens montants restent.
 *
 * Le dialogue ne se ferme que par la croix (`disableClose`). La saisie
 * s'enregistre au brouillon après une pause ; rouvrir reprend tout, et sans
 * brouillon à lui, il reprend ceux des trois anciens gestes du livré. Un bon
 * qui porte un remplacement au prix d'origine n'accepte plus que des articles
 * en plus : le premier aperçu refusé pour cette raison grise le reste.
 *
 * Les gestes commerciaux du bon s'ouvrent avec lui (`…/delivered-review/state`)
 * et se lisent sans droit particulier ; les poser, les changer, les retirer ou
 * en ramener d'une commande à part demande `b2b_accounting_adjustments_gesture:write`.
 * Tout cela vit dans {@link ReviewGestureSession}.
 */
@Component({
  selector: 'app-delivered-review-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeliveredReviewExtras,
    DeliveredReviewLine,
    DeliveredReviewMovable,
    DeliveredReviewPreview,
    DeliveredReviewSearch,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldLinkComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelHeaderComponent,
    NgTemplateOutlet,
  ],
  templateUrl: './delivered-review-dialog.html',
  styleUrl: './delivered-review-dialog.scss',
})
export class DeliveredReviewDialog implements FoldPanelContent<DeliveredGestureDialogData>, OnInit {
  static readonly foldPanel: FoldPanelDefaults = {
    side: 'center',
    width: 1200,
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  private readonly fourEyes = new FourEyesSetting();
  private nextKey = 1;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;

  /** « Valider la correction » ; « Proposer… » quand la validation à quatre yeux est allumée. */
  protected readonly submitLabel = computed(() =>
    this.fourEyes.enabled() === false ? 'Valider la correction' : 'Proposer la correction',
  );
  protected readonly barSubmitLabel = computed(() =>
    this.fourEyes.enabled() === false ? 'Valider' : 'Proposer',
  );
  protected readonly outcomeNote = computed(() =>
    this.fourEyes.enabled() === false
      ? 'Le bon repasse au pointage, puis part en facturation.'
      : 'Proposée, elle attend qu’une autre personne la valide, puis le bon repasse au pointage.',
  );
  protected readonly reasonOptions = DELIVERED_REVIEW_REASON_GROUPED_OPTIONS;
  /** Le geste commercial demande son propre droit ; le serveur le redemande à l'envoi. */
  protected readonly canGesture = computed(() =>
    this.permissions.can('b2b_accounting_adjustments_gesture:write'),
  );
  protected readonly reason = new AdjustmentReasonDraft<DeliveredReviewReasonCode>();

  protected readonly note = signal<HandedOverNote | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly rows = signal<readonly ReviewRowInput[]>([]);
  protected readonly extras = signal<readonly ExtraInput[]>([]);
  /** La phrase du verrou du prix d'origine ; `null` : le bon se corrige encore. */
  protected readonly locked = signal<string | null>(null);
  protected readonly dropped = signal<readonly string[]>([]);
  private readonly takenOver = signal<readonly DeliveredReviewTakenOverPayload[]>([]);
  protected readonly takenOverSentences = computed(() => this.takenOver().map(takenOverSentence));
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly catalog = signal<readonly CatalogItemView[] | 'failed' | null>(null);
  protected readonly onlyChanged = signal(false);
  protected readonly flashed = signal<string | null>(null);
  /** Le détail de la barre du bas (≤ 920 px) est déplié. */
  protected readonly sheetOpen = signal(false);
  protected readonly done = signal<Done | null>(null);

  protected readonly articles = computed(() => this.note()?.articles ?? []);

  protected readonly gestures: ReviewGestureSession = new ReviewGestureSession({
    canEdit: this.canGesture,
    articles: this.articles,
    rows: this.rows,
    extras: this.extras,
    reason: this.reason,
    locked: this.locked,
    view: () => this.preview.view(),
    previewError: () => this.preview.error(),
    shown: () => this.shown(),
  });
  private readonly state = this.gestures.state;
  private readonly input = computed(() =>
    reviewInputOf(this.state(), this.articles(), this.locked() !== null, this.gestures.context()),
  );
  private readonly previewKey = computed(() => previewKeyOf(this.input()));
  protected readonly preview = new KeyedPreview<DeliveredReviewPreviewView>(this.previewKey);
  protected readonly blocker = computed(() =>
    reviewBlocker(this.state(), this.articles(), this.locked() !== null, this.gestures.context()),
  );

  protected readonly possible = computed<Possible | null>(() => {
    const view = this.preview.view();
    return view?.kind === 'possible' ? view : null;
  });
  protected readonly refused = computed(() => {
    const view = this.preview.view();
    return view?.kind === 'refused' ? view.message : null;
  });
  /**
   * Le dernier aperçu lu, gardé pendant que le suivant se calcule : les
   * montants restent à l'écran plutôt que de clignoter. Jamais envoyé : la
   * proposition lit `possible()`, l'aperçu de la saisie.
   */
  private readonly lastPossible = signal<Possible | null>(null);
  private readonly shown = computed<Possible | null>(() =>
    this.previewKey() === null ? null : (this.possible() ?? this.lastPossible()),
  );
  protected readonly figures = computed<DeliveredReviewFiguresView | null>(
    () => this.shown()?.figures ?? null,
  );
  /** Ce que l'aperçu dit de chaque ligne du bon, par référence. */
  protected readonly lineFigures = computed(
    () =>
      new Map<string, DeliveredReviewNoteLineFiguresView>(
        (this.figures()?.lines ?? []).map((line) => [line.sku, line]),
      ),
  );
  /** Les remplaçants en partie offerts, du même aperçu que les montants. */
  protected readonly shares = computed(() =>
    replacementSharesOf(this.shown()?.supplementLines ?? []),
  );
  protected readonly extraEffects = computed(() =>
    (this.figures()?.extras ?? []).map((extra) => extra.effectCents),
  );

  /** Avant, Après, Écart : trois totaux du serveur, HT. */
  protected readonly totals = computed(() => totalsOf(this.figures()));
  /** Les mêmes, figés au moment de l'envoi, pour l'écran de confirmation. */
  protected readonly doneTotals = computed(() => totalsOf(this.done()?.figures ?? null));

  /** Les lignes du tableau, filtrées par « Lignes modifiées seulement ». */
  protected readonly visibleLines = computed(() => {
    const all = this.gestures.lines();
    return this.onlyChanged() ? all.filter((line) => line.altered) : all;
  });
  protected readonly hiddenSentence = computed(() => {
    const hidden = this.articles().length - this.visibleLines().length;
    return hidden > 0 ? hiddenLinesSentence(hidden) : null;
  });
  protected readonly searchable = computed<readonly SearchableLine[]>(() =>
    this.articles().map((article, index) => ({
      sku: article.sku,
      productName: article.productName,
      ordered: article.ordered,
      delivered:
        this.gestures.broughtBack().get(article.sku)?.delivered ??
        this.rows()[index]?.delivered ??
        article.handedOver,
      replaced: this.rows()[index]?.replacement != null,
    })),
  );

  // ── Le brouillon ──────────────────────────────────────────────────────────
  protected readonly draft = new AdjustmentDraftSession<DeliveredReviewDraftPayload>({
    read: () => this.api.draft(this.data().orderId),
    save: (request) => this.api.saveDraft(this.data().orderId, request),
    abandon: () => this.api.abandonDraft(this.data().orderId),
    payload: computed(() => this.gestures.draftOf(this.takenOver())),
    isEmpty: isEmptyReviewDraft,
    apply: (draft) => this.applyDraft(draft),
    held: this.saving,
    pauseMs: this.pauses.draftMs,
  });

  /** « ORD-1159 · SAS Les Tommeuses · BL-1159-1 · livré le 28 novembre ». */
  protected readonly intro = computed(() => {
    const note = this.note();
    const at = note?.handedOverAt ?? null;
    return [
      this.data().orderNumber,
      this.data().payerName,
      note?.noteNumber ?? null,
      at === null ? null : `livré le ${deliveredDay(at)}`,
    ]
      .filter((part) => part !== null)
      .join(' · ');
  });
  /** « Montants HT, sur la facture de décembre » : le mois du bon remis. */
  protected readonly month = computed(() => {
    const at = this.note()?.handedOverAt ?? null;
    return at === null ? null : invoiceMonth(at);
  });

  protected readonly canSubmit = computed(
    () =>
      this.possible() !== null &&
      this.blocker() === null &&
      !this.gestures.held() &&
      (this.gestures.automaticReason() !== null || !this.reason.tooLong()) &&
      !this.saving() &&
      !this.draft.saving(),
  );

  constructor() {
    effect(() => {
      const view = this.possible();
      if (view !== null) {
        this.lastPossible.set(view);
      }
    });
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

  /** Lit le bon remis — ses lignes, ses gestes —, puis le brouillon. */
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const orderId = this.data().orderId;
      const [note, state] = await Promise.all([this.notes.read(orderId), this.api.state(orderId)]);
      this.note.set(withOfferedShares(note, state.lines));
      this.gestures.context.set(state);
      this.rows.set(initialRows(note.articles, state));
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
    const taken = takeOverOldDrafts(drafts, this.articles(), this.nextKey, this.gestures.context());
    if (taken === null) {
      return;
    }
    this.nextKey += taken.state.extras.length;
    this.setState(taken.state);
    this.takenOver.set(taken.takenOver);
    this.dropped.set(taken.dropped.map(droppedChangeSentence));
  }

  private applyDraft(draft: DeliveredReviewDraftView | null): void {
    const payload = draft?.payload ?? {};
    const context = this.gestures.context();
    const restored = inputOfDraft(payload, this.articles(), this.nextKey, context);
    this.nextKey += restored.state.extras.length;
    this.setState(restored.state, payload);
    this.takenOver.set(restored.takenOver);
    this.dropped.set([...restored.dropped.map(droppedChangeSentence), ...restored.gestureWarnings]);
  }

  private setState(state: ReviewInputState, draft?: DeliveredReviewDraftPayload): void {
    this.rows.set(state.rows);
    this.extras.set(state.extras);
    this.gestures.restore(state.movedGestureOrders, draft);
    this.reason.code.set(state.reasonCode);
    this.reason.text.set(state.reason);
  }

  // ── La saisie ─────────────────────────────────────────────────────────────
  /** « + Ajouter un article » ou « + Ajouter en plus » : une ligne, puis on y descend. */
  protected addExtra(sku: string | null): void {
    const catalog = this.catalog();
    const items = Array.isArray(catalog) ? catalog : [];
    const item = sku === null ? items[0] : items.find((entry) => entry.sku === sku);
    this.extras.update((extras) => [
      ...extras,
      {
        key: this.nextKey++,
        sku: item?.sku ?? sku ?? '',
        unit: item?.saleUnit ?? 'piece',
        quantity: 1,
        reason: null,
      },
    ]);
    this.scrollTo('#drd-extras');
  }

  protected changeExtra({ key, patch }: ExtraChange): void {
    this.extras.update((extras) =>
      extras.map((extra) => (extra.key === key ? { ...extra, ...patch } : extra)),
    );
  }

  protected removeExtra(key: number): void {
    this.extras.update((extras) => extras.filter((extra) => extra.key !== key));
  }

  /** La recherche mène à une ligne : on la centre et on la surligne un instant. */
  protected goToLine(sku: string): void {
    this.onlyChanged.set(false);
    clearTimeout(this.flashTimer);
    this.flashed.set(sku);
    this.scrollTo(`[data-review-line="${CSS.escape(sku)}"]`);
    this.flashTimer = setTimeout(() => this.flashed.set(null), FLASH_MS);
  }

  protected goToReason(): void {
    this.sheetOpen.set(false);
    this.scrollTo('#drd-reason');
  }

  private scrollTo(selector: string): void {
    // Après le rendu : la ligne qu'on vient de montrer ou d'ajouter doit exister.
    setTimeout(() => {
      this.host.nativeElement
        .querySelector(selector)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  /** « Abandonner » : le brouillon passe abandonné, et le bon revient à son état d'origine. */
  protected async abandon(): Promise<void> {
    this.sheetOpen.set(false);
    if (this.draft.hasDraft()) {
      await this.draft.abandon();
      return;
    }
    this.applyDraft(null);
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

  /** Le verrou : le livré, les remplacements et les gestes reviennent au bon, et se grisent. */
  private lock(message: string): void {
    this.locked.set(message);
    this.gestures.resetRows();
  }

  protected async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const orderId = this.data().orderId;
    const subject = `delivered_review|${orderId}|${JSON.stringify(payload)}`;
    const figures = this.figures();
    this.saving.set(true);
    this.error.set(null);
    try {
      const outcome = await this.api.propose(orderId, payload, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.sheetOpen.set(false);
      this.done.set({ outcome: gestureOutcomeOf(outcome), figures });
    } catch (caught) {
      this.error.set(gestureErrorMessage(caught, 'La revue du bon n’a pas pu être envoyée.'));
    } finally {
      this.saving.set(false);
    }
  }

  /** La croix, ou « Fermer » après l'envoi : l'ouvreur apprend ce qui s'est passé. */
  protected close(): void {
    const done = this.done();
    if (done !== null) {
      this.ref.close(done.outcome);
    }
  }

  private payload(): ProposeDeliveredReviewPayload | null {
    const input = this.input();
    const view = this.possible();
    const automatic = this.gestures.automaticReason();
    const reasonCode = automatic?.code ?? this.reason.code();
    if (input === null || view === null || reasonCode === null) {
      return null;
    }
    const draft = this.draft.reference();
    return {
      ...input,
      reasonCode,
      reason: automatic?.text ?? this.reason.text().trim(),
      seen: view.seen,
      ...(draft === null ? {} : { draft }),
      takenOverDrafts: this.takenOver().map(({ id, revision }) => ({ id, revision })),
    };
  }
}
