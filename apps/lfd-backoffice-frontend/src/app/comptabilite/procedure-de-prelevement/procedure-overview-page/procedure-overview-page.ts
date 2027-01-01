import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { LegalEntityView } from '@lfd/contracts';
import type { CollectionProcedureListView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { CollectionProcedureService } from '../../collection-procedure.service';
import { DEPOSIT_CUTOFF_ANCHOR } from '../../deposit-cutoff-anchor';
import { day } from '../../invoice-dossier-format';
import { LegalEntitiesService } from '../../legal-entities.service';
import { BlockedRevenueCard } from '../blocked-revenue-card/blocked-revenue-card';
import {
  CLOSURES_ROUTE,
  PROCEDURE_LIST_ROUTE,
  procedureRowTitle,
  rowCollectionLabel,
  rowDeadlineLabel,
} from '../procedure-list-wording';
import { listKey, ProcedureMemory, type RememberedList } from '../procedure-memory';
import { nextActionOf, nextClosureOf } from '../procedure-next-action';

/**
 * **Comptabilité › Prélèvement** — l'accueil (décidé par Hugo le 2026-12-15) :
 * ce qu'il faut faire, la prochaine clôture, l'argent bloqué. La table de
 * toutes les clôtures a son onglet.
 */
@Component({
  selector: 'app-procedure-overview-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BlockedRevenueCard,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './procedure-overview-page.html',
  styleUrl: './procedure-overview-page.scss',
})
export class ProcedureOverviewPage {
  private readonly entitiesApi = inject(LegalEntitiesService);
  private readonly procedureApi = inject(CollectionProcedureService);
  private readonly memory = inject(ProcedureMemory);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly depositAnchor = DEPOSIT_CUTOFF_ANCHOR;
  protected readonly detailRoute = PROCEDURE_LIST_ROUTE;
  protected readonly entities = signal<readonly LegalEntityView[]>([]);
  protected readonly entityId = signal<string | null>(
    this.route.snapshot.queryParamMap.get('entite'),
  );
  protected readonly list = signal<CollectionProcedureListView | null>(null);
  protected readonly loading = signal(true);
  /** La copie de la dernière ouverture est à l'écran, le temps de la relire. */
  protected readonly stale = signal(false);
  /** Le rang de la dernière lecture. */
  private reading = 0;
  protected readonly loadError = signal<string | null>(null);

  protected readonly entityOptions = computed(() =>
    this.entities().map((entity) => ({ value: entity.id, label: entity.name })),
  );
  private readonly rows = computed(() => this.list()?.rows ?? []);
  protected readonly action = computed(() => nextActionOf(this.rows()));
  protected readonly next = computed(() => nextClosureOf(this.rows()));
  protected readonly cutoffMissing = computed(
    () => this.entities().find((entity) => entity.id === this.entityId())?.depositCutoff === null,
  );

  protected readonly day = day;
  protected readonly rowTitle = procedureRowTitle;
  protected readonly deadlineLabel = rowDeadlineLabel;
  protected readonly collectionLabel = rowCollectionLabel;

  constructor() {
    void this.start();
  }

  /** `?lot=` est une ancienne adresse : la table sait mener au détail du lot. */
  private async start(): Promise<void> {
    if (this.route.snapshot.queryParamMap.has('lot')) {
      await this.router.navigate([CLOSURES_ROUTE], {
        queryParamsHandling: 'preserve',
        replaceUrl: true,
      });
      return;
    }
    await this.load();
  }

  protected async load(): Promise<void> {
    const key = listKey(this.entityId(), false);
    const known = this.memory.lists.recall(key);
    const reading = ++this.reading;
    this.loadError.set(null);
    this.loading.set(known === null);
    this.stale.set(known !== null);
    if (known !== null) this.show(known);
    try {
      const fresh = await this.memory.lists.read(key, () => this.read());
      if (reading === this.reading) this.show(fresh);
    } catch (caught) {
      if (reading === this.reading) {
        this.loadError.set(
          httpErrorMessage(caught, 'Les procédures de prélèvement sont illisibles.'),
        );
      }
    } finally {
      if (reading === this.reading) {
        this.loading.set(false);
        this.stale.set(false);
      }
    }
  }

  private async read(): Promise<RememberedList> {
    const entities = (await this.entitiesApi.list()).filter((entity) => entity.archivedAt === null);
    const asked = entities.find((entity) => entity.id === this.entityId());
    const entityId = (asked ?? entities[0])?.id ?? null;
    return {
      entities,
      entityId,
      list: entityId === null ? null : await this.procedureApi.list(entityId, false),
    };
  }

  private show({ entities, entityId, list }: RememberedList): void {
    this.entities.set(entities);
    this.entityId.set(entityId);
    this.list.set(list);
  }

  protected async choose(entityId: string | null): Promise<void> {
    this.entityId.set(entityId);
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { entite: entityId },
      replaceUrl: true,
    });
    await this.load();
  }
}
