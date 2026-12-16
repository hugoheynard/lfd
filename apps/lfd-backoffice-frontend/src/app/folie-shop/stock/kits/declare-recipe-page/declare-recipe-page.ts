import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { DeclareFolieShopKitRecipePayload, FolieShopKitMode } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { articleName, namedSku, skuFrom } from '../../data/article-name';
import { CodeSearch } from '../../data/code-search';
import { ScanField } from '../../scan/scan-field/scan-field';
import {
  COMPONENT_PIECES_MAX,
  type DraftComponent,
  isComponentCount,
  KitRecipeDraft,
} from '../data/kit-recipe-draft';
import { componentsLabel, KIT_MODE_EXPLANATIONS, KIT_MODE_LABELS } from '../data/kit-words';
import { KitsService } from '../data/kits.service';

/**
 * **Déclarer la recette d'un kit** (`documentation/folie-shop/plan-stock.md`,
 * § 7.5) : le kit, ses composants, au scan ou à la main, et la façon de le
 * tenir. Elle ne se modifiera plus.
 *
 * Aucun appel à l'ouverture ; **1 appel** par code lu, qui en rend le nom.
 */
@Component({
  selector: 'app-declare-recipe-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    RouterLink,
    ScanField,
  ],
  templateUrl: './declare-recipe-page.html',
  styleUrl: './declare-recipe-page.scss',
})
export class DeclareRecipePage {
  private readonly api = inject(KitsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();
  private readonly search = new CodeSearch();
  /** Les codes se traitent dans l'ordre lu : le premier est le kit, même si son nom arrive en second. */
  private lastScan: Promise<void> = Promise.resolve();

  protected readonly max = COMPONENT_PIECES_MAX;
  protected readonly modeLabels = KIT_MODE_LABELS;
  protected readonly modeExplanations = KIT_MODE_EXPLANATIONS;

  readonly draft = new KitRecipeDraft();
  readonly mode = signal<FolieShopKitMode>('assembled');

  protected readonly kitLabel = computed(() => {
    const kit = this.draft.kit();
    return kit === null ? null : namedSku(kit.sku, kit.article);
  });
  protected readonly scanLabel = computed(() =>
    this.draft.kit() === null
      ? 'Scanner ou écrire la référence du kit'
      : 'Scanner ou écrire la référence d’un composant',
  );
  protected readonly columns: readonly FoldTableColumn<DraftComponent>[] = [
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    { key: 'quantity', label: 'Pièces par kit' },
    { key: 'actions', label: 'Actions' },
  ];
  protected readonly rowKey = (line: DraftComponent): string => line.sku;
  /** Ce qui manque pour déclarer, dans les mots de l'écran. */
  readonly blockers = computed<readonly string[]>(() => [
    ...(this.search.busy() ? ['Un code se cherche encore.'] : []),
    ...this.draft.blockers(),
  ]);
  protected readonly recap = computed(
    () =>
      `${this.kitLabel() ?? ''}, ${KIT_MODE_LABELS[this.mode()].toLowerCase()} : ${componentsLabel(this.components())}. Une recette déclarée ne se modifie plus.`,
  );
  private readonly components = computed(() =>
    this.draft
      .components()
      .flatMap((line) =>
        isComponentCount(line.quantity) ? [{ ...line, quantity: line.quantity }] : [],
      ),
  );

  scan(code: string): Promise<void> {
    if (this.gesture.busy()) {
      this.draft.refuse(`La recette s’enregistre : ${code} n’y est pas.`);
      return Promise.resolve();
    }
    const found = this.search.find(skuFrom(code) ?? code);
    this.lastScan = this.lastScan.then(async () => {
      const answer = await found;
      if (answer.kind === 'missed') {
        this.draft.refuse(answer.message);
      } else {
        this.draft.put(answer);
      }
    });
    return this.lastScan;
  }

  chooseMode(value: string | null): void {
    this.mode.set(value === 'virtual' ? 'virtual' : 'assembled');
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(line: DraftComponent): DraftComponent {
    return line;
  }

  async declare(): Promise<void> {
    const kit = this.draft.kit();
    if (kit === null || this.blockers().length > 0) {
      return;
    }
    const payload: DeclareFolieShopKitRecipePayload = {
      kitSku: kit.sku,
      mode: this.mode(),
      components: this.components().map(({ sku, quantity }) => ({ sku, quantity })),
    };
    await this.gesture.run(
      'La recette n’a pas pu être déclarée. La saisie est gardée.',
      async () => {
        const { id } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
          this.api.declare(payload, key),
        );
        this.notify.success('Recette déclarée.');
        await this.router.navigate(['/folie-shop/stock/kits', id]);
      },
    );
  }
}
