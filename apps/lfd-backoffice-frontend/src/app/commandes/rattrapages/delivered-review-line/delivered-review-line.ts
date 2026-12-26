import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';
import { offeredShareLabel } from '@lfd/b2b-ui/order';
import type {
  CatalogItemView,
  DeliveredReviewNoteLineFiguresView,
  DeliveredReviewReasonCode,
} from '@lfd/contracts';
import {
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldLinkComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import type { HandedOverArticle } from '../handed-over-note';
import {
  DEFAULT_OWN_REASON,
  carriesReason,
  isTakenBack,
  openReplacement,
  setDelivered,
  type ReviewRowChange,
  type ReviewRowInput,
} from '../delivered-review-input';
import { addGesture } from '../delivered-review-gestures';
import type { ReplacementShare } from '../replacement-shares';
import { unitPriceLabel } from '../delivered-adjustment-wording';
import {
  amountTone,
  DELIVERED_REVIEW_REASON_GROUPED_OPTIONS,
  effectLabel,
  replacedCount,
} from '../delivered-review-wording';
import { DeliveredReviewGestures } from '../delivered-review-gestures/delivered-review-gestures';
import { DeliveredReviewReplacement } from '../delivered-review-replacement/delivered-review-replacement';

function shareLabel(offered: number | undefined): string | null {
  return offered === undefined ? null : offeredShareLabel(offered);
}

/**
 * **Une ligne commandée** de « Revoir le bon remis » (SPEC § 4, « Ligne
 * commandée ») : l'article et son prix, le commandé, le parti en − / +
 * (de 0 au commandé), l'effet HT signé lu à l'aperçu serveur, et l'icône
 * « remplacé » qui déplie le bloc dessous. Ses gestes commerciaux se lisent
 * toujours dessous ; avec le droit du geste, l'icône « Geste commercial » pose
 * le premier. Corrigée ou remplacée, elle offre un motif propre sur une seule
 * ligne de texte. « Parti » reste modifiable, remplacée
 * ou non ; reprise, la ligne dit dessous combien sont remplacés — le compte
 * du serveur, jamais une soustraction de l'écran. Quand une commande de geste
 * ramenée lui rend ses articles, « Parti » est celui du serveur et ne se saisit
 * pas. Un article payé ET offert tient sur une ligne : ses quantités comptent tout,
 * et disent « dont 3 offerts ».
 */
@Component({
  selector: 'app-delivered-review-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeliveredReviewGestures,
    FoldCalloutComponent,
    DeliveredReviewReplacement,
    FoldButtonIconComponent,
    FoldInputComponent,
    FoldLinkComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './delivered-review-line.html',
  styleUrl: './delivered-review-line.scss',
  host: {
    '[attr.data-review-line]': 'article().sku',
    '[class.drl-host--flash]': 'highlighted()',
  },
})
export class DeliveredReviewLine {
  readonly article = input.required<HandedOverArticle>();
  readonly row = input.required<ReviewRowInput>();
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  /** Ce que l'aperçu serveur dit de la ligne ; `null` : pas encore d'aperçu. */
  readonly figures = input<DeliveredReviewNoteLineFiguresView | null>(null);
  /** La part offerte des remplaçants, par référence. */
  readonly shares = input<ReadonlyMap<string, ReplacementShare>>(new Map());
  /** Verrou du prix d'origine, ou envoi en cours. */
  readonly disabled = input(false);
  /** La recherche vient de mener ici : la ligne se surligne un instant. */
  readonly highlighted = input(false);
  /** Le refus de l'aperçu, que le bloc de remplacement redit quand rien ne manque. */
  readonly refusal = input<string | null>(null);
  /** Le refus de l'aperçu qui vise un geste commercial, redit dans son bloc. */
  readonly gestureRefusal = input<string | null>(null);
  /** `b2b_accounting_adjustments_gesture:write` : l'action « Geste commercial » se montre. */
  readonly canGesture = input(false);
  /** La ligne ne dit plus ce que dit le bon. */
  readonly changed = input(false);
  /** La phrase qui découpe le parti entre ses gestes ; `null` : rien à dire. */
  readonly departed = input<string | null>(null);
  /**
   * Une commande ramenée rend des articles à cette ligne : le parti que le
   * serveur sert, `null` dedans tant que l'aperçu ne l'a pas dit.
   */
  readonly broughtBack = input<{ readonly delivered: number | null } | null>(null);
  readonly rowChange = output<ReviewRowChange>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly reasonOptions = DELIVERED_REVIEW_REASON_GROUPED_OPTIONS;
  protected readonly reasonable = computed(() => carriesReason(this.row(), this.article()));
  protected readonly delivered = computed(() => {
    const broughtBack = this.broughtBack();
    return broughtBack === null ? this.row().delivered : broughtBack.delivered;
  });
  /** « dont 3 offerts », sous le commandé d'un article payé ET offert ; `null` pour tout autre. */
  protected readonly orderedOffered = computed(() => shareLabel(this.article().orderedOffered));
  /** La part offerte du parti : celle de l'aperçu, celle du bon avant lui — jamais déduite ici. */
  protected readonly departedOffered = computed(() => {
    const figures = this.figures();
    return figures === null
      ? this.quantityChanged()
        ? null
        : shareLabel(this.article().handedOverOffered)
      : shareLabel(figures.offeredQuantity);
  });
  protected readonly quantityChanged = computed(
    () => this.broughtBack() !== null || this.row().delivered !== this.article().handedOver,
  );
  protected readonly takenBack = computed(() => isTakenBack(this.row()));
  /** « 9 remplacés » : le compte du serveur ; « — » sans aperçu. */
  protected readonly replacedLabel = computed(() => {
    const replaced = this.figures()?.replacedQuantity;
    return replaced === undefined ? '—' : replacedCount(replaced);
  });
  /** « 0,34 € HT pièce », lu à l'aperçu ; vide tant qu'aucun aperçu ne l'a servi. */
  protected readonly unitLabel = computed(() => {
    const figures = this.figures();
    if (figures === null) {
      return '';
    }
    const label = unitPriceLabel(figures.unitPriceMillicents, figures.saleUnit);
    return figures.saleUnit === 'weight' ? label : `${label} pièce`;
  });
  /** La part offerte de SON remplaçant ; `null` : rien d'offert. */
  protected readonly share = computed(() => {
    const sku = this.figures()?.replacement?.sku;
    return sku === undefined ? null : (this.shares().get(sku) ?? null);
  });
  protected readonly effectCents = computed(() => this.figures()?.effectCents ?? 0);
  protected readonly effect = computed(() => effectLabel(this.effectCents()));
  protected readonly tone = computed(() => amountTone(this.effectCents()));
  protected readonly stepperLabel = computed(() => `Parti, ${this.article().productName}`);

  protected setDelivered(delivered: number | null): void {
    this.rowChange.emit((row) => setDelivered(row, this.article(), delivered));
  }

  protected replace(): void {
    const catalog = this.catalog();
    const first = Array.isArray(catalog) ? (catalog[0] ?? null) : null;
    this.rowChange.emit((row) => openReplacement(row, first));
  }

  protected openGesture(): void {
    this.rowChange.emit(addGesture);
    this.focus('[data-review-gesture-quantity] input');
  }

  /** Le dernier geste retiré, sa liste se referme : le clavier revient à l'icône. */
  protected setGestures(change: ReviewRowChange): void {
    this.rowChange.emit(change);
    // L'icône n'est là que sans geste : sinon, rien à prendre, la liste garde le clavier.
    this.focus('[data-review-gesture-open] button');
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }

  protected ownReason(code: DeliveredReviewReasonCode | null): void {
    this.rowChange.emit((row) => ({
      ...row,
      reason: code === null ? null : { code, text: row.reason?.text ?? '' },
    }));
  }

  protected ownReasonText(text: string): void {
    this.rowChange.emit((row) =>
      row.reason === null ? row : { ...row, reason: { ...row.reason, text } },
    );
  }

  protected openOwnReason(): void {
    this.ownReason(DEFAULT_OWN_REASON);
  }
}
