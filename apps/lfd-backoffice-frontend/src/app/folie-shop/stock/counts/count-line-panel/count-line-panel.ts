import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { FolieShopStockCountLineView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { articleName, namedSku, skuFrom } from '../../data/article-name';
import { CodeSearch } from '../../data/code-search';
import type { BinChoice } from '../../data/stock-places';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import type { CountRow } from '../data/count-rows';
import { StockCountsService } from '../data/stock-counts.service';

export interface CountLinePanelData {
  readonly countId: string;
  /** `null` : l'article et l'adresse restent à désigner. */
  readonly line: CountRow | null;
  /** Les articles de l'inventaire ; `null` : il les compte tous. */
  readonly choices: readonly Pick<FolieShopStockCountLineView, 'sku' | 'article'>[] | null;
  readonly bins: readonly BinChoice[];
}

/**
 * **Compter un article à la main** (`plan-stock.md`, § 5.8) : tout ce qu'il y
 * en a à cette adresse. Le compté remplace ce que les lectures ont donné.
 *
 * L'article se désigne par sa référence ou son code-barres. Un code-barres se
 * cherche d'abord (**1 appel**) : la personne relit l'article trouvé, puis
 * enregistre.
 */
@Component({
  selector: 'app-count-line-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './count-line-panel.html',
  styleUrl: './count-line-panel.scss',
})
export class CountLinePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(StockCountsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<CountLinePanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly sku = linkedSignal<string | null>(() => this.data().line?.sku ?? null);
  readonly binId = linkedSignal<string | null>(() => {
    const { line, bins } = this.data();
    const only = bins.length === 1 ? bins[0] : undefined;
    return line?.binId ?? only?.id ?? null;
  });
  readonly counted = linkedSignal<number | null>(() => this.data().line?.counted ?? null);

  /** Le code à chercher quand l'inventaire porte sur une liste d'articles. */
  readonly code = signal('');
  protected readonly search = new CodeSearch();
  /** Ce que la recherche a répondu, et pour quel code : une autre saisie l'oublie. */
  private readonly answer = signal<{ readonly code: string; readonly message: string } | null>(
    null,
  );
  /** Le nom de l'article trouvé par son code-barres. */
  private readonly found = signal<{ readonly sku: string; readonly name: string } | null>(null);

  protected readonly max = STOCK_PIECES_MAX;
  protected readonly subtitle = computed(() => {
    const { line } = this.data();
    return line === null ? '' : `${line.sku}, ${line.name}, adresse ${line.binCode}`;
  });
  protected readonly skuOptions = computed(() =>
    (this.data().choices ?? []).map(({ sku, article }) => ({
      value: sku,
      label: namedSku(sku, article),
    })),
  );
  protected readonly binOptions = computed(() =>
    this.data().bins.map(({ id, code }) => ({ value: id, label: code })),
  );
  private readonly reference = computed(() => skuFrom(this.sku() ?? ''));
  /** Ce qui reste à chercher avant d'enregistrer ; `null` : l'article est désigné. */
  readonly toSearch = computed(() => {
    const { line, choices } = this.data();
    const code = (choices === null ? (this.sku() ?? '') : this.code()).trim();
    const known = line !== null || code === '' || (choices === null && this.reference() !== null);
    return known ? null : code;
  });
  protected readonly codeErrors = computed(() => {
    const answer = this.answer();
    return answer !== null && answer.code === this.toSearch()
      ? [{ kind: 'code', message: answer.message }]
      : [];
  });
  protected readonly codeHint = computed(() => {
    const found = this.found();
    return found !== null && found.sku === this.reference()
      ? `Article trouvé : ${found.name}.`
      : 'Écrivez la référence, ou scannez le code-barres.';
  });
  /** Le même compté peut se reposer : il relit le stock, et lève un « à recompter ». */
  readonly canSubmit = computed(
    () =>
      this.reference() !== null &&
      this.toSearch() === null &&
      this.binId() !== null &&
      isPieceCount(this.counted()) &&
      !this.gesture.busy(),
  );

  protected cancel(): void {
    this.ref.close();
  }

  /** « Entrée » après un code-barres le cherche ; une fois l'article désigné, elle enregistre. */
  async send(): Promise<void> {
    const code = this.toSearch();
    await (code === null ? this.submit() : this.find(code));
  }

  private async find(code: string): Promise<void> {
    if (this.search.busy()) {
      return;
    }
    const { choices } = this.data();
    const sku = skuFrom(code);
    const found =
      sku === null ? await this.search.find(code) : { kind: 'found' as const, sku, article: null };
    if (code !== this.toSearch()) {
      return;
    }
    if (found.kind === 'missed') {
      this.answer.set({ code, message: found.message });
      return;
    }
    const listed = choices?.find((choice) => choice.sku === found.sku);
    if (choices !== null && listed === undefined) {
      this.answer.set({
        code,
        message: `${found.sku} n’est pas compté : cet inventaire porte sur une liste d’articles.`,
      });
      return;
    }
    this.sku.set(found.sku);
    this.code.set('');
    this.found.set({ sku: found.sku, name: articleName(listed?.article ?? found.article) });
  }

  async submit(): Promise<void> {
    const [sku, binId, counted] = [this.reference(), this.binId(), this.counted()];
    if (sku === null || binId === null || counted === null || !this.canSubmit()) {
      return;
    }
    await this.gesture.run('Le compté n’a pas pu être enregistré.', async () => {
      await sentOnce(this.intents, `${binId}/${sku}/${String(counted)}`, (entryId) =>
        this.api.setCounted(this.data().countId, { entryId, binId, sku, counted }),
      );
      this.ref.close(true);
    });
  }
}
