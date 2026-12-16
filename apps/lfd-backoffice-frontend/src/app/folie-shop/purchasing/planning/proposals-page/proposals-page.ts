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
import { Router } from '@angular/router';
import type { FolieShopProposedOrderView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PageGestures } from '../../data/gestures';
import { PurchasingTabs } from '../../purchasing-tabs/purchasing-tabs';
import { PlanningService } from '../data/planning.service';
import { Reading } from '../data/reading';
import { SeasonList } from '../data/season-list';
import { ProposedOrderCard, type ProposedDraft } from '../proposed-order-card/proposed-order-card';
import { ReadingSection } from '../reading-section/reading-section';
import { SeasonField } from '../season-field/season-field';
import { UndeterminedArticlesCard } from '../undetermined-articles-card/undetermined-articles-card';
import { UndeterminedProductsCard } from '../undetermined-products-card/undetermined-products-card';

function orderKey({ supplier, warehouse }: FolieShopProposedOrderView): string {
  return `${supplier?.id ?? ''}/${warehouse?.id ?? ''}`;
}

/**
 * **Ce qu'il faudrait commander** (`documentation/folie-shop/plan-stock.md`,
 * § 10.3), par fournisseur et par entrepôt : les permanents selon leurs ventes,
 * ou les produits d'une saison selon son plan (`?saison=`). Rien ne se commande
 * seul : une proposition devient un brouillon, que l'équipe relit et passe.
 *
 * À l'ouverture : **2 appels** (les saisons, les propositions), 1 par choix et
 * par brouillon. Après un refus, les propositions se relisent : c'est qu'elles
 * ont changé.
 */
@Component({
  selector: 'app-proposals-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    ProposedOrderCard,
    PurchasingTabs,
    ReadingSection,
    SeasonField,
    UndeterminedArticlesCard,
    UndeterminedProductsCard,
  ],
  templateUrl: './proposals-page.html',
  styleUrl: './proposals-page.scss',
})
export class ProposalsPage {
  private readonly api = inject(PlanningService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gestures = new PageGestures();
  protected readonly seasons = new SeasonList();

  /** Le paramètre `?saison=` de l'URL ; absent : les permanents. */
  readonly saison = input<string>();

  protected readonly seasonId = computed(() => this.saison() ?? null);
  protected readonly orderKey = orderKey;
  protected readonly reading = new Reading(() => this.api.proposals(this.seasonId()));
  protected readonly proposal = this.reading.value;
  protected readonly drafting = signal<string | null>(null);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly nothing = computed(() => {
    const proposal = this.proposal();
    return (
      proposal !== null &&
      proposal.orders.length === 0 &&
      proposal.undeterminedArticles.length === 0 &&
      proposal.undeterminedProducts.length === 0
    );
  });

  constructor() {
    effect(() => {
      this.seasonId();
      untracked(() => void this.reading.restart());
    });
  }

  async choose(saison: string | null): Promise<void> {
    if (saison !== this.seasonId()) {
      await this.router.navigate(['/folie-shop/achats/propositions'], { queryParams: { saison } });
    }
  }

  protected async reread(): Promise<void> {
    await this.reading.refresh();
  }

  async draft(order: FolieShopProposedOrderView, chosen: ProposedDraft): Promise<void> {
    if (this.gestures.busy()) {
      return;
    }
    const payload = { seasonId: this.seasonId(), ...chosen };
    let orderId = '';
    this.drafting.set(orderKey(order));
    const done = await this.gestures.run(
      'Brouillon créé : relisez-le, posez les prix, puis passez la commande.',
      'Le brouillon n’a pas pu être créé.',
      async () => {
        const { id } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
          this.api.draft(payload, key),
        );
        orderId = id;
      },
    );
    this.drafting.set(null);
    if (done) {
      await this.router.navigate(['/folie-shop/achats/commandes', orderId]);
    } else {
      await this.reading.refresh();
    }
  }
}
