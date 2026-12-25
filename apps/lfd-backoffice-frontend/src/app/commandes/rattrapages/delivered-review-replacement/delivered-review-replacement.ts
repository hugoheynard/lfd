import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type {
  CatalogItemView,
  DeliveredReviewNoteLineFiguresView,
  OrderSaleUnit,
  SubstitutionPricing,
} from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  FoldLinkComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { HandedOverArticle } from '../handed-over-note';
import {
  closeReplacement,
  setReplacedQuantity,
  setReplacementQuantity,
  type ReplacementInput,
  type ReviewRowChange,
  type ReviewRowInput,
} from '../delivered-review-input';
import { offerKept } from '../delivered-review-gestures';
import { shareLabelOf, type ReplacementShare } from '../replacement-shares';
import { SALE_UNIT_OPTIONS } from '../delivered-adjustment-wording';
import {
  amountTone,
  effectLabel,
  ledgerEntryLabel,
  pluralName,
  quantityOf,
  unitPriceShort,
  type AmountTone,
} from '../delivered-review-wording';
import { euros } from '../../../comptabilite/invoice-dossier-format';

const GONE = 'gone';
const PRICINGS: readonly SubstitutionPricing[] = ['as_ordered', 'replacement'];
const KEPT = 'kept';

/** Une ligne du détail chiffré : son libellé, son montant signé et son ton. */
interface LedgerRow {
  readonly label: string;
  readonly amount: string;
  readonly tone: AmountTone;
}

let nextId = 0;

/** Ce que le bloc lit le temps que la ligne le retire, une fois le remplacement refermé. */
const CLOSED: ReplacementInput = {
  replacedQuantity: null,
  originalKept: false,
  replacementSku: '',
  replacementUnit: 'piece',
  replacementQuantity: null,
  pricing: 'as_ordered',
};

/**
 * **Le bloc de remplacement**, déplié sous la ligne (SPEC § 4,
 * « Remplacement »), dans l'ordre exact : le remplaçant et sa quantité ;
 * « les originaux sont-ils chez le client ? » ; s'ils manquent, combien —
 * lu sur le serveur, qui le déduit de « Parti » — et à quel prix facturer
 * les remplaçants ; le détail chiffré ; « Ce n'était pas
 * un remplacement ». Laissés au client, les originaux peuvent être offerts :
 * le bouton ajoute un geste « offert » à la ligne. Ce qui remplace un article offert est
 * offert : le bloc le dit, et ne demande aucun prix quand rien ne se paie. Les montants des cartes et du détail sont ceux de
 * l'aperçu serveur.
 */
@Component({
  selector: 'app-delivered-review-replacement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldComboboxComponent,
    FoldInputComponent,
    FoldLinkComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './delivered-review-replacement.html',
  styleUrl: './delivered-review-replacement.scss',
  host: { '[attr.data-review-replacement]': 'article().sku' },
})
export class DeliveredReviewReplacement {
  readonly article = input.required<HandedOverArticle>();
  readonly row = input.required<ReviewRowInput>();
  readonly figures = input<DeliveredReviewNoteLineFiguresView | null>(null);
  /** La part offerte du remplaçant, lue à l'aperçu ; `null` : tout se facture. */
  readonly share = input<ReplacementShare | null>(null);
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  readonly disabled = input(false);
  /** Le refus de l'aperçu, redit ici à côté de la saisie à corriger. */
  readonly refusal = input<string | null>(null);
  /** `b2b_accounting_adjustments_gesture:write` : « Offrir l'article laissé » se montre. */
  readonly canGesture = input(false);
  readonly rowChange = output<ReviewRowChange>();

  private readonly id = `drr-${String(nextId++)}`;
  protected readonly keptQuestionId = `${this.id}-kept`;
  protected readonly priceQuestionId = `${this.id}-price`;
  protected readonly unitOptions = SALE_UNIT_OPTIONS;

