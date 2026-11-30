import { HttpErrorResponse } from '@angular/common/http';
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
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import type {
  CatalogItemView,
  DeliveredCorrectionLineView,
  OrderSaleUnit,
  ProposeSubstitutionPayload,
  SubstitutionDraftView,
  SubstitutionPreviewView,
  SubstitutionPricing,
  SubstitutionReasonCode,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldComboboxComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldFieldsetComponent,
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
  type FoldSelectOption,
  type FoldTableColumn,
} from 'fold-ng';

import { AdminCatalogService } from '../../../commandes/catalog.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { AdjustmentReasonDraft } from '../../adjustment-reason-draft';
import { PROPOSAL_GESTURE_WORDS } from '../../adjustment-proposal-wording';
import {
  billableChange,
  quantityFieldLabel,
  SALE_UNIT_OPTIONS,
  SUBSTITUTION_PRICING_LABELS,
  SUBSTITUTION_PRICING_OPTIONS,
  SUBSTITUTION_REASON_OPTIONS,
} from '../../delivered-adjustment-wording';
import type { DeliveredGestureDialogData } from '../../delivered-gesture';
import type { HandedOverNote } from '../../handed-over-note';
import { HandedOverNoteService } from '../../handed-over-note.service';
import { euros, signedEuros } from '../../invoice-dossier-format';
import { KeyedPreview } from '../../keyed-preview';
import {
  articlesOf,
  completed,
  draftPayloadOf,
  emptyLine,
  inputOfDraft,
  SUBSTITUTION_PAUSES,
  type SubstitutionInputState,
  type SubstitutionLineInput,
} from '../../substitution-lines';
import { SupplementPreview } from '../supplement-preview/supplement-preview';

type Possible = Extract<SubstitutionPreviewView, { kind: 'possible' }>;

const CORRECTION_COLUMNS: readonly FoldTableColumn<DeliveredCorrectionLineView>[] = [
  { key: 'article', label: 'Article', value: (line) => line.productName },
  {
    key: 'before',
    label: 'Remis',
    numeric: true,
    value: (line) => saleQuantityLabel(line.quantityBefore, line.saleUnit),
  },
  {
    key: 'after',
    label: 'Corrigé',
    numeric: true,
    value: (line) => saleQuantityLabel(line.quantityAfter, line.saleUnit),
  },
  {
    key: 'totalAfter',
    label: 'HT corrigé',
    numeric: true,
    value: (line) => euros(line.lineTotalAfterCents),
  },
];

/** Une ligne de la saisie, et ce que l'écran en tire. */
interface LineRow {
  readonly line: SubstitutionLineInput;
  readonly position: number;
  readonly replacedQuantityLabel: string;
  readonly replacedMax: number | undefined;
  readonly replacementQuantityLabel: string;
}

const CONFLICT = 409;
const TIME = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/**
 * **« Un article remplacé »** sur un bon remis (plan
 * `plan-prix-du-remplacement.md`, § 6.6) : une liste de lignes — l'article
 * remplacé parmi les lignes parties du bon et sa quantité, le remplaçant
 * cherché au catalogue, son unité et sa quantité, « Remplacement complet » —,
 * puis le prix et le motif, une fois pour le geste.
 *
 * Un seul écran : dès que les lignes sont complètes, la simulation se relit
 * après une courte pause à chaque changement, sous la saisie. « Proposer »
 * envoie le `seen` affiché ; il attend tant qu'elle se recalcule ou qu'elle
 * est refusée.
 *
 * La saisie est un brouillon partagé, rangé au serveur après une pause de
 * saisie (§ 6.4). Un collègue qui l'a modifié entre-temps : il est rechargé,
 * jamais écrasé. Rien n'est écrit sur la commande : une autre personne valide.
 */
