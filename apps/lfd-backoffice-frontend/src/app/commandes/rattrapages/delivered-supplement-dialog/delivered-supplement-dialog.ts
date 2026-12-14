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
import {
  SUPPLEMENT_DRAFT_LINES_MAX,
  type AdjustmentDraftView,
  type CatalogItemView,
  type DeliveredSupplementPreviewView,
  type DeliveredSupplementReasonCode,
  type OrderSaleUnit,
  type ProposeDeliveredSupplementPayload,
} from '@lfd/contracts';
import { type SupplementDraftPayload } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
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
import { DELIVERED_SUPPLEMENT_REASON_OPTIONS } from '../delivered-adjustment-wording';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import { KeyedPreview } from '../keyed-preview';
import {
  emptySupplementLine,
  isEmptySupplementDraft,
  supplementDraftPayloadOf,
  supplementInputOfDraft,
  supplementLinesOf,
  supplementRowsOf,
  type SupplementInputState,
  type SupplementLineInput,
} from '../supplement-lines';
import { SupplementLine, type SupplementCatalogState } from '../supplement-line/supplement-line';
import { WITHOUT_MONEY_GUARDS } from '../without-money-wording';
import { SupplementPreview } from '../supplement-preview/supplement-preview';
import { WithoutMoneyRecap } from '../without-money-recap/without-money-recap';

type Possible = Extract<DeliveredSupplementPreviewView, { kind: 'possible' }>;

/**
 * **« Des articles en plus »** livrés sur un bon remis, jamais saisis (doc
 * d'état `le-pointage-et-les-rattrapages.md`) : une ligne par article — cherché
 * au catalogue, son unité, sa quantité —, puis le motif, une fois pour le
 * geste. Un article ne se dit qu'une fois : le serveur le refuse, l'écran le
 * dit avant.
 *
 * Un seul écran : dès que les lignes sont complètes, l'aperçu — le complément
 * au prix de la passation de l'origine, remis le jour de l'origine, sans
 * frais de port, ou le refus tel que le serveur le rédige — se relit après
 * une courte pause à chaque changement. « Proposer » envoie le `seen`
 * affiché ; il attend tant que l'aperçu se recalcule ou qu'il est refusé.
 *
 * La saisie est un brouillon partagé, rangé au serveur après une pause de
 * saisie. Un collègue qui l'a modifié entre-temps : il est rechargé, jamais
 * écrasé. Rien n'est écrit sur la commande : une autre personne valide.
 */
