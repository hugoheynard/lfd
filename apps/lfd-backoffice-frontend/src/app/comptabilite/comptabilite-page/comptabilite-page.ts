import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import {
  FoldPageSectionComponent,
  FoldSurfaceDirective,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';
import { filter, map } from 'rxjs';

import { LegalEntitiesService } from '../legal-entities.service';
import { CLOSURES_ROUTE } from '../procedure-de-prelevement/procedure-list-wording';
import { ProcedureMasthead } from '../procedure-de-prelevement/procedure-masthead/procedure-masthead';

type ComptabiliteTab = 'collection' | 'closures' | 'credit-blocks';

const PATHS: Readonly<Record<ComptabiliteTab, string>> = {
  collection: '/comptabilite/procedure-de-prelevement',
  closures: CLOSURES_ROUTE,
  'credit-blocks': '/comptabilite/blocages-prelevement',
};

const TABS: readonly FoldTabItem<ComptabiliteTab>[] = [
  { key: 'collection', label: 'Prélèvement', icon: 'timeline' },
  { key: 'closures', label: 'Clôtures', icon: 'list' },
  { key: 'credit-blocks', label: 'Blocage des crédits', icon: 'lock' },
];

/**
 * **La Comptabilité de La Folie Coffee, en une page** (décidé par Hugo le
 * 2026-12-15) : trois onglets, aucun menu secondaire. L'onglet est dans
 * l'adresse. Ce qu'on ouvre depuis eux — une procédure, un arrêté, un dossier —
 * est une page à part, avec son retour.
 */
@Component({
  selector: 'app-comptabilite-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldPageSectionComponent,
    FoldSurfaceDirective,
    FoldTabPanelComponent,
    FoldTabsComponent,
    ProcedureMasthead,
    RouterOutlet,
  ],
  templateUrl: './comptabilite-page.html',
  styleUrl: './comptabilite-page.scss',
})
export class ComptabilitePage {
  private readonly router = inject(Router);
  private readonly entitiesApi = inject(LegalEntitiesService);

  protected readonly tabs = TABS;
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly tab = computed<ComptabiliteTab>(
    () => TABS.find(({ key }) => this.url().startsWith(PATHS[key]))?.key ?? 'collection',
  );

  private readonly living = signal<readonly string[]>([]);
  /** L'entité que l'adresse choisit (`?entite=`), sinon la première en service — comme la table. */
  protected readonly entityId = computed(() => {
    const asked = this.router.parseUrl(this.url()).queryParamMap.get('entite');
    const living = this.living();
    return living.find((id) => id === asked) ?? living[0] ?? null;
  });

  constructor() {
    void this.loadEntities();
  }

  /** Un échec laisse la bande sans rythmes : la table, dessous, dit le sien. */
  private async loadEntities(): Promise<void> {
    try {
      const entities = await this.entitiesApi.list();
      this.living.set(entities.filter((e) => e.archivedAt === null).map((e) => e.id));
    } catch {
      this.living.set([]);
    }
  }

  protected select(tab: ComptabiliteTab): void {
    // L'entité choisie suit d'un onglet à l'autre.
    const entite = this.router.parseUrl(this.url()).queryParamMap.get('entite');
    void this.router.navigate([PATHS[tab]], { queryParams: entite === null ? {} : { entite } });
  }
}
