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
  SubstitutionArticlesPayload,
  SubstitutionPreviewView,
  SubstitutionReasonCode,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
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
  SUBSTITUTION_REASON_OPTIONS,
} from '../../delivered-adjustment-wording';
import type { DeliveredGestureDialogData } from '../../delivered-gesture';
import type { HandedOverNote } from '../../handed-over-note';
import { HandedOverNoteService } from '../../handed-over-note.service';
import { euros } from '../../invoice-dossier-format';
import { KeyedPreview } from '../../keyed-preview';
import { SupplementPreview } from '../supplement-preview/supplement-preview';

/** Le temps de laisser la frappe se poser avant de lire l'aperçu de lui-même. */
const AUTO_PREVIEW_DELAY_MS = 400;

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

/**
 * **« Un article remplacé »** sur un bon remis (plan
 * `le-pointage-et-les-rattrapages.md`, partie 7, révisé par le § 36) :
 * l'article remplacé, parmi les lignes du bon remis, et sa quantité ; le
 * remplaçant, par sa référence, son unité et sa quantité ; le motif, sa
 * précision, et l'aperçu — la baisse du bon remis, le complément au prix de
 * la passation, la remise de plafond s'il y en a une, ce que le client
 * paiera avant et après — ou le refus tel que le serveur le rédige.
 *
 * L'aperçu se lit à la demande ; une saisie changée le fait disparaître, et
 * une réponse arrivée après un autre changement est jetée. « Proposer »
 * envoie le `seen` de l'aperçu affiché, sous une clé tirée du contenu du
 * geste. Rien n'est écrit ici : une autre personne valide.
 */
@Component({
  selector: 'app-substitution-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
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
  private readonly intents = new GestureIntents();

  protected readonly reasonOptions = SUBSTITUTION_REASON_OPTIONS;
  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly correctionColumns = CORRECTION_COLUMNS;
  protected readonly lineKey = (line: DeliveredCorrectionLineView): string => line.sku;
  protected readonly guard = PROPOSAL_GESTURE_WORDS.substitution.guard;
  protected readonly reason = new AdjustmentReasonDraft<SubstitutionReasonCode>();

  protected readonly note = signal<HandedOverNote | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly replacedSku = signal<string | null>(null);
  protected readonly replacedQuantity = signal<number | null>(null);
  protected readonly replacementSku = signal('');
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
  protected readonly replacementUnit = signal<OrderSaleUnit>('piece');
  protected readonly replacementQuantity = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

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
  private readonly replaced = computed(
    () => this.onNote().find((article) => article.sku === this.replacedSku()) ?? null,
  );
  protected readonly replacedQuantityLabel = computed(() => {
    const replaced = this.replaced();
    return replaced === null
      ? 'Quantité remplacée'
      : quantityFieldLabel(`Quantité remplacée de ${replaced.productName}`, replaced.saleUnit);
  });
  protected readonly replacedMax = computed(() => this.replaced()?.handedOver);
  protected readonly replacementQuantityLabel = computed(() =>
    this.replacementUnit() === 'weight'
      ? 'Quantité du remplaçant, en grammes'
      : 'Quantité du remplaçant',
  );

  /** Ce qui a été remplacé, et par quoi ; `null` tant que la saisie est incomplète. */
  private readonly articles = computed<SubstitutionArticlesPayload | null>(() => {
    const replaced = this.replaced();
    const replacedQuantity = this.replacedQuantity();
    const sku = this.replacementSku().trim();
    const quantity = this.replacementQuantity();
    if (
      replaced === null ||
      replacedQuantity === null ||
      replacedQuantity < 1 ||
      replacedQuantity > replaced.handedOver ||
      sku === '' ||
      quantity === null ||
      quantity < 1
    ) {
      return null;
    }
    return {
      replaced: { sku: replaced.sku, quantity: replacedQuantity },
      replacement: { sku, quantity, saleUnit: this.replacementUnit() },
    };
  });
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
  protected readonly noteChange = computed(() => {
    const view = this.possible();
    return view === null
      ? ''
      : `${billableChange(view.seen.correction.billableBeforeCents, view.seen.correction.billableAfterCents)} TTC`;
  });
  protected readonly clientChange = computed(() => {
    const view = this.possible();
    return view === null
      ? ''
      : `${billableChange(view.seen.correction.billableBeforeCents, view.totalAfterCents)} TTC`;
  });

  protected readonly canPreview = computed(
    () => this.articles() !== null && !this.preview.previewing() && !this.saving(),
  );
  /**
   * Pourquoi « Proposer » attend encore — dit sous le bouton : un bouton gris
   * sans raison se lit comme une panne. `null` : rien ne manque.
   */
  protected readonly waitingFor = computed<string | null>(() => {
    if (this.articles() === null) {
      return 'Choisissez l’article remplacé, sa quantité, le remplaçant et sa quantité.';
    }
    if (this.preview.previewing()) {
      return 'Lecture de l’aperçu…';
    }
    if (this.refused() !== null || this.preview.error() !== null) {
      return 'L’aperçu refuse ce remplacement : voir le message ci-dessus.';
    }
    if (this.possible() === null) {
      return 'L’aperçu n’est pas encore lu.';
    }
    if (!this.reason.complete()) {
      return 'Choisissez un motif.';
    }
    return null;
  });

  protected readonly canSubmit = computed(
    () =>
      this.possible() !== null &&
      this.reason.complete() &&
      !this.preview.previewing() &&
      !this.saving(),
  );

  /**
   * L'aperçu se lit de lui-même dès que la saisie est complète, une fois la
   * frappe posée ; « Lire l'aperçu » reste pour le relire.
   */
  constructor() {
    effect((onCleanup) => {
      if (this.previewKey() === null) {
        return;
      }
      const timer = setTimeout(() => void this.readPreview(), AUTO_PREVIEW_DELAY_MS);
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

  /** Un produit choisi : sa référence, et son unité de vente — qu'on peut encore changer. */
  protected chooseReplacement(sku: string): void {
    this.replacementSku.set(sku);
    const catalog = this.catalog();
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    this.replacementUnit.set(item?.saleUnit ?? 'piece');
  }

  /** Lit la commande et son bon remis : les lignes parmi lesquelles choisir l'article remplacé. */
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.note.set(await this.notes.read(this.data().orderId));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le bon remis de cette commande est illisible.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected chooseReplaced(sku: string): void {
    this.replacedSku.set(sku);
    this.replacedQuantity.set(null);
  }

  protected async readPreview(): Promise<void> {
    const articles = this.articles();
    if (articles === null) {
      return;
    }
    const orderId = this.data().orderId;
    await this.preview.read(
      () => this.api.previewSubstitution(orderId, articles),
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
    return { ...articles, reasonCode, reason: this.reason.text().trim(), seen: view.seen };
  }
}
