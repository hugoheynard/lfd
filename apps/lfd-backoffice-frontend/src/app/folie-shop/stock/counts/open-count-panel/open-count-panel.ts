import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type {
  FolieShopStockCountScope,
  FolieShopStockLocationView,
  OpenFolieShopStockCountPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldSelectOption,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { namedSku } from '../../data/article-name';
import { StockLevelsService } from '../../data/stock-levels.service';
import { activeBins, shelfSharers } from '../../data/stock-places';
import { PickList } from '../../pick-list/pick-list';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import { CountReminder } from '../count-reminder/count-reminder';
import { COUNTED_KINDS } from '../data/count-words';
import { StockCountsService } from '../data/stock-counts.service';

export interface OpenCountPanelData {
  /** Les emplacements en service, tous. */
  readonly locations: readonly FolieShopStockLocationView[];
}

type ScopeKind = FolieShopStockCountScope['kind'];

/** Le plus d'articles ou d'adresses par inventaire (`LINES_MAX` du serveur, vérifié le 2026-12-15). */
const PICKED_MAX = 500;

/**
 * **Ouvrir un inventaire** (`plan-stock.md`, § 5.8) : où, et quoi. Se ferme
 * sur son identifiant. **1 ou 2 appels** pour proposer les articles d'un
 * emplacement, l'en-ligne qu'il héberge compris, et 1 par code-barres saisi.
 */
@Component({
  selector: 'app-open-count-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CountReminder,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    PickList,
    StockPlacePicker,
  ],
  templateUrl: './open-count-panel.html',
  styleUrl: './open-count-panel.scss',
})
export class OpenCountPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(StockCountsService);
  private readonly levels = inject(StockLevelsService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<OpenCountPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly locationId = signal<string | null>(null);
  readonly kind = signal<ScopeKind>('all');
  readonly skus = signal<readonly string[]>([]);
  readonly binIds = signal<readonly string[]>([]);

  protected readonly kinds = COUNTED_KINDS;
  protected readonly max = PICKED_MAX;
  protected readonly skuOptions = signal<readonly FoldSelectOption<string>[]>([]);
  protected readonly skusFailed = signal(false);
  private readonly location = computed(
    () => this.data().locations.find(({ id }) => id === this.locationId()) ?? null,
  );
  protected readonly binOptions = computed<readonly FoldSelectOption<string>[]>(() => {
    const location = this.location();
    return location === null
      ? []
      : activeBins(location, this.data().locations).map(({ id, code }) => ({
          value: id,
          label: code,
        }));
  });
  private readonly scope = computed<FolieShopStockCountScope | null>(() => {
    switch (this.kind()) {
      case 'all':
        return { kind: 'all' };
      case 'items':
        return isPickable(this.skus()) ? { kind: 'items', skus: this.skus() } : null;
      case 'bins':
        return isPickable(this.binIds()) ? { kind: 'bins', binIds: this.binIds() } : null;
    }
  });
  protected readonly tooMany = computed(
    () => Math.max(this.skus().length, this.binIds().length) > PICKED_MAX,
  );
  private readonly list = viewChild(PickList);
  /** Un code-barres se cherche encore : son article n'est pas dans la liste. */
  protected readonly searching = computed(() => this.list()?.search.busy() ?? false);
  readonly canSubmit = computed(
    () =>
      this.location() !== null &&
      this.scope() !== null &&
      !this.searching() &&
      !this.gesture.busy(),
  );
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    effect(() => {
      const location = this.location();
      if (location !== null && this.kind() === 'items') {
        untracked(() => void this.loadSkus(location));
      }
    });
  }

  /** Les adresses d'un autre emplacement n'existent pas ici ; les articles, si. */
  chooseLocation(id: string | null): void {
    this.binIds.set([]);
    this.locationId.set(id);
  }

  chooseKind(value: string | null): void {
    this.kind.set(value === 'items' || value === 'bins' ? value : 'all');
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [location, scope] = [this.location(), this.scope()];
    if (location === null || scope === null || !this.canSubmit()) {
      return;
    }
    const payload: OpenFolieShopStockCountPayload = { locationId: location.id, scope };
    await this.gesture.run('L’inventaire n’a pas pu être ouvert.', async () => {
      const { id } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
        this.api.open(payload, key),
      );
      this.ref.close(id);
    });
  }

  private async loadSkus(location: FolieShopStockLocationView): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.skusFailed.set(false);
    this.skuOptions.set([]);
    try {
      const stock = await Promise.all(
        shelfSharers(location, this.data().locations).map(({ id }) => this.levels.at(id)),
      );
      if (reading === this.reading) {
        const labels = new Map(
          stock
            .flat()
            // Un kit virtuel ne se compte pas : ses composants, si.
            .filter(({ computed: calculated }) => !calculated)
            .map(({ sku, article }) => [sku, namedSku(sku, article)]),
        );
        this.skuOptions.set(
          [...labels]
            .map(([value, label]) => ({ value, label }))
            .sort((a, b) => a.value.localeCompare(b.value, 'fr')),
        );
      }
    } catch {
      if (reading === this.reading) {
        this.skusFailed.set(true);
      }
    }
  }
}

function isPickable(picked: readonly string[]): boolean {
  return picked.length > 0 && picked.length <= PICKED_MAX;
}
