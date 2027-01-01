import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';

import { Door } from '../data/door';
import { DoorDesk } from '../data/door-desk';
import { entryTimes, paceAt, paceTrace } from '../data/night';
import { Words } from '../words/words';

/** Au-delà, la jauge passe à l'orange et dit combien de places restent. */
const NEARLY_FULL = 0.9;
/** Le rythme retombe même quand personne ne passe. */
const PACE_EVERY_MS = 10_000;
const TRACE_MINUTES = 10;
const TRACE = { width: 60, height: 24, margin: 2 } as const;
const RING_LENGTH = 2 * Math.PI * 32;

/** **Combien sont là**, sur combien, et à quel rythme ils entrent par cette porte. */
@Component({
  selector: 'app-presence-gauge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './presence-gauge.html',
  styleUrl: './presence-gauge.scss',
})
export class PresenceGauge {
  private readonly door = inject(Door);
  private readonly desk = inject(DoorDesk);
  private readonly words = inject(Words);
  private readonly now = signal(this.door.now().getTime());

  protected readonly t = this.words.t;
  protected readonly present = computed(() => this.desk.presence()?.present ?? 0);
  protected readonly room = computed(() => {
    const max = this.desk.session()?.session.maxAttendance ?? null;
    if (max === null || max <= 0) {
      return null;
    }
    const part = Math.min(1, this.present() / max);
    return {
      max,
      percent: this.words.percent(part),
      gap: RING_LENGTH * (1 - part),
      left: Math.max(0, max - this.present()),
      nearly: part >= NEARLY_FULL,
    };
  });
  protected readonly entered = computed(() => {
    const here = this.desk.entriesHere();
    let entered = 0;
    let expected = 0;
    for (const { id, state } of this.desk.tickets().values()) {
      const isIn = state === 'used' || here.has(id);
      entered += isIn ? 1 : 0;
      expected += isIn || state === 'valid' ? 1 : 0;
    }
    return this.t().gauge.entered(entered, expected);
  });
  private readonly times = computed(() => entryTimes(this.desk.passages()));
  /** Un passage plus récent que le dernier tour d'horloge compte tout de suite. */
  private readonly at = computed(() => Math.max(this.now(), this.times().at(-1) ?? 0));
  protected readonly pace = computed(() => paceAt(this.times(), this.at()));
  protected readonly trace = computed(() => {
    const counts = paceTrace(this.times(), this.at(), TRACE_MINUTES);
    const top = Math.max(1, ...counts);
    const { width, height, margin } = TRACE;
    return counts
      .map((count, index) => {
        const x = margin + (index * (width - 2 * margin)) / (TRACE_MINUTES - 1);
        const y = height - margin - (count / top) * (height - 2 * margin);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  });
  protected readonly ring = RING_LENGTH;

  constructor() {
    const timer = setInterval(() => this.now.set(this.door.now().getTime()), PACE_EVERY_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
