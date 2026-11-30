import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
  PreviewSubstitutionPayload,
  ProposeSubstitutionPayload,
  SubstitutionPreviewView,
  SubstitutionPricing,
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
  SUBSTITUTION_PRICING_LABELS,
  SUBSTITUTION_PRICING_OPTIONS,
  SUBSTITUTION_REASON_OPTIONS,
} from '../../delivered-adjustment-wording';
import type { DeliveredGestureDialogData } from '../../delivered-gesture';
import type { HandedOverNote } from '../../handed-over-note';
import { HandedOverNoteService } from '../../handed-over-note.service';
import { euros, signedEuros } from '../../invoice-dossier-format';
import { KeyedPreview } from '../../keyed-preview';
import { SupplementPreview } from '../supplement-preview/supplement-preview';

type Possible = Extract<SubstitutionPreviewView, { kind: 'possible' }>;

/** La saisie, puis le récapitulatif que « Proposer » ouvre dans le même panneau. */
type Step = 'input' | 'summary';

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
 * remplaçant, par sa référence, son unité et sa quantité ; le prix (plan
 * `plan-prix-du-remplacement.md`, § 3 — sans défaut) ; le motif et sa
 * précision.
 *
 * « Proposer » lit l'aperçu et ouvre le récapitulatif dans le même panneau :
 * ce que le bon perd, ce que le complément ajoute, la remise s'il y en a une,
 * le prix choisi, ce que le client paie avant et après — ou le refus tel que
 * le serveur le rédige. « Modifier » revient à la saisie sans rien perdre ;
 * « Valider la proposition » envoie le `seen` affiché, sous une clé tirée du
 * contenu du geste. Rien n'est écrit ici : une autre personne valide.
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
  protected readonly pricingOptions = SUBSTITUTION_PRICING_OPTIONS;
  protected readonly correctionColumns = CORRECTION_COLUMNS;
  protected readonly lineKey = (line: DeliveredCorrectionLineView): string => line.sku;
  protected readonly guard = PROPOSAL_GESTURE_WORDS.substitution.guard;
  protected readonly reason = new AdjustmentReasonDraft<SubstitutionReasonCode>();

  protected readonly step = signal<Step>('input');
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
  /** Le prix du remplaçant : `null` tant que l'équipe n'a pas choisi. */
  protected readonly pricing = signal<SubstitutionPricing | null>(null);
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

  /** Ce qui a été remplacé, par quoi et à quel prix ; `null` tant que la saisie est incomplète. */
  private readonly articles = computed<PreviewSubstitutionPayload | null>(() => {
    const replaced = this.replaced();
    const replacedQuantity = this.replacedQuantity();
    const sku = this.replacementSku().trim();
    const quantity = this.replacementQuantity();
    const pricing = this.pricing();
    if (
      pricing === null ||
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
      lines: [
        {
          replaced: { sku: replaced.sku, quantity: replacedQuantity },
          replacement: { sku, quantity, saleUnit: this.replacementUnit() },
        },
      ],
      pricing,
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

  /** La saisie est complète : « Proposer » peut lire l'aperçu. */
  protected readonly canPropose = computed(
    () => this.articles() !== null && this.reason.complete() && !this.saving(),
  );

  protected readonly canSubmit = computed(
    () =>
      this.step() === 'summary' &&
      this.possible() !== null &&
      this.reason.complete() &&
      !this.preview.previewing() &&
      !this.saving(),
  );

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

  /** « Proposer » : ouvre le récapitulatif et y lit l'aperçu de la saisie. */
  protected async propose(): Promise<void> {
    if (!this.canPropose()) {
      return;
    }
    this.error.set(null);
    this.step.set('summary');
    await this.readPreview();
  }

  /** « Modifier » : retour à la saisie, telle qu'elle était. */
  protected edit(): void {
    this.error.set(null);
    this.step.set('input');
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

  /** « Valider la proposition » : le `seen` de l'aperçu affiché, sous la clé de ce geste précis. */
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
