import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { LegalEntityView } from '@lfd/contracts';
import type {
  CollectionProcedureListView,
  CollectionProcedureRowView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCheckboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { CollectionProcedureService } from '../../collection-procedure.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import {
  PROCEDURE_LIST_ROUTE,
  deadlineMissed,
  procedureRowTitle,
  rejectedByBankLabel,
  rowClosureLabel,
  rowCollectionLabel,
  rowDeadlineLabel,
  rowTone,
  shownWarnings,
  stageLabel,
  stageVariant,
  warningText,
  warningVariant,
} from '../procedure-list-wording';
import { POOLED_BADGE, isPooled, pooledTitle } from '../procedure-wording';
import { listKey, ProcedureMemory, type RememberedList } from '../procedure-memory';

const COLUMNS: readonly FoldTableColumn<CollectionProcedureRowView>[] = [
  { key: 'period', label: 'Rythme · période' },
  { key: 'orders', label: 'Commandes', numeric: true },
  { key: 'stage', label: 'Étape en cours' },
  { key: 'dates', label: 'Calendrier' },
  { key: 'warnings', label: 'Avertissements' },
];

/**
 * **Comptabilité › Clôtures** — la table de
 * toutes les procédures de l'entité (plan
 * `plan-page-procedure-de-prelevement.md`, § 11, Hugo 2026-10-23). Une
 * procédure = une clôture ; une ligne mène à son détail, en quatre onglets.
 *
 * Le serveur rend les lignes triées (clôture la plus récente en haut, Hugo
 * 2026-10-24) avec leur étape, leurs commandes et leurs avertissements :
 * l'écran ne retrie ni ne recalcule rien. « Afficher les closes » relit avec les trois derniers mois.
 *
 * Les anciennes adresses `?entite=&lot=` (tableau de bord, liens gardés)
 * mènent au détail du lot qu'elles désignent.
 */
@Component({
  selector: 'app-procedure-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCheckboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './procedure-list-page.html',
  styleUrl: './procedure-list-page.scss',
})
export class ProcedureListPage {
  private readonly entitiesApi = inject(LegalEntitiesService);
  private readonly procedureApi = inject(CollectionProcedureService);
  private readonly memory = inject(ProcedureMemory);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly columns = COLUMNS;
  protected readonly pooled = isPooled;
  protected readonly pooledTitle = pooledTitle;
  protected readonly pooledBadge = POOLED_BADGE;
  protected readonly entities = signal<readonly LegalEntityView[]>([]);
  protected readonly entityId = signal<string | null>(
    this.route.snapshot.queryParamMap.get('entite'),
  );
  protected readonly includeClosed = signal(false);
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
  protected readonly rows = computed(() => this.list()?.rows ?? []);
  protected readonly orderCountLabel = (row: CollectionProcedureRowView): string =>
    row.orderCount === null ? '—' : String(row.orderCount);

  protected readonly rowKey = (row: CollectionProcedureRowView): string => row.id;
  protected readonly rowTone = rowTone;
  protected readonly rowTitle = procedureRowTitle;
  protected readonly stageLabel = stageLabel;
  protected readonly stageVariant = stageVariant;
  protected readonly rejectedByBank = rejectedByBankLabel;
  protected readonly deadlineLabel = rowDeadlineLabel;
  protected readonly deadlineMissed = deadlineMissed;
  protected readonly collectionLabel = rowCollectionLabel;
  protected readonly closureLabel = rowClosureLabel;
  protected readonly shownWarnings = shownWarnings;
  protected readonly warningText = warningText;
  protected readonly warningVariant = warningVariant;
  protected readonly nothing = {
    title: 'Aucune procédure',
    subtitle: 'Aucune clôture à venir ni ouverte pour cette entité.',
  };

  constructor() {
    void this.load();
  }

  /** Les entités, une ancienne adresse redirigée, puis la table. */
  protected async load(): Promise<void> {
    const key = listKey(this.entityId(), this.includeClosed());
    // Une ancienne adresse mène ailleurs : ni montrée, ni gardée.
    const legacy = this.route.snapshot.queryParamMap.has('lot');
    const known = legacy ? null : this.memory.lists.recall(key);
    const reading = ++this.reading;
    this.loadError.set(null);
    this.loading.set(known === null);
    this.stale.set(known !== null);
    if (known !== null) this.show(known);
    try {
      const fresh = await (legacy ? this.read() : this.memory.lists.read(key, () => this.read()));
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
    if (entityId === null || (await this.redirectLegacyAddress(entityId))) {
      return { entities, entityId, list: null };
    }
    return {
      entities,
      entityId,
      list: await this.procedureApi.list(entityId, this.includeClosed()),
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

  protected async showClosed(include: boolean): Promise<void> {
    this.includeClosed.set(include);
    await this.load();
  }

  protected async open(row: CollectionProcedureRowView): Promise<void> {
    await this.router.navigate([PROCEDURE_LIST_ROUTE, row.id]);
  }

  /**
   * `?entite=&lot=` — l'adresse d'avant la table : le détail de la procédure
   * qui porte ce lot, sur ce lot. Vrai si la page a été quittée.
   */
  private async redirectLegacyAddress(entityId: string): Promise<boolean> {
    const lot = this.route.snapshot.queryParamMap.get('lot');
    if (lot === null) {
      return false;
    }
    const view = await this.procedureApi.read({ legalEntityId: entityId }, lot);
    const procedureId = view.followed?.procedureId;
    if (procedureId === undefined) {
      return false;
    }
    await this.router.navigate([PROCEDURE_LIST_ROUTE, procedureId], {
      queryParams: { lot },
      replaceUrl: true,
    });
    return true;
  }
}
