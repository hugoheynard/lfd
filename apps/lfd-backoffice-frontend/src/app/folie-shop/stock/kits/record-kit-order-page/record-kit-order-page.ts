import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopKitOperation,
  FolieShopKitOrderPayload,
  FolieShopKitRecipeView,
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { activeBins } from '../../data/stock-places';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import type { ComponentRow } from '../data/kit-capacity';
import {
  COMPONENT_COLUMNS,
  isKitCount,
  KitOrderPlan,
  KITS_MAX,
  recipeLabel,
} from '../data/kit-order-plan';
import { kitName, kitsLabel } from '../data/kit-words';
import { KitsService } from '../data/kits.service';

type LoadState = 'loading' | 'error' | 'ready';

const WAREHOUSES: readonly FolieShopStockLocationKind[] = ['warehouse'];

/**
 * **Assembler des kits, ou les désassembler** (`documentation/folie-shop/plan-stock.md`,
 * § 7.5), à une adresse d'un entrepôt : combien c'est possible, et ce qui manque.
 * Seuls les kits assemblés à l'avance paraissent ; une recette archivée ne sert
 * plus qu'à désassembler.
 *
 * **3 appels** à l'ouverture (les emplacements, les recettes en service et
 * archivées), 1 par entrepôt choisi.
 */
@Component({
  selector: 'app-record-kit-order-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    RouterLink,
    StockPlacePicker,
  ],
  templateUrl: './record-kit-order-page.html',
  styleUrl: './record-kit-order-page.scss',
})
export class RecordKitOrderPage {
  private readonly api = inject(KitsService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly levels = inject(StockLevelsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  /** Les paramètres `?recette=` et `?geste=` de l'URL : ce que le lien d'arrivée a déjà choisi. */
  readonly recette = input<string>();
  readonly geste = input<string>();

  protected readonly kinds = WAREHOUSES;
  protected readonly max = KITS_MAX;
  protected readonly state = signal<LoadState>('loading');
  protected readonly stockState = signal<LoadState>('loading');
  protected readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  private readonly recipes = signal<readonly FolieShopKitRecipeView[]>([]);
  private readonly stock = signal<readonly FolieShopStockWithBinsView[]>([]);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly operation = linkedSignal<FolieShopKitOperation>(() => operationFrom(this.geste()));
  readonly recipeId = linkedSignal<string | null>(() => this.recette() ?? null);
  readonly locationId = signal<string | null>(null);
  readonly binId = signal<string | null>(null);
  readonly quantity = signal<number | null>(1);

  protected readonly assembling = computed(() => this.operation() === 'assemble');
  private readonly offered = computed(() =>
    this.recipes().filter(({ status }) => !this.assembling() || status === 'active'),
  );
  protected readonly recipeOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.offered().map((recipe) => ({ value: recipe.id, label: recipeLabel(recipe) })),
  );
  protected readonly recipe = computed(
    () => this.offered().find(({ id }) => id === this.recipeId()) ?? null,
  );
  protected readonly location = computed(
    () => this.locations().find(({ id }) => id === this.locationId()) ?? null,
  );
  private readonly bins = computed(() => {
    const location = this.location();
    return location === null ? [] : activeBins(location, this.locations());
  });
  protected readonly plan = new KitOrderPlan({
    operation: this.operation,
    recipe: this.recipe,
    bins: this.bins,
    binId: this.binId,
    quantity: this.quantity,
    stock: this.stock,
  });
  protected readonly columns = computed(() => COMPONENT_COLUMNS[this.operation()]);
  protected readonly rowKey = (row: ComponentRow): string => row.sku;
  protected readonly rowTone = (row: ComponentRow): 'warning' | null =>
    this.assembling() && row.missing > 0 ? 'warning' : null;

  /** Ce qui manque pour le geste, dans les mots de l'écran. */
  readonly blockers = computed<readonly string[]>(() => {
    const [quantity, possible] = [this.quantity(), this.plan.possible()];
    return [
      ...(this.recipe() === null ? ['Choisissez le kit.'] : []),
      ...(this.location() === null ? ['Choisissez l’entrepôt.'] : []),
      ...(this.location() !== null && this.plan.bin() === null ? ['Choisissez l’adresse.'] : []),
      ...(isKitCount(quantity) ? [] : ['Écrivez combien de kits, en nombre entier.']),
      ...(possible !== null && isKitCount(quantity) && quantity > possible
        ? ['Il n’y a pas assez de pièces à cette adresse pour ce nombre de kits.']
        : []),
    ];
  });
  protected readonly recap = computed(() => {
    const [recipe, bin, quantity] = [this.recipe(), this.plan.bin(), this.quantity()];
    if (recipe === null || bin === null || !isKitCount(quantity)) {
      return '';
    }
    const what = `${kitsLabel(quantity)} « ${kitName(recipe)} », ${this.location()?.name ?? ''}, ${bin.code}.`;
    return this.assembling()
      ? `${what} Les composants sortent du stock, les kits y entrent à la même adresse.`
      : `${what} Les kits sortent du stock, leurs composants y rentrent à la même adresse.`;
  });
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.load();
    effect(() => {
      const id = this.locationId();
      if (id !== null) {
        untracked(() => void this.loadStock(id));
      }
    });
  }

  chooseOperation(value: string | null): void {
    this.operation.set(operationFrom(value ?? undefined));
  }

  chooseLocation(id: string | null): void {
    this.binId.set(null);
    this.locationId.set(id);
  }

  async record(): Promise<void> {
    const [recipe, location, bin, quantity] = [
      this.recipe(),
      this.location(),
      this.plan.bin(),
      this.quantity(),
    ];
    if (
      recipe === null ||
      location === null ||
      bin === null ||
      quantity === null ||
      this.stockState() !== 'ready' ||
      this.blockers().length > 0
    ) {
      return;
    }
    const operation = this.operation();
    const payload: FolieShopKitOrderPayload = {
      recipeId: recipe.id,
      locationId: location.id,
      binId: bin.id,
      quantity,
    };
    const fallback =
      operation === 'assemble'
        ? 'Les kits n’ont pas pu être assemblés.'
        : 'Les kits n’ont pas pu être désassemblés.';
    await this.gesture.run(fallback, async () => {
      const { id } = await sentOnce(this.intents, JSON.stringify([operation, payload]), (key) =>
        this.api.record(operation, payload, key),
      );
      this.notify.success(operation === 'assemble' ? 'Kits assemblés.' : 'Kits désassemblés.');
      await this.router.navigate(['/folie-shop/stock/assemblages', id]);
    });
    if (this.gesture.refusal() !== null) {
      // Des pièces ont pu partir entre-temps : ce qui est possible se relit.
      await this.loadStock(location.id);
    }
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [locations, active, archived] = await Promise.all([
        this.locationsApi.list('active'),
        this.api.recipes('active'),
        this.api.recipes('archived'),
      ]);
      const [only, other] = locations.filter(({ kind }) => kind === 'warehouse');
      this.locations.set(locations);
      this.recipes.set([...active, ...archived].filter(({ mode }) => mode === 'assembled'));
      if (only !== undefined && other === undefined) {
        this.locationId.set(only.id);
      }
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async loadStock(locationId: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.stockState.set('loading');
    try {
      const stock = await this.levels.at(locationId);
      if (reading === this.reading) {
        this.stock.set(stock);
        this.stockState.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.stockState.set('error');
      }
    }
  }
}

function operationFrom(value: string | undefined): FolieShopKitOperation {
  return value === 'disassemble' ? 'disassemble' : 'assemble';
}