  /** Le remplacement de la ligne ; le bloc n'est rendu que quand il existe. */
  protected readonly replacement = computed<ReplacementInput>(
    () => this.row().replacement ?? CLOSED,
  );
  protected readonly fate = computed(() => (this.replacement().originalKept ? KEPT : GONE));
  protected readonly originals = computed(() => pluralName(this.article().productName));
  /**
   * « 9 croissants manquants » : le compte du serveur (`missingQuantity`),
   * jamais déduit ici ; tu tant que l'aperçu ne l'a pas servi (refus compris).
   */
  protected readonly missingSentence = computed(() => {
    const missing = this.figures()?.missingQuantity;
    return missing === undefined ? null : `${String(missing)} ${this.originals()} manquants`;
  });
  /** Les bornes et la valeur du « dont remplacés », toutes servies par le serveur. */
  protected readonly missing = computed(() => this.figures()?.missingQuantity ?? null);
  /** Sans aperçu (un refus), pas de borne haute : le serveur bornera. */
  protected readonly replacedMax = computed(() => this.missing() ?? undefined);
  protected readonly replacedValue = computed(
    () => this.replacement().replacedQuantity ?? this.figures()?.replacedQuantity ?? null,
  );
  protected readonly replacedLabel = computed(() => `dont remplacés par ${this.replacements()}`);
  /** « 3 non livrés » : le reste que le serveur compte, tu quand il est nul ou inconnu. */
  protected readonly unreplacedSentence = computed(() => {
    const unreplaced = this.figures()?.unreplacedQuantity;
    return unreplaced === undefined || unreplaced === 0 ? null : `${String(unreplaced)} non livrés`;
  });
  protected readonly noneMissing = computed(() => this.figures()?.missingQuantity === 0);
  /** Le nom du remplaçant : au catalogue, sinon tel que l'aperçu le sert. */
  private readonly replacementName = computed(() => {
    const catalog = this.catalog();
    const sku = this.replacement().replacementSku;
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    return item?.name ?? this.figures()?.replacement?.productName ?? 'remplaçant';
  });
  protected readonly replacements = computed(() => pluralName(this.replacementName()));
  protected readonly keptQuestion = computed(
    () => `Les ${this.originals()} commandés sont-ils chez le client ?`,
  );
  protected readonly priceQuestion = computed(() =>
    this.share() === null
      ? `À quel prix facturer les ${quantityOf(this.replacement().replacementQuantity ?? 0, this.replacementName())} ?`
      : 'À quel prix facturer la part payée ?',
  );
  /** « 1 payé, 2 offerts : … » ; `null` quand le remplaçant n'a rien d'offert. */
  protected readonly shareSentence = computed(() => {
    const share = this.share();
    return share === null
      ? null
      : `${shareLabelOf(share)} : ce qui remplace un article offert est offert.`;
  });
  /** Un remplaçant tout offert n'a pas de prix à choisir. */
  protected readonly asksPrice = computed(() => this.share()?.paid !== 0);
  private readonly prices = computed(() => this.figures()?.replacement ?? null);
  protected readonly asOrderedTitle = computed(() => {
    const prices = this.prices();
    return prices === null ? '—' : euros(prices.asOrderedCents);
  });
  protected readonly atReplacementTitle = computed(() => {
    const prices = this.prices();
    return prices === null ? '—' : euros(prices.atReplacementPriceCents);
  });
  protected readonly asOrderedDescription = computed(
    () => `ce que coûtaient les ${this.originals()} : le client paie pareil`,
  );
  protected readonly atReplacementDescription = computed(() => {
    const prices = this.prices();
    const unit = prices === null ? '' : `, ${unitPriceShort(prices.unitPriceMillicents)} pièce`;
    return `au prix des ${this.replacements()}${unit}`;
  });
  /** Le détail chiffré : ce que le remplacement retire, puis ce qu'il facture. */
  protected readonly ledger = computed<readonly LedgerRow[]>(() => {
    const figures = this.figures();
    if (figures === null) {
      return [];
    }
    return figures.ledger.flatMap((entry) => {
      const label = ledgerEntryLabel(entry, figures, this.share());
      return label === null
        ? []
        : [{ label, amount: effectLabel(entry.amountCents), tone: amountTone(entry.amountCents) }];
    });
  });
  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => {
    const catalog = this.catalog();
    return Array.isArray(catalog)
      ? catalog.map((item) => ({ value: item.sku, label: item.name }))
      : [];
  });
  protected readonly replacementQuantityLabel = computed(
    () => `Nombre de ${this.replacements()} livrés à la place`,
  );

  protected choose(sku: string): void {
    const catalog = this.catalog();
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    this.patch({ replacementSku: sku, replacementUnit: item?.saleUnit ?? 'piece' });
  }

  protected typeSku(sku: string): void {
    this.patch({ replacementSku: sku });
  }

  protected setUnit(unit: OrderSaleUnit): void {
    this.patch({ replacementUnit: unit });
  }

  protected setReplacementQuantity(quantity: number | null): void {
    this.rowChange.emit((row) => setReplacementQuantity(row, quantity));
  }

  protected setReplaced(quantity: number | null): void {
    const missing = this.missing();
    this.rowChange.emit((row) => setReplacedQuantity(row, quantity, missing));
  }

  protected setFate(value: string | null): void {
    this.patch({ originalKept: value === KEPT });
  }

  protected setPricing(value: string | null): void {
    const pricing = PRICINGS.find((candidate) => candidate === value);
    if (pricing !== undefined) {
      this.patch({ pricing });
    }
  }

  /** Les articles laissés au client deviennent un geste « offert » sur la ligne (Q4 du plan). */
  protected offerKept(): void {
    const gifted = this.figures()?.offeredQuantity ?? this.article().handedOverOffered ?? 0;
    this.rowChange.emit((row) => offerKept(row, gifted));
  }

  protected close(): void {
    this.rowChange.emit(closeReplacement);
  }

  private patch(change: Partial<ReplacementInput>): void {
    this.rowChange.emit((row) =>
      row.replacement === null ? row : { ...row, replacement: { ...row.replacement, ...change } },
    );
  }
}
