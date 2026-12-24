import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { Door } from '../data/door';
import { DoorDesk } from '../data/door-desk';
import { GiveBack } from '../give-back/give-back';
import { missingLabel } from '../labels';

/** **La fin** : la liste est effacée ; restent les passages que le serveur n'a pas. */
@Component({
  selector: 'app-closing-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, GiveBack],
  templateUrl: './closing-screen.html',
})
export class ClosingScreen {
  private readonly door = inject(Door);
  private readonly desk = inject(DoorDesk);

  protected readonly cut = computed(() => this.door.phase() === 'cut');
  protected readonly count = computed(
    () => this.desk.waiting().length + this.desk.setAside().length,
  );
  protected readonly missing = computed(() => missingLabel(this.count()));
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
