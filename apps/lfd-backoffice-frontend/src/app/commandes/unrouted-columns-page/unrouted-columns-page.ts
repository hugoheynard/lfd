import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { UnroutedPlannedColumnView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { serverMessageOf } from '../../production/server-message';
import { AdminCatalogService } from '../catalog.service';
import { orderEntryParams } from '../nouvelle-commande/order-entry-return';
import {
  plannedDayLabel,
  plannedLineSentence,
  type PlannedLineItem,
} from '../planned-column-words';
import { UnroutedColumnsService } from '../unrouted-columns.service';

type LoadState = 'loading' | 'error' | 'ready';

/** L'adresse de cette liste : la saisie y ramène une fois la commande passée. */
export const UNROUTED_COLUMNS_PATH = '/commandes/a-reprendre';

/** Une colonne telle que la liste la montre. */
interface UnroutedRow {
  readonly columnId: string;
  readonly companyName: string;
  readonly day: string;
  readonly lines: readonly string[];
}

/**
 * **« Commandes planifiées à reprendre »**
 * (`plan-reprise-commande-sans-creneau.md`, § 3.1–3.2) : les commandes que le
 * client a remplies dans son planificateur sans choisir ni mode ni heure, et
 * qui ont gelé manquées, leur jour pas encore passé.
 *
 * « Reprendre en saisie » crée le brouillon de la société et ouvre la saisie
 * dessus. Le bouton n'est montré qu'à qui peut saisir : voir la liste sans
 * pouvoir passer commande ne mène jamais à un refus.
 */
@Component({
  selector: 'app-unrouted-columns-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './unrouted-columns-page.html',
  styleUrl: './unrouted-columns-page.scss',
})
export class UnroutedColumnsPage {
  private readonly api = inject(UnroutedColumnsService);
  private readonly catalog = inject(AdminCatalogService);
  private readonly router = inject(Router);

  protected readonly canResume = inject(PermissionsStore).can('b2b_place_order:write');

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal<string | null>(null);
  private readonly columns = signal<readonly UnroutedPlannedColumnView[]>([]);
  /** Le catalogue du jour, par SKU — vide s'il ne se lit pas : les lignes se disent alors par SKU. */
  private readonly items = signal<ReadonlyMap<string, PlannedLineItem>>(new Map());

  /** La colonne dont la reprise est en vol, `null` sinon. */
  protected readonly resuming = signal<string | null>(null);
  /** Le refus de la dernière reprise : la phrase du serveur, la liste reste à l'écran. */
  protected readonly resumeError = signal<string | null>(null);

  protected readonly rows = computed<readonly UnroutedRow[]>(() => {
    const items = this.items();
    return this.columns().map((column) => ({
      columnId: column.columnId,
      companyName: column.companyName ?? column.companyId,
      day: plannedDayLabel(column.serviceDay),
      lines: column.lines.map((line) => plannedLineSentence(line, items.get(line.sku))),
    }));
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.loadError.set(null);
    try {
      const [columns, items] = await Promise.all([this.api.list(), this.readCatalogue()]);
      this.columns.set(columns);
      this.items.set(items);
      this.state.set('ready');
    } catch (error) {
      this.loadError.set(serverMessageOf(error));
      this.state.set('error');
    }
  }

  /** Crée le brouillon de la société, puis ouvre sa saisie ; un refus garde la liste. */
  protected async resume(columnId: string): Promise<void> {
    this.resuming.set(columnId);
    this.resumeError.set(null);
    try {
      const { companyId } = await this.api.draft(columnId);
      await this.router.navigate(['/nouvelle-commande', companyId], {
        queryParams: orderEntryParams(UNROUTED_COLUMNS_PATH),
      });
    } catch (error) {
      this.resumeError.set(serverMessageOf(error));
    } finally {
      this.resuming.set(null);
    }
  }

  /** Les noms ne sont qu'un confort : un catalogue illisible ne retient pas la liste. */
  private async readCatalogue(): Promise<ReadonlyMap<string, PlannedLineItem>> {
    try {
      const catalogue = await this.catalog.list();
      return new Map(catalogue.map((item) => [item.sku, item]));
    } catch {
      return new Map();
    }
  }
}
