import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type {
  DraftFolieShopPurchaseProposalPayload,
  FolieShopProposedOrderView,
  FolieShopPurchaseProposalLineView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName, namedSku } from '../../../stock/data/article-name';
import { piecesLabel } from '../../data/order-words';
import { PROPOSAL_SKUS_MAX } from '../data/planning.service';
import { needWhyLabel } from '../data/planning-words';
import { OrderSourceFields } from '../order-source-fields/order-source-fields';

type Line = FolieShopPurchaseProposalLineView;

/** Ce que la page envoie ; la saison, elle la connaît. */
export type ProposedDraft = Omit<DraftFolieShopPurchaseProposalPayload, 'seasonId'>;

const COLUMNS: readonly FoldTableColumn<Line>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'need', label: 'Besoin', numeric: true, value: (row) => row.need },
  { key: 'ordered', label: 'À commander', numeric: true, value: (row) => row.orderedPieces },
  {
    key: 'rounding',
    label: 'En plus, pour finir les cartons',
    numeric: true,
    value: ({ roundingPieces }) => (roundingPieces === 0 ? '—' : `+ ${String(roundingPieces)}`),
  },
  { key: 'why', label: 'D’où vient ce besoin', value: needWhyLabel },
];

const RELIABILITY: FoldTableColumn<Line> = {
  key: 'reliability',
  label: 'Peut-on s’y fier ?',
  value: ({ reliability }) => reliability?.note ?? '—',
};

/**
 * **Une commande proposée** (`plan-stock.md`, § 10.3) : un fournisseur, un
 * entrepôt, ses articles et ses cartons. Sans fournisseur ou sans entrepôt
 * connu, la carte les demande d'abord. Les quantités se recalculent au clic :
 * décocher un article change les cartons. Aucun appel : la page crée le
 * brouillon.
 */
@Component({
  selector: 'app-proposed-order-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    OrderSourceFields,
  ],
  templateUrl: './proposed-order-card.html',
  styleUrl: './proposed-order-card.scss',
})
export class ProposedOrderCard {
  readonly order = input.required<FolieShopProposedOrderView>();
  readonly editable = input(false);
  /** Ce brouillon se crée. */
  readonly busy = input(false);
  /** Un geste est en cours, ici ou sur une autre carte. */
  readonly locked = input(false);
  readonly drafted = output<ProposedDraft>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly supplierId = linkedSignal(() => this.order().supplier?.id ?? null);
  readonly warehouseId = linkedSignal(() => this.order().warehouse?.id ?? null);
  readonly picked = linkedSignal<ReadonlySet<string | number>>(
    () =>
      new Set(
        this.needed()
          .slice(0, PROPOSAL_SKUS_MAX)
          .map(({ sku }) => sku),
      ),
  );

  protected readonly max = PROPOSAL_SKUS_MAX;
  protected readonly rowKey = (row: Line): string => row.sku;
  protected readonly selectionLabel = (row: Line): string =>
    `Commander ${namedSku(row.sku, row.article)}`;
  protected readonly needed = computed(() => this.order().lines.filter(({ need }) => need > 0));
  /** Ce qu'un assortiment apporte sans qu'on en ait besoin. */
  protected readonly brought = computed(() =>
    this.order()
      .lines.filter(({ need }) => need === 0)
      .map(({ sku, article, orderedPieces }) =>
        [namedSku(sku, article), piecesLabel(orderedPieces)].join(' : '),
      )
      .join(' ; '),
  );
  protected readonly columns = computed(() =>
    this.needed().some(({ reliability }) => reliability !== null)
      ? [...COLUMNS, RELIABILITY]
      : COLUMNS,
  );
  protected readonly title = computed(() => {
    const { supplier, warehouse } = this.order();
    return `${supplier?.name ?? 'Fournisseur à choisir'} → ${warehouse?.name ?? 'entrepôt à choisir'}`;
  });
  protected readonly subtitle = computed(() => {
    const { lines, supplier } = this.order();
    const pieces = piecesLabel(lines.reduce((sum, line) => sum + line.orderedPieces, 0));
    return supplier === null
      ? pieces
      : `${pieces}, livrées environ ${String(supplier.leadDays)} jours après la commande`;
  });
  protected readonly packs = computed(() => {
    const { packs, loose } = this.order();
    const cartons = packs.map(
      ({ reference, packCount, pieces }) =>
        `${String(packCount)} ${packCount > 1 ? 'cartons' : 'carton'} ${reference} (${piecesLabel(pieces)})`,
    );
    const alone = loose.reduce((sum, { pieces }) => sum + pieces, 0);
    return [...cartons, ...(alone > 0 ? [`${piecesLabel(alone)} hors carton`] : [])].join(', ');
  });
  private readonly skus = computed(() =>
    this.needed()
      .map(({ sku }) => sku)
      .filter((sku) => this.picked().has(sku)),
  );
  protected readonly tooMany = computed(() => this.skus().length > PROPOSAL_SKUS_MAX);
  readonly canDraft = computed(
    () =>
      this.skus().length > 0 &&
      !this.tooMany() &&
      this.supplierId() !== null &&
      this.warehouseId() !== null &&
      !this.locked(),
  );

  draft(): void {
    const supplierId = this.supplierId();
    const warehouseId = this.warehouseId();
    if (supplierId !== null && warehouseId !== null && this.canDraft()) {
      this.drafted.emit({ supplierId, warehouseId, skus: this.skus() });
    }
  }
}
