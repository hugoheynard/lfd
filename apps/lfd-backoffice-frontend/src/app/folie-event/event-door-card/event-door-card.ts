import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import { FoldCardComponent, FoldElementTitleComponent, FoldListboxComponent } from 'fold-ng';

import { DoorAccesses } from '../door-accesses/door-accesses';
import { DoorCounter } from '../door-counter/door-counter';
import { startLabel } from '../data/labels';

/**
 * **La porte**, séance par séance : le compteur et les passages signalés, puis
 * les téléphones qui scannent. Une séance seule se choisit toute seule ; un
 * accès ne s'ouvre que pour un événement en ligne ou suspendu.
 */
@Component({
  selector: 'app-fe-event-door-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DoorAccesses,
    DoorCounter,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
  ],
  templateUrl: './event-door-card.html',
  styleUrl: './event-door-card.scss',
})
export class EventDoorCard {
  readonly event = input.required<FolieEventEventView>();
  /** Ouvrir et couper un accès : `folie_event_door:write`. */
  readonly canWrite = input(false);

  readonly sessionId = signal<string | null>(null);

  protected readonly sessions = computed(() =>
    this.event().sessions.map(({ id, startsAt }) => ({ value: id, label: startLabel(startsAt) })),
  );
  /** Le choix fait, s'il est encore une séance de l'événement ; sinon la première. */
  readonly chosen = computed(() => {
    const options = this.sessions();
    return options.find(({ value }) => value === this.sessionId()) ?? options[0] ?? null;
  });
  readonly openable = computed(() => {
    const { status } = this.event();
    return status === 'published' || status === 'paused';
  });
}
