import { signal } from '@angular/core';
import type { HandoverQueueView, ProductionPackingView } from '@lfd/contracts';
import type {
  CustomerNudgesView,
  DayStockOverviewView,
  DaySupervisionView,
  ProductionProblemsView,
  ProductionWorksheetView,
} from '@lfd/backoffice-contracts';

import { afterFailure, type ColumnState, FAILED, LOADING, readInto, ready } from './column-state';
import type { QualityBoardStore } from './quality-board.store';
import { serverDayOf } from './supervision-day';
import type { SupervisionColumn as Column } from './supervision-links';
import type { SupervisionService } from './supervision.service';

/**
 * **Les quatre lectures de la Supervision et leurs états** — le jour, puis les
 * trois colonnes, chacune avec le sien : une lecture qui échoue n'efface pas
 * les autres (plan §9). Sorties de la page pour la garder sous les 300 lignes.
 *
 * Le jour est celui du SERVEUR : `supervision/day` sans date le donne, puis
 * les trois colonnes le lisent. `chosen` est le jour choisi à l'écran, `null`
 * pour suivre le serveur, minuit compris.
 */
export class SupervisionReads {
  /** Le jour supervisé, appris du serveur. `null` tant qu'il ne l'a pas dit. */
  readonly date = signal<string | null>(null);
  /** Le jour du SERVEUR — l'origine d'Hier / Aujourd'hui / Demain. */
  readonly serverDay = signal<string | null>(null);

  readonly day = signal<ColumnState<DaySupervisionView>>(LOADING);
  readonly preparation = signal<ColumnState<ProductionWorksheetView>>(LOADING);
  readonly packing = signal<ColumnState<ProductionPackingView>>(LOADING);
  readonly handover = signal<ColumnState<HandoverQueueView>>(LOADING);
  /** L'onglet Stock (lot S1), relu avec les colonnes : au même rythme. */
  readonly stock = signal<ColumnState<DayStockOverviewView>>(LOADING);
  /** Les relances d'un retrait en retard (2026-10-25), relues avec la colonne du retrait. */
  readonly nudges = signal<ColumnState<CustomerNudgesView>>(LOADING);
  /** Les problèmes ouverts du fournil (`fournil/les-niveaux-de-suivi.md`), relus avec la colonne. */
  readonly problems = signal<ColumnState<ProductionProblemsView>>(LOADING);

  constructor(
    private readonly service: SupervisionService,
    private readonly quality: QualityBoardStore,
    private readonly chosen: () => string | null,
  ) {}

  /** Tout relire depuis le jour du serveur — le premier chargement, ou quand il a échoué. */
  async load(): Promise<void> {
    const all = [
      this.day,
      this.preparation,
      this.packing,
      this.handover,
      this.stock,
      this.nudges,
      this.problems,
    ];
    all.forEach((column) => column.set(LOADING));
    this.quality.reset();
    let day: DaySupervisionView;
    try {
      day = await this.service.day(this.chosen() ?? undefined);
    } catch {
      // Sans le jour du serveur, aucune colonne ne sait quoi lire.
      all.forEach((column) => column.set(FAILED));
      return;
    }
    this.learn(day);
    await this.readColumns(day.date);
  }

  /**
   * La relecture périodique : elle ne vide jamais une colonne, elle dit
   * qu'elle a échoué. `on-turn` : le jour seul, et les colonnes seulement si
   * minuit l'a fait tourner.
   */
  async refresh(columns: 'always' | 'on-turn' = 'always'): Promise<void> {
    const before = this.date();
    if (before === null) {
      return;
    }
    try {
      this.learn(await this.service.day(this.chosen() ?? undefined));
    } catch {
      this.day.update(afterFailure);
    }
    const date = this.date();
    if (date !== null && (columns === 'always' || date !== before)) {
      await this.readColumns(date);
    }
  }

  /** Réessayer UNE colonne ; sans jour connu, c'est tout l'écran qu'il faut relire. */
  async retry(column: Column): Promise<void> {
    const date = this.date();
    if (date === null) {
      return this.load();
    }
    await this.readColumn(column, date, true);
  }

  /** Réessayer l'onglet Stock ; sans jour connu, tout l'écran. */
  async retryStock(): Promise<void> {
    const date = this.date();
    if (date === null) {
      return this.load();
    }
    await this.readStock(date, true);
  }

  private learn(day: DaySupervisionView): void {
    this.day.set(ready(day));
    // Minuit est passé au serveur : l'écran le suit, s'il n'a pas choisi.
    this.date.set(day.date);
    this.serverDay.set(serverDayOf(day, this.chosen()));
  }

  private async readColumns(date: string): Promise<void> {
    await Promise.all([
      this.readColumn('preparation', date),
      this.readColumn('packing', date),
      this.readColumn('handover', date),
      this.readStock(date),
      this.readNudges(),
      this.readProblems(),
      this.quality.read(date),
    ]);
  }

  /** Relire les relances du jour — après un geste, sans attendre la relecture périodique. */
  readNudges(): Promise<void> {
    const date = this.date();
    if (date === null) {
      return Promise.resolve();
    }
    const current = (): boolean => date === this.date();
    return readInto(this.nudges, () => this.service.customerNudges(date), current);
  }

  /** Relire les problèmes du fournil — après « Marquer traité », sans attendre la relecture. */
  readProblems(): Promise<void> {
    const date = this.date();
    if (date === null) {
      return Promise.resolve();
    }
    const current = (): boolean => date === this.date();
    return readInto(this.problems, () => this.service.productionProblems(date), current);
  }

  private readStock(date: string, reset = false): Promise<void> {
    const current = (): boolean => date === this.date();
    return readInto(this.stock, () => this.service.stock(date), current, reset);
  }

  private readColumn(column: Column, date: string, reset = false): Promise<void> {
    // Le jour a pu changer pendant la lecture : on ne pose pas hier sur aujourd'hui.
    const current = (): boolean => date === this.date();
    switch (column) {
      case 'preparation':
        return readInto(this.preparation, () => this.service.preparation(date), current, reset);
      case 'packing':
        return readInto(this.packing, () => this.service.packing(date), current, reset);
      case 'handover':
        return readInto(this.handover, () => this.service.handover(date), current, reset);
    }
  }
}
