import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  runInInjectionContext,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopPurchaseOrderView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent } from 'fold-ng';

import { PageGestures } from '../../data/gestures';
import { PurchaseOrdersService } from '../../data/purchase-orders.service';
import { SeasonList } from '../data/season-list';
import { type CurrentSeason, SeasonField } from '../season-field/season-field';

/**
 * **La saison que sert une commande** (`plan-stock.md`, § 10.3 bis) : elle se
 * choisit tant que la commande est un brouillon ; passée, elle pèse sur un
 * budget et n'en change plus. **1 appel**, les saisons, sur un brouillon qu'on
 * peut modifier ; aucun sinon.
 */
@Component({
  selector: 'app-order-season-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    RouterLink,
    SeasonField,
  ],
  templateUrl: './order-season-card.html',
  styleUrl: './order-season-card.scss',
})
export class OrderSeasonCard {
  private readonly api = inject(PurchaseOrdersService);
  private readonly injector = inject(Injector);
  protected readonly gestures = new PageGestures();

  readonly order = input.required<FolieShopPurchaseOrderView>();
  readonly canWrite = input(false);
  /** La commande est à relire. */
  readonly changed = output();

  /** `null` : pas modifiable, rien n'est lu. */
  protected readonly seasons = signal<SeasonList | null>(null);
  protected readonly editable = computed(() => this.canWrite() && this.order().status === 'draft');
  protected readonly current = computed<CurrentSeason | null>(() => {
    const { seasonId, seasonCode } = this.order();
    return seasonId === null || seasonCode === null ? null : { id: seasonId, code: seasonCode };
  });
  private readonly saved = computed(() => this.order().seasonId);
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly seasonId = linkedSignal(() => this.saved());
  readonly canSave = computed(() => this.seasonId() !== this.saved() && !this.gestures.busy());

  constructor() {
    effect(() => {
      if (this.editable() && untracked(this.seasons) === null) {
        this.seasons.set(runInInjectionContext(this.injector, () => new SeasonList()));
      }
    });
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    const seasonId = this.seasonId();
    const done = await this.gestures.run(
      seasonId === null ? 'Commande détachée de sa saison.' : 'Saison enregistrée.',
      'La saison n’a pas pu être enregistrée.',
      () => this.api.changeSeason(this.order().id, seasonId),
    );
    if (done) {
      this.changed.emit();
    }
  }
}
