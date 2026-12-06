import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import type {
  ProductionDueThresholdsView,
  ProductionForecastView,
  ProductionGroupingView,
  ProductionWorksheetView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { parisToday } from '../../../shared/paris-today';
import { WorkshopClock } from '../../fiche-atelier/state/workshop-clock';
import { ProductionService } from '../../production.service';
import { WorksheetService } from '../../worksheet.service';
import { WorkstationsService } from '../../workstations.service';
import { dayTrancheGrid } from '../day-tranche-matrix';
import { tranchesNow } from '../day-tranches-section/day-tranches-section';
import { ForecastTable } from '../forecast-table/forecast-table';
import { trancheColumns, trancheFootRows, trancheRayons } from '../previsionnel-tranches';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * **La journée par tranche** — la troisième vue du prévisionnel (Hugo,
 * 2026-11-01) : la table de la matrice, une ligne par produit, une colonne
 * par tranche. Ce qu'il faut sortir DANS chaque tranche ; le jour même ou
 * passé, ce qui est sorti en face, avec l'état de la vue par tranche.
 *
 * 🔴 Les lignes et leurs totaux sont ceux du PRÉVISIONNEL de la journée —
 * toutes les catégories, réassorts compris (Hugo, 2026-11-01) ; le compte à
 * rebours ne fait que les répartir par tranche, le reste va « Sans heure ».
 * La fiche d'atelier n'apporte que le sorti. Sans l'un ou l'autre, la grille
 * reste juste et le dit. Le rangement vient du serveur, comme la matrice.
 */
@Component({
  selector: 'app-day-tranche-wall',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ForecastTable,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  providers: [WorkshopClock],
  templateUrl: './day-tranche-wall.html',
  styleUrl: './day-tranche-wall.scss',
})
export class DayTrancheWall {
  private readonly production = inject(ProductionService);
  private readonly worksheets = inject(WorksheetService);
  private readonly clock = inject(WorkshopClock);
  private readonly workstations = inject(WorkstationsService);

  /** La journée de service, `AAAA-MM-JJ`. */
  readonly date = input.required<string>();
  /** Le plan de la journée est-il arrêté ? `null` = la page ne l'a pas lu. */
  readonly planClosed = input<boolean | null>(null);

  protected readonly state = signal<LoadState>('loading');
  private readonly forecast = signal<ProductionForecastView | null>(null);
  private readonly due = signal<ProductionDueThresholdsView | null>(null);
  /** Le compte à rebours n'a pas répondu : rien n'est réparti. */
  protected readonly dueLost = signal(false);
  private readonly worksheet = signal<ProductionWorksheetView | null>(null);
  /** La fiche n'a pas répondu : ni unité, ni sorti. */
  protected readonly worksheetLost = signal(false);
  /**
   * Le rangement des SKU de la grille, demandé au serveur (plan des postes,
   * § 3.7). `null` : rien à ranger, ou la lecture a échoué (`shelvesLost`).
   */
  private readonly grouping = signal<ProductionGroupingView | null>(null);
  /** Le rangement ou les rayons n'ont pas pu être lus : tout est en « Rayon inconnu ». */
  protected readonly shelvesLost = signal(false);
  /** En mode prod, les postes n'ont pas pu être lus : la grille est rangée par rayon. */
  protected readonly workstationsLost = computed(
    () => this.grouping()?.workstationsKnown === false,
  );

  private readonly today = computed(() => parisToday());

  /** `null` pour un jour à venir : seulement les quantités. */
  private readonly now = computed(() =>
    this.date() > this.today()
      ? null
      : tranchesNow(this.date(), this.today(), this.clock.minutes()),
  );

  protected readonly grid = computed(() => {
    const forecast = this.forecast();
    return forecast === null
      ? null
      : dayTrancheGrid(forecast, this.date(), this.due(), this.worksheet(), this.now());
  });

  /**
   * L'état d'une tranche ne se dit que le jour même, fiche lue : sur un jour
   * passé, toutes seraient « Dépassée » ; à venir, aucune n'a commencé. Le
   * compte « sorti / à sortir », lui, est toujours là.
   */
  private readonly withState = computed(
    () => this.now() !== null && this.worksheet() !== null && this.date() === this.today(),
  );

  protected readonly columns = computed(() => {
    const grid = this.grid();
    return grid === null ? [] : trancheColumns(grid, this.withState(), this.planClosed());
  });

  protected readonly footRows = computed(() => {
    const grid = this.grid();
    return grid === null ? [] : trancheFootRows(grid);
  });

  protected readonly rayons = computed(() => {
    const grid = this.grid();
    return grid === null ? [] : trancheRayons(grid, this.grouping(), this.withState());
  });

  constructor() {
    effect(() => {
      void this.load(this.date());
    });
  }

  /** Le numéro de la dernière lecture : changer vite de journée n'affiche pas l'ancienne. */
  private readSeq = 0;

  protected async load(date: string = this.date()): Promise<void> {
    const seq = ++this.readSeq;
    this.state.set('loading');
    const [forecast, due, worksheet] = await Promise.allSettled([
      this.production.forecast(date, date),
      this.production.dueThresholds(date),
      this.worksheets.worksheet(date),
    ]);
    if (seq !== this.readSeq) {
      return;
    }
    if (forecast.status === 'rejected') {
      this.state.set('error');
      return;
    }
    this.forecast.set(forecast.value);
    this.due.set(due.status === 'fulfilled' ? due.value : null);
    this.dueLost.set(due.status === 'rejected');
    this.worksheet.set(worksheet.status === 'fulfilled' ? worksheet.value : null);
    this.worksheetLost.set(worksheet.status === 'rejected');
    // Le rangement des lignes que la grille montre — exactement celles-là.
    const skus = this.grid()?.rows.map((row) => row.sku) ?? [];
    const grouping = await this.readGrouping(skus);
    if (seq !== this.readSeq) {
      return;
    }
    this.grouping.set(grouping ?? null);
    this.shelvesLost.set(grouping === undefined || grouping?.shelvesKnown === false);
    this.state.set('ready');
  }

  /** `null` s'il n'y a rien à ranger, `undefined` si la lecture a échoué. */
  private async readGrouping(
    skus: readonly string[],
  ): Promise<ProductionGroupingView | null | undefined> {
    if (skus.length === 0) {
      return null;
    }
    try {
      return await this.workstations.grouping(skus);
    } catch {
      return undefined;
    }
  }
}
