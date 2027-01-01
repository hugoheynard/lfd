import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { FoldIconComponent } from 'fold-ng';

import { DoorDesk } from '../data/door-desk';
import { DoorSync } from '../data/door-sync';
import { batteryState } from '../device/device-checks';
import { Words } from '../words/words';

const BATTERY_EVERY_MS = 60_000;
/** En dessous, le téléphone ne finira pas la nuit. */
const LOW_BATTERY = 0.2;

/** **L'état du téléphone**, en pastilles : hors ligne, ce qui attend de partir, la batterie. Tout va bien : il se tait. */
@Component({
  selector: 'app-link-pills',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldIconComponent],
  template: `
    <span class="link" data-link>
      @if (offline()) {
        <span class="door-pill warn"
          ><fold-icon name="offline" [size]="15" />{{ t().link.offline }}</span
        >
      }
      @if (waiting() > 0) {
        <span class="door-pill"
          ><fold-icon name="outgoing" [size]="15" />{{ t().link.toSend(waiting()) }}</span
        >
      }
    </span>
    @if (battery(); as level) {
      <span
        class="door-pill"
        role="img"
        [class.warn]="level.low"
        [attr.aria-label]="t().link.battery(level.text)"
        data-battery
        ><fold-icon name="battery" [size]="16" />{{ level.text }}</span
      >
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      min-height: 28px;
    }
    /* L'écran « prêt » dit déjà la batterie dans sa liste. */
    :host(.quiet) [data-battery] {
      display: none;
    }
    .link {
      display: contents;
    }
  `,
})
export class LinkPills {
  private readonly words = inject(Words);
  private readonly sync = inject(DoorSync);
  private readonly desk = inject(DoorDesk);
  private readonly charge = signal<Awaited<ReturnType<typeof batteryState>>>(null);

  protected readonly t = this.words.t;
  protected readonly offline = computed(() => this.sync.online() === false);
  protected readonly waiting = computed(() => this.desk.waiting().length);
  protected readonly battery = computed(() => {
    const charge = this.charge();
    return charge === null
      ? null
      : {
          text: this.words.percent(charge.level),
          low: !charge.charging && charge.level < LOW_BATTERY,
        };
  });

  constructor() {
    void this.look();
    const timer = setInterval(() => void this.look(), BATTERY_EVERY_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private async look(): Promise<void> {
    this.charge.set(await batteryState().catch(() => null));
  }
}
