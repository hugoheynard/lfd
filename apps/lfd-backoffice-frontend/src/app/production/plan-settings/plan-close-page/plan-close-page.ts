import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  ProductionAutomaticCloseView,
  ProductionPlanArrestView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { SettingRow } from '../../../reglages/commandes/setting-row/setting-row';
import { parisToday } from '../../../shared/paris-today';
import { ProductionSettingsService } from '../../production-settings.service';
import { dayLabelOf } from '../../worksheet-day';
import { effectiveFallback, momentInSentence, momentLabel } from '../plan-arrest-words';
import { readProductionSettings } from '../production-settings.reading';
import {
  PlanArrestDialog,
  type PlanArrestDialogData,
} from './plan-arrest-dialog/plan-arrest-dialog';

const AUTOMATIC: ProductionPlanArrestView = { mode: 'automatic' };

/**
 * « la veille, 23 h (rattrapage compris) », « le jour même, 0 h 30 (…) » —
 * l'heure d'arrêt du plan telle que l'heure limite générale la fixe.
 */
export function automaticCloseLabel(close: ProductionAutomaticCloseView): string {
  return `${momentLabel(close)} (rattrapage compris)`;
}

/**
 * **Plan de production › Arrêt du plan** (`documentation/fournil/arret-du-plan.md`)
 * — qui arrête le plan du lendemain, et les jours où le fournil ne produit pas.
 *
 * Le mode et l'arrêt de secours se règlent ici ; l'heure d'arrêt s'y lit
 * seulement : c'est l'heure limite générale, rattrapage compris, avec le lien
 * vers Réglages › Commandes › Heure limite. Sans elle, le manuel ne se choisit
 * pas : il n'y aurait ni alerte ni secours.
 */
@Component({
  selector: 'app-plan-close-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    SettingRow,
  ],
  templateUrl: './plan-close-page.html',
  styleUrl: './plan-close-page.scss',
})
export class PlanClosePage {
  private readonly api = inject(ProductionSettingsService);
  private readonly panelHost = inject(FoldPanelHostService);

  protected readonly settings = readProductionSettings();
  protected readonly canWrite = this.settings.canWrite;

  protected readonly newDay = signal('');
  protected readonly dayBusy = signal(false);
  protected readonly dayRefusal = signal<string | null>(null);

  protected readonly today = parisToday();

  /** « la veille, 23 h (rattrapage compris) », ou `null` sans heure limite posée. */
  protected readonly automaticClose = computed(() => {
    const close = this.settings.view()?.automaticClose ?? null;
    return close === null ? null : automaticCloseLabel(close);
  });

  /** Le réglage en vigueur ; absent de la réponse, il vaut automatique. */
  private readonly arrest = computed(() => this.settings.view()?.planArrest ?? AUTOMATIC);
  protected readonly manual = computed(() => this.arrest().mode === 'manual');

  /** Le secours, au jour et à l'heure où il arrêtera vraiment le plan ; `null` en automatique. */
  protected readonly fallback = computed(() => {
    const arrest = this.arrest();
    if (arrest.mode === 'automatic') {
      return null;
    }
    const effective = effectiveFallback(
      arrest.fallback,
      this.settings.view()?.automaticClose ?? null,
    );
    const moment = momentInSentence(effective);
    return {
      value: `${moment.charAt(0).toUpperCase()}${moment.slice(1)}`,
      hint:
        effective === arrest.fallback
          ? 'Si personne n’a arrêté le plan, il s’arrête seul à cette heure.'
          : `Réglé ${momentInSentence(arrest.fallback)} : l’heure d’arrêt du plan, plus tardive ou égale, compte à sa place.`,
    };
  });

  /** Sans heure limite, l'automatique est le seul choix : rien à modifier. */
  protected readonly canEditArrest = computed(
    () => this.canWrite() && (this.automaticClose() !== null || this.manual()),
  );

  protected readonly closedDays = computed(() =>
    (this.settings.view()?.closedDays ?? []).map((date) => ({ date, label: dayLabelOf(date) })),
  );

  protected readonly canAddDay = computed(
    () =>
      this.canWrite() &&
      !this.dayBusy() &&
      /^\d{4}-\d{2}-\d{2}$/u.test(this.newDay()) &&
      this.newDay() >= this.today &&
      !(this.settings.view()?.closedDays ?? []).includes(this.newDay()),
  );

  protected editArrest(): void {
    const data: PlanArrestDialogData = {
      arrest: this.arrest(),
      planStop: this.settings.view()?.automaticClose ?? null,
    };
    void this.panelHost.open(PlanArrestDialog, { data }).closed.then((saved) => {
      if (saved === true) {
        void this.settings.reload();
      }
    });
  }

  protected async addDay(): Promise<void> {
    if (!this.canAddDay()) {
      return;
    }
    await this.dayGesture(async () => {
      await this.api.addClosedDay(this.newDay());
      this.newDay.set('');
    });
  }

  protected async removeDay(date: string): Promise<void> {
    if (!this.canWrite() || this.dayBusy()) {
      return;
    }
    await this.dayGesture(() => this.api.removeClosedDay(date));
  }

  private async dayGesture(gesture: () => Promise<void>): Promise<void> {
    this.dayBusy.set(true);
    this.dayRefusal.set(null);
    try {
      await gesture();
      await this.settings.reload();
    } catch (error) {
      this.dayRefusal.set(httpErrorMessage(error, 'Le jour n’a pas pu être enregistré.'));
    } finally {
      this.dayBusy.set(false);
    }
  }
}
