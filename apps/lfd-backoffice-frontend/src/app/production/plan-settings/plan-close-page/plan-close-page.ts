import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ProductionAutomaticCloseView } from '@lfd/backoffice-contracts';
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
} from 'fold-ng';

import { parisToday } from '../../../shared/paris-today';
import { ProductionSettingsService } from '../../production-settings.service';
import { dayLabelOf } from '../../worksheet-day';
import { readProductionSettings } from '../production-settings.reading';

const DAY_BEFORE = 1;
const SAME_DAY = 0;

/** « 23 h », « 23 h 30 » — l'heure comme l'équipe la dit. */
function spokenTime(time: string): string {
  const [hours = '', minutes = ''] = time.split(':');
  const hour = String(Number(hours));
  return minutes === '00' ? `${hour} h` : `${hour} h ${minutes}`;
}

/**
 * « la veille, 23 h (rattrapage compris) », « le jour même, 0 h 30 (…) » —
 * l'arrêt automatique tel que l'heure limite générale le fixe.
 */
export function automaticCloseLabel(close: ProductionAutomaticCloseView): string {
  const when =
    close.daysBefore === DAY_BEFORE
      ? 'la veille'
      : close.daysBefore === SAME_DAY
        ? 'le jour même'
        : `${String(close.daysBefore)} jours avant`;
  return `${when}, ${spokenTime(close.time)} (rattrapage compris)`;
}

/**
 * **Plan de production › Arrêt du plan** (`documentation/fournil/arret-du-plan.md`)
 * — quand le plan du lendemain s'arrête, et les jours où le fournil ne produit
 * pas.
 *
 * L'arrêt se lit ici, il ne s'y règle pas : il tombe à l'heure limite générale,
 * rattrapage compris (`limites-de-commande/plan-une-seule-heure.md`, § 5), avec
 * le lien vers Réglages › Commandes › Heure limite.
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
  ],
  templateUrl: './plan-close-page.html',
  styleUrl: './plan-close-page.scss',
})
export class PlanClosePage {
  private readonly api = inject(ProductionSettingsService);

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
