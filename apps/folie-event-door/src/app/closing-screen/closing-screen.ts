import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldIconComponent } from 'fold-ng';

import { Door } from '../data/door';
import { DoorDesk } from '../data/door-desk';
import { GiveBack } from '../give-back/give-back';
import { Words } from '../words/words';

/** Les heures écrites sous les barres : au-delà, elles se touchent. */
const HOURS_SHOWN = 4;

/**
 * **La fin** : la liste est effacée ; restent les passages que le serveur n'a
 * pas, et le bilan de la porte, sans aucun nom.
 */
@Component({
  selector: 'app-closing-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldIconComponent, GiveBack],
  templateUrl: './closing-screen.html',
  styleUrl: './closing-screen.scss',
})
export class ClosingScreen {
  private readonly door = inject(Door);
  private readonly words = inject(Words);
  protected readonly t = this.words.t;
  protected readonly desk = inject(DoorDesk);

  protected readonly cut = computed(() => this.door.phase() === 'cut');
  protected readonly count = computed(
    () => this.desk.waiting().length + this.desk.setAside().length,
  );
  protected readonly peakAt = computed(() => {
    const peak = this.desk.recap()?.peak ?? null;
    const { peakAt, noPeak } = this.t().closing;
    return peak === null ? noPeak : peakAt(this.words.time(peak.at));
  });
  protected readonly bars = computed(() => {
    const quarters = this.desk.recap()?.quarters ?? [];
    const top = Math.max(1, ...quarters.map(({ entries }) => entries));
    return quarters.map(({ at, entries }) => ({
      at,
      height: `${String((100 * entries) / top)}%`,
      top: entries === top,
      said: this.t().closing.quarter(this.words.time(at), entries),
    }));
  });
  /** La première heure, la dernière, et deux entre elles. */
  protected readonly hours = computed(() => {
    const quarters = this.desk.recap()?.quarters ?? [];
    const shown = Math.min(HOURS_SHOWN, quarters.length);
    return Array.from({ length: shown }, (_, index) => {
      const quarter =
        quarters[Math.round((index * (quarters.length - 1)) / Math.max(1, shown - 1))];
      return quarter === undefined ? '' : this.words.time(quarter.at);
    });
  });
  protected readonly busy = signal(false);

  protected async send(): Promise<void> {
    this.busy.set(true);
    if (this.desk.setAside().length > 0) {
      await this.door.retryAside();
    }
    await this.door.sendAll();
    this.busy.set(false);
  }

  protected forget(): void {
    void this.door.giveBack();
  }
}