@Component({
  selector: 'app-substitution-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldComboboxComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldFieldsetComponent,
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
  templateUrl: './substitution-dialog.html',
  styleUrl: './substitution-dialog.scss',
})
export class SubstitutionDialog implements FoldPanelContent<DeliveredGestureDialogData>, OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'lg', surface: 'solid' };

  readonly data = input.required<DeliveredGestureDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly notes = inject(HandedOverNoteService);
  private readonly catalogApi = inject(AdminCatalogService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly pauses = inject(SUBSTITUTION_PAUSES);
  private readonly intents = new GestureIntents();
  private nextKey = 1;

  protected readonly reasonOptions = SUBSTITUTION_REASON_OPTIONS;
  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly pricingOptions = SUBSTITUTION_PRICING_OPTIONS;
  protected readonly correctionColumns = CORRECTION_COLUMNS;
  protected readonly lineKey = (line: DeliveredCorrectionLineView): string => line.sku;
  protected readonly guard = PROPOSAL_GESTURE_WORDS.substitution.guard;
  protected readonly reason = new AdjustmentReasonDraft<SubstitutionReasonCode>();

  protected readonly note = signal<HandedOverNote | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly lines = signal<readonly SubstitutionLineInput[]>([emptyLine(0)]);
  /** Le prix du remplaçant : `null` tant que l'équipe n'a pas choisi. */
  protected readonly pricing = signal<SubstitutionPricing | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /**
   * Le catalogue vendable, où l'on cherche le remplaçant par son nom ou sa
   * référence ; `null` tant qu'il n'est pas lu, `'failed'` s'il ne se lit pas
   * — on retombe alors sur la saisie de la référence.
   */
  protected readonly catalog = signal<readonly CatalogItemView[] | 'failed' | null>(null);
  protected readonly replacementOptions = computed<readonly FoldSelectOption<string>[]>(() => {
    const catalog = this.catalog();
    return Array.isArray(catalog)
      ? catalog.map((item) => ({ value: item.sku, label: `${item.name} (${item.sku})` }))
      : [];
  });

  protected readonly subtitle = computed(
    () => `${this.data().orderNumber} — ${this.data().payerName}`,
  );

  /** Les lignes du bon remis qu'un remplacement peut viser : celles qui sont parties. */
  private readonly onNote = computed(() =>
    (this.note()?.articles ?? []).filter((article) => article.handedOver > 0),
  );
  protected readonly replacedOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.onNote().map((article) => ({
      value: article.sku,
      label: `${article.productName} — ${saleQuantityLabel(article.handedOver, article.saleUnit)} sur le bon remis`,
    })),
  );

  protected readonly rows = computed<readonly LineRow[]>(() =>
    this.lines().map((line, index) => {
      const replaced = this.onNote().find((article) => article.sku === line.replacedSku);
      return {
        line,
        position: index + 1,
        replacedQuantityLabel:
          replaced === undefined
            ? 'Quantité remplacée'
            : quantityFieldLabel(
                `Quantité remplacée de ${replaced.productName}`,
                replaced.saleUnit,
              ),
        replacedMax: replaced?.handedOver,
        replacementQuantityLabel:
          line.replacementUnit === 'weight'
            ? 'Quantité du remplaçant, en grammes'
            : 'Quantité du remplaçant',
      };
    }),
  );

  private readonly state = computed<SubstitutionInputState>(() => ({
    lines: this.lines(),
    pricing: this.pricing(),
    reasonCode: this.reason.code(),
    reason: this.reason.text(),
  }));

  /** Ce qui a été remplacé, par quoi et à quel prix ; `null` tant que la saisie est incomplète. */
  private readonly articles = computed(() => articlesOf(this.state(), this.onNote()));
  private readonly previewKey = computed(() => {
    const articles = this.articles();
    return articles === null ? null : JSON.stringify(articles);
  });
  protected readonly preview = new KeyedPreview<SubstitutionPreviewView>(this.previewKey);

  protected readonly possible = computed<Possible | null>(() => {
    const view = this.preview.view();
    return view?.kind === 'possible' ? view : null;
  });
  protected readonly refused = computed(() => {
    const view = this.preview.view();
    return view?.kind === 'refused' ? view.message : null;
  });
  /** La saisie est complète, et sa simulation n'est pas encore là : en pause ou en lecture. */
  protected readonly simulating = computed(
    () =>
      this.previewKey() !== null && this.preview.view() === null && this.preview.error() === null,
  );
  protected readonly noteChange = computed(() => {
    const view = this.possible();
    return view === null
      ? ''
      : `${billableChange(view.seen.correction.billableBeforeCents, view.seen.correction.billableAfterCents)} TTC`;
  });
  protected readonly pricingLabel = computed(() => {
    const view = this.possible();
    return view === null ? '' : SUBSTITUTION_PRICING_LABELS[view.seen.pricing];
  });
  /**
   * Ce que le client paie, avant → après, et l'écart — ou « la même chose ».
   *
   * Au prix d'origine, une remise posée ramène la base HT de la facture du
   * mois exactement à celle d'avant : le client paie la même chose sur sa
   * facture, au centime. Les TTC des bons, eux, s'arrondissent autrement
   * (sur chaque bon) et peuvent montrer un centime d'écart : on ne les montre
   * pas dans ce cas, ils diraient faux.
   */
  protected readonly clientChange = computed(() => {
    const view = this.possible();
    if (view === null) {
      return '';
    }
    const before = view.seen.correction.billableBeforeCents;
    const gap = view.totalAfterCents - before;
    if (view.seen.pricing === 'as_ordered' && (view.seen.ceilingCents > 0 || gap === 0)) {
      return 'Le client paie la même chose sur sa facture du mois';
    }
    return `${billableChange(before, view.totalAfterCents)} TTC (écart ${signedEuros(gap)})`;
  });

  // ── Le brouillon ──────────────────────────────────────────────────────────
  private readonly draftId = signal<string | null>(null);
  private readonly revision = signal(0);
  /** Le brouillon a été lu : avant, rien ne s'enregistre (on écraserait ce qu'on n'a pas vu). */
  private readonly draftReady = signal(false);
  private readonly draftJson = computed(() => JSON.stringify(draftPayloadOf(this.state())));
  private readonly lastSaved = signal(this.draftJson());
  protected readonly draftSaving = signal(false);
  protected readonly savedAt = signal<string | null>(null);
  protected readonly draftError = signal<string | null>(null);
  protected readonly noteChanged = signal(false);
  protected readonly hasDraft = computed(() => this.draftId() !== null);
  protected readonly draftStatus = computed(() => {
    if (this.draftSaving()) {
      return 'Enregistrement…';
    }
    const at = this.savedAt();
    return at === null ? '' : `Brouillon enregistré à ${at}`;
  });

  /** « Proposer » : la simulation affichée dit la saisie, et le brouillon est à jour. */
  protected readonly canSubmit = computed(
    () =>
      this.possible() !== null && this.reason.complete() && !this.saving() && !this.draftSaving(),
  );

  constructor() {
    // La simulation suit la saisie, après une pause : pas à chaque frappe.
    effect((onCleanup) => {
      if (this.previewKey() === null) {
        return;
      }
      const timer = setTimeout(() => void this.readPreview(), this.pauses.previewMs);
      onCleanup(() => clearTimeout(timer));
    });
    // Le brouillon s'enregistre après une pause de saisie.
    effect((onCleanup) => {
      const json = this.draftJson();
      if (!this.draftReady() || this.draftSaving() || this.saving() || json === this.lastSaved()) {
        return;
      }
      const timer = setTimeout(() => void this.saveDraft(), this.pauses.draftMs);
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

  /** Lit le bon remis — les lignes parmi lesquelles choisir —, puis le brouillon. */
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.note.set(await this.notes.read(this.data().orderId));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le bon remis de cette commande est illisible.'));
      this.loading.set(false);
      return;
    }
    await this.loadDraft();
    this.loading.set(false);
  }

  private async loadDraft(): Promise<void> {
    try {
      const { draft } = await this.api.substitutionDraft(this.data().orderId);
      this.applyDraft(draft);
    } catch (caught) {
      this.draftError.set(httpErrorMessage(caught, 'Le brouillon n’a pas pu être lu.'));
    } finally {
      this.draftReady.set(true);
    }
  }

  /** Pose le brouillon lu dans la saisie ; `null` : une saisie vide. */
  private applyDraft(draft: SubstitutionDraftView | null): void {
    const state = inputOfDraft(draft?.payload ?? {}, this.onNote(), this.nextKey);
    this.nextKey += state.lines.length;
    this.lines.set(state.lines);
    this.pricing.set(state.pricing);
    this.reason.code.set(state.reasonCode);
    this.reason.text.set(state.reason);
    this.draftId.set(draft?.id ?? null);
    this.revision.set(draft?.revision ?? 0);
    this.noteChanged.set(draft?.noteChanged ?? false);
    this.savedAt.set(draft === null ? null : TIME.format(new Date(draft.updatedAt)));
    this.lastSaved.set(this.draftJson());
  }

  private async saveDraft(): Promise<void> {
    const json = this.draftJson();
    const payload = draftPayloadOf(this.state());
    this.draftSaving.set(true);
    try {
      const saved = await this.api.saveSubstitutionDraft(this.data().orderId, {
        revision: this.revision(),
        payload,
      });
      this.draftId.set(saved.id);
      this.revision.set(saved.revision);
      this.savedAt.set(TIME.format(new Date()));
      this.draftError.set(null);
      this.lastSaved.set(json);
    } catch (caught) {
      this.draftError.set(httpErrorMessage(caught, 'Le brouillon n’a pas pu être enregistré.'));
      if (caught instanceof HttpErrorResponse && caught.status === CONFLICT) {
        await this.reloadDraft();
      } else {
        // Pas de nouvel essai tant que la saisie ne change pas.
        this.lastSaved.set(json);
      }
    } finally {
      this.draftSaving.set(false);
    }
  }

  /** Un collègue a modifié le brouillon : on lit le sien, sans l'écraser. */
  private async reloadDraft(): Promise<void> {
    try {
      const { draft } = await this.api.substitutionDraft(this.data().orderId);
      this.applyDraft(draft);
    } catch {
      this.lastSaved.set(this.draftJson());
    }
  }

  /** « Abandonner le brouillon » : il passe abandonné, et la saisie repart vide. */
  protected async abandonDraft(): Promise<void> {
    this.draftSaving.set(true);
    try {
      await this.api.abandonSubstitutionDraft(this.data().orderId);
      this.draftError.set(null);
      this.applyDraft(null);
    } catch (caught) {
      this.draftError.set(httpErrorMessage(caught, 'Le brouillon n’a pas pu être abandonné.'));
    } finally {
      this.draftSaving.set(false);
    }
  }

  // ── Les lignes ────────────────────────────────────────────────────────────
  protected addLine(): void {
    this.lines.update((lines) => [...lines, emptyLine(this.nextKey++)]);
  }

  protected removeLine(key: number): void {
    this.lines.update((lines) =>
      lines.length > 1 ? lines.filter((line) => line.key !== key) : lines,
    );
  }

  protected chooseReplaced(key: number, sku: string): void {
    this.patch(key, (line) => ({ ...line, replacedSku: sku, replacedQuantity: null }));
  }

  /** Un produit choisi : sa référence, et son unité de vente — qu'on peut encore changer. */
  protected chooseReplacement(key: number, sku: string): void {
    const catalog = this.catalog();
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    this.patch(key, (line) => ({
      ...line,
      replacementSku: sku,
      replacementUnit: item?.saleUnit ?? 'piece',
    }));
  }

  protected typeReplacement(key: number, sku: string): void {
    this.patch(key, (line) => ({ ...line, replacementSku: sku }));
  }

  protected chooseUnit(key: number, unit: OrderSaleUnit): void {
    this.patch(key, (line) => ({ ...line, replacementUnit: unit }));
  }

  /** Changer une quantité à la main décoche « Remplacement complet ». */
  protected setReplacedQuantity(key: number, quantity: number | null): void {
    this.patch(key, (line) => ({ ...line, replacedQuantity: quantity, complete: false }), false);
  }

  protected setReplacementQuantity(key: number, quantity: number | null): void {
    this.patch(key, (line) => ({ ...line, replacementQuantity: quantity, complete: false }), false);
  }

  protected setComplete(key: number, complete: boolean): void {
    this.patch(key, (line) => ({ ...line, complete }));
  }

  /** Change une ligne ; une ligne « complète » se recompose sur le bon. */
  private patch(
    key: number,
    change: (line: SubstitutionLineInput) => SubstitutionLineInput,
    recomplete = true,
  ): void {
    this.lines.update((lines) =>
      lines.map((line) => {
        if (line.key !== key) {
          return line;
        }
        const next = change(line);
        if (!recomplete) {
          return next;
        }
        return completed(
          next,
          this.onNote().find((article) => article.sku === next.replacedSku),
        );
      }),
    );
  }

  // ── La simulation et la proposition ───────────────────────────────────────
  protected async readPreview(): Promise<void> {
    const articles = this.articles();
    if (articles === null) {
      return;
    }
    const orderId = this.data().orderId;
    await this.preview.read(
      () => this.api.previewSubstitution(orderId, articles),
      'La simulation n’a pas pu être lue.',
    );
  }

  /** « Proposer » : le `seen` de la simulation affichée, sous la clé de ce geste précis. */
  protected async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const orderId = this.data().orderId;
    const subject = `substitution|${orderId}|${JSON.stringify(payload)}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.proposeSubstitution(orderId, payload, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Le remplacement n’a pas pu être proposé.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  private payload(): ProposeSubstitutionPayload | null {
    const articles = this.articles();
    const view = this.possible();
    const reasonCode = this.reason.code();
    if (articles === null || view === null || reasonCode === null) {
      return null;
    }
    const draftId = this.draftId();
    return {
      ...articles,
      reasonCode,
      reason: this.reason.text().trim(),
      seen: view.seen,
      ...(draftId === null ? {} : { draft: { id: draftId, revision: this.revision() } }),
    };
  }
}