@Component({
  selector: 'app-delivered-supplement-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
    SupplementLine,
    SupplementPreview,
    WithoutMoneyRecap,
  ],
  templateUrl: './delivered-supplement-dialog.html',
  styleUrl: './delivered-supplement-dialog.scss',
})
export class DeliveredSupplementDialog
  implements FoldPanelContent<DeliveredGestureDialogData>, OnInit
{
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'lg', surface: 'solid' };

  readonly data = input.required<DeliveredGestureDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly catalogApi = inject(AdminCatalogService);
  private readonly ref = inject(FoldPanelRef<GestureOutcome>);
  private readonly pauses = inject(ADJUSTMENT_PAUSES);
  private readonly intents = new GestureIntents();
  /** Le bouton dit « Appliquer » ou « Proposer », selon la validation à quatre yeux. */
  private readonly fourEyes = new FourEyesSetting();
  protected readonly submitLabel = computed(() => gestureSubmitLabel(this.fourEyes.enabled()));
  private nextKey = 1;

  protected readonly reasonOptions = DELIVERED_SUPPLEMENT_REASON_OPTIONS;
  protected readonly maxLines = SUPPLEMENT_DRAFT_LINES_MAX;
  protected readonly reason = new AdjustmentReasonDraft<DeliveredSupplementReasonCode>();

  /** Le brouillon se lit avant que la saisie s'affiche. */
  protected readonly loading = signal(true);
  protected readonly lines = signal<readonly SupplementLineInput[]>([emptySupplementLine(0)]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /**
   * Le catalogue vendable, où l'on cherche l'article par son nom ou sa
   * référence ; `null` tant qu'il n'est pas lu, `'failed'` s'il ne se lit pas
   * — on retombe alors sur la saisie de la référence.
   */
  private readonly catalog = signal<readonly CatalogItemView[] | 'failed' | null>(null);
  protected readonly catalogState = computed<SupplementCatalogState>(() => {
    const catalog = this.catalog();
    return catalog === null ? 'loading' : catalog === 'failed' ? 'failed' : 'ready';
  });

  protected readonly subtitle = computed(
    () => `${this.data().orderNumber} — ${this.data().payerName}`,
  );

  /** Chaque ligne, et le catalogue où les articles des autres lignes sont grisés. */
  protected readonly rows = computed(() => {
    const catalog = this.catalog();
    return supplementRowsOf(this.lines(), Array.isArray(catalog) ? catalog : []);
  });
  protected readonly canAddLine = computed(() => this.lines().length < this.maxLines);

  private readonly state = computed<SupplementInputState>(() => ({
    lines: this.lines(),
    reasonCode: this.reason.code(),
    reason: this.reason.text(),
  }));

  /** Les articles saisis ; `null` tant qu'une ligne est incomplète ou qu'un article est dit deux fois. */
  private readonly articles = computed(() => supplementLinesOf(this.lines()));
  private readonly previewKey = computed(() => {
    const articles = this.articles();
    return articles === null ? null : JSON.stringify(articles);
  });
  protected readonly preview = new KeyedPreview<DeliveredSupplementPreviewView>(this.previewKey);

  protected readonly possible = computed<Possible | null>(() => {
    const view = this.preview.view();
    return view?.kind === 'possible' ? view : null;
  });
  /** L'origine est offerte ou interne : le complément l'est aussi, et l'aperçu dit ce qu'il vaut. */
  protected readonly withoutMoney = computed(() => this.possible()?.withoutMoney ?? null);
  protected readonly guard = computed(() =>
    this.withoutMoney() === null
      ? PROPOSAL_GESTURE_WORDS.supplement.guard
      : WITHOUT_MONEY_GUARDS.delivered_supplement,
  );
  protected readonly refused = computed(() => {
    const view = this.preview.view();
    return view?.kind === 'refused' ? view.message : null;
  });
  /** La saisie est complète, et son aperçu n'est pas encore là : en pause ou en lecture. */
  protected readonly simulating = computed(
    () =>
      this.previewKey() !== null && this.preview.view() === null && this.preview.error() === null,
  );

  // ── Le brouillon ──────────────────────────────────────────────────────────
  protected readonly draft = new AdjustmentDraftSession<SupplementDraftPayload>({
    read: () => this.api.supplementDraft(this.data().orderId),
    save: (request) => this.api.saveSupplementDraft(this.data().orderId, request),
    abandon: () => this.api.abandonSupplementDraft(this.data().orderId),
    payload: computed(() => supplementDraftPayloadOf(this.state())),
    isEmpty: isEmptySupplementDraft,
    apply: (draft) => this.applyDraft(draft),
    held: this.saving,
    pauseMs: this.pauses.draftMs,
  });

  /** « Proposer » : l'aperçu affiché dit la saisie, et le brouillon est à jour. */
  protected readonly canSubmit = computed(
    () =>
      this.possible() !== null && this.reason.complete() && !this.saving() && !this.draft.saving(),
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

  /** Lit le brouillon ; un échec se dit, et la saisie part vide. */
  private async load(): Promise<void> {
    await this.draft.load();
    this.loading.set(false);
  }

  /** Pose le brouillon lu dans la saisie ; `null` : une saisie vide. */
  private applyDraft(draft: AdjustmentDraftView<SupplementDraftPayload> | null): void {
    const state = supplementInputOfDraft(draft?.payload ?? {}, this.nextKey);
    this.nextKey += state.lines.length;
    this.lines.set(state.lines);
    this.reason.code.set(state.reasonCode);
    this.reason.text.set(state.reason);
  }

  // ── Les lignes ────────────────────────────────────────────────────────────
  protected addLine(): void {
    if (this.canAddLine()) {
      this.lines.update((lines) => [...lines, emptySupplementLine(this.nextKey++)]);
    }
  }

  protected removeLine(key: number): void {
    this.lines.update((lines) =>
      lines.length > 1 ? lines.filter((line) => line.key !== key) : lines,
    );
  }

  /** Un produit choisi : sa référence, et son unité de vente — qu'on peut encore changer. */
  protected chooseArticle(key: number, sku: string): void {
    const catalog = this.catalog();
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    this.patch(key, (line) => ({ ...line, sku, saleUnit: item?.saleUnit ?? 'piece' }));
  }

  protected typeArticle(key: number, sku: string): void {
    this.patch(key, (line) => ({ ...line, sku }));
  }

  protected chooseUnit(key: number, saleUnit: OrderSaleUnit): void {
    this.patch(key, (line) => ({ ...line, saleUnit }));
  }

  protected setQuantity(key: number, quantity: number | null): void {
    this.patch(key, (line) => ({ ...line, quantity }));
  }

  private patch(key: number, change: (line: SupplementLineInput) => SupplementLineInput): void {
    this.lines.update((lines) => lines.map((line) => (line.key === key ? change(line) : line)));
  }

  // ── L'aperçu et la proposition ────────────────────────────────────────────
  protected async readPreview(): Promise<void> {
    const articles = this.articles();
    if (articles === null) {
      return;
    }
    const orderId = this.data().orderId;
    await this.preview.read(
      () => this.api.previewSupplement(orderId, articles),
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
      const outcome = await this.api.proposeSupplement(
        orderId,
        payload,
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.ref.close(gestureOutcomeOf(outcome));
    } catch (caught) {
      this.error.set(gestureErrorMessage(caught, 'Le complément n’a pas pu être proposé.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  private payload(): ProposeDeliveredSupplementPayload | null {
    const lines = this.articles();
    const view = this.possible();
    const reasonCode = this.reason.code();
    if (lines === null || view === null || reasonCode === null) {
      return null;
    }
    const draft = this.draft.reference();
    return {
      lines,
      reasonCode,
      reason: this.reason.text().trim(),
      seen: view.seen,
      ...(draft === null ? {} : { draft }),
    };
  }
}
