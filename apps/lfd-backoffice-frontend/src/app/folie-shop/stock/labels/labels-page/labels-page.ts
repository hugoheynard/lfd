import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName, skuFrom } from '../../data/article-name';
import { CodeSearch } from '../../data/code-search';
import { StockArticlesService } from '../../data/stock-articles.service';
import { centsLabel } from '../../data/stock-euros';
import { ReceiptsService } from '../../receiving/data/receipts.service';
import { ScanField } from '../../scan/scan-field/scan-field';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { codeFor } from '../data/label-code';
import {
  goodPieces,
  LabelDraft,
  type LabelLine,
  LABELS_MAX,
  labelsLabel,
} from '../data/label-draft';
import {
  LABEL_FORMATS,
  type LabelFormat,
  type LabelFormatId,
  perSheet,
} from '../data/label-formats';
import { type PrintableLabel, printableLabel, sheetsOf } from '../data/label-sheet';
import { LabelSheets } from '../label-sheets/label-sheets';

/**
 * **Imprimer des étiquettes** (`documentation/folie-shop/plan-stock.md`, § 6) :
 * des articles scannés ou écrits, ou toutes les pièces bonnes d'une réception
 * validée (`?reception=`), sur une planche A4 du commerce, même entamée.
 *
 * Un code dont les barres seraient trop fines ne s'imprime pas : l'écran le dit
 * et propose la grande planche.
 *
 * Aucun appel à l'ouverture, ou **2** depuis une réception ; **2 appels** par
 * article ajouté : le code, puis son étiquette.
 */
@Component({
  selector: 'app-labels-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    LabelSheets,
    RouterLink,
    ScanField,
    StockTabs,
  ],
  templateUrl: './labels-page.html',
  styleUrl: './labels-page.scss',
})
export class LabelsPage {
  private readonly articles = inject(StockArticlesService);
  private readonly receipts = inject(ReceiptsService);
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly search = new CodeSearch();
  /** Les codes s'ajoutent dans l'ordre lu, même si une réponse tarde. */
  private lastScan: Promise<void> = Promise.resolve();

  /** Le paramètre `?reception=` de l'URL. */
  readonly reception = input<string>();

  protected readonly receiptState = signal<'none' | 'loading' | 'error' | 'counting' | 'ready'>(
    'none',
  );
  protected readonly receiptReference = signal('');

  readonly draft = new LabelDraft();
  readonly formatId = signal<LabelFormatId>('a4-24');
  readonly firstCell = signal<number | null>(1);
  private readonly page = signal(0);

  protected readonly formats = LABEL_FORMATS;
  protected readonly max = LABELS_MAX;
  protected readonly format = computed(() => LABEL_FORMATS[this.formatId()]);
  protected readonly cells = computed(() => perSheet(this.format()));

  protected readonly columns: readonly FoldTableColumn<LabelLine>[] = [
    { key: 'sku', label: 'Référence', value: ({ label }) => label.sku },
    { key: 'name', label: 'Article', value: ({ label }) => articleName(label.article) },
    {
      key: 'price',
      label: 'Prix TTC',
      numeric: true,
      value: ({ label }) =>
        label.priceCents === null ? 'Pas de prix' : centsLabel(label.priceCents),
    },
    { key: 'quantity', label: 'Étiquettes' },
    { key: 'actions', label: 'Actions' },
  ];
  protected readonly rowKey = ({ label }: LabelLine): string => label.sku;

  /** Les références dont le code serait illisible sur cette planche ; d'abord celles qu'aucune ne porte. */
  readonly tooWide = computed(() => {
    const unfit = (format: LabelFormat): readonly string[] =>
      this.draft
        .lines()
        .filter(({ label }) => label.article !== null && codeFor(label, format) === null)
        .map(({ label }) => label.sku);
    const nowhere = unfit(LABEL_FORMATS['a4-24']);
    const here = nowhere.length > 0 ? nowhere : unfit(this.format());
    return here.length === 0 ? null : { skus: here.join(', '), fitsLarge: nowhere.length === 0 };
  });

  readonly blockers = computed<readonly string[]>(() => {
    const first = this.firstCell();
    const inSheet = first !== null && first >= 1 && first <= this.cells();
    return [
      ...(this.search.busy() ? ['Un code se cherche encore.'] : []),
      ...this.draft.blockers(),
      ...(inSheet ? [] : [`La première case va de 1 à ${String(this.cells())}.`]),
    ];
  });

  readonly sheets = computed(() => {
    if (this.blockers().length > 0 || this.tooWide() !== null) {
      return [];
    }
    const format = this.format();
    const labels = this.draft.lines().flatMap(({ label, quantity }) => {
      const printable = printableLabel(label, format);
      return printable === null ? [] : Array<PrintableLabel>(quantity ?? 0).fill(printable);
    });
    return sheetsOf(labels, format, this.firstCell() ?? 1);
  });
  /** La planche montrée : une liste raccourcie ramène à la dernière. */
  protected readonly shown = computed(() => Math.min(this.page(), this.sheets().length - 1));
  protected readonly summary = computed(() => {
    const count = this.sheets().length;
    return `${labelsLabel(this.draft.total())} sur ${String(count)} ${count > 1 ? 'planches' : 'planche'}.`;
  });

  constructor() {
    effect(() => {
      const id = this.reception();
      untracked(() => void this.fromReceipt(id));
    });
  }

  async retryReceipt(): Promise<void> {
    await this.fromReceipt(this.reception());
  }

  scan(code: string): Promise<void> {
    const found = this.search.find(skuFrom(code) ?? code);
    this.lastScan = this.lastScan.then(async () => {
      const answer = await found;
      if (answer.kind === 'missed') {
        this.draft.refuse(answer.message);
        return;
      }
      await this.add(answer.sku);
    });
    return this.lastScan;
  }

  chooseFormat(value: string | null): void {
    this.formatId.set(value === 'a4-65' ? 'a4-65' : 'a4-24');
  }

  protected turn(by: 1 | -1): void {
    this.page.set(this.shown() + by);
  }

  print(): void {
    if (this.sheets().length > 0) {
      this.window?.print();
    }
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(line: LabelLine): LabelLine {
    return line;
  }

  private async add(sku: string): Promise<void> {
    const known = this.draft.lines().find(({ label }) => label.sku === sku)?.label;
    try {
      const label = known ?? (await this.articles.labels([sku]))[0];
      if (label !== undefined) {
        this.draft.add(label);
      }
    } catch {
      this.draft.refuse(`Le serveur ne répond pas : ${sku} n’est pas dans la liste. Réessayez.`);
    }
  }

  private async fromReceipt(id: string | undefined): Promise<void> {
    if (id === undefined) {
      this.receiptState.set('none');
      return;
    }
    this.receiptState.set('loading');
    try {
      const receipt = await this.receipts.one(id);
      if (id !== this.reception()) {
        return;
      }
      this.receiptReference.set(receipt.shipmentReference);
      if (receipt.status !== 'validated') {
        this.receiptState.set('counting');
        return;
      }
      const pieces = goodPieces(receipt);
      const labels = await this.articles.labels([...pieces.keys()]);
      if (id === this.reception()) {
        this.draft.fill(
          labels.map((label) => ({ label, quantity: pieces.get(label.sku) ?? null })),
        );
        this.receiptState.set('ready');
      }
    } catch {
      this.receiptState.set('error');
    }
  }
}
