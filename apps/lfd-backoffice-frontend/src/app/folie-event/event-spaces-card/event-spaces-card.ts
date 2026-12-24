import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventSpaceChoiceView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { type SpaceHolder, SpacesService } from '../data/spaces.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Où ça se tient** : les espaces du lieu, pour un événement ou pour toutes les dates
 * d'un récurrent. La jauge exploitable suit ce qu'on a choisi. Deux soirées au même
 * endroit à la même heure se signalent, elles ne se refusent pas.
 */
@Component({
  selector: 'app-fe-event-spaces-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    RouterLink,
  ],
  templateUrl: './event-spaces-card.html',
  styleUrl: './event-spaces-card.scss',
})
export class EventSpacesCard {
  private readonly api = inject(SpacesService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly holder = input.required<SpaceHolder>();
  /** Change quand l'événement change : son lieu, donc ses espaces, a pu bouger. */
  readonly revision = input(0);
  readonly editable = input(false, { transform: booleanAttribute });
  /** Le choix est enregistré : la jauge des séances a pu changer. */
  readonly changed = output();

  protected readonly state = signal<LoadState>('loading');
  protected readonly choice = signal<FolieEventSpaceChoiceView | null>(null);
  /** Comparé par son contenu : une relecture n'efface pas des espaces cochés, pas encore enregistrés. */
  private readonly saved = computed(
    () => (this.choice()?.spaces ?? []).filter(({ chosen }) => chosen).map(({ id }) => id),
    { equal: (a, b) => a.length === b.length && a.every((id, index) => id === b[index]) },
  );
  readonly selected = linkedSignal<ReadonlySet<string>>(() => new Set(this.saved()));

  protected readonly recurring = computed(() => this.holder().type === 'recurring-events');
  protected readonly clashes = computed(() =>
    (this.choice()?.clashes ?? []).map(({ eventId, title, startsAt, spaces }) => ({
      key: `${eventId} ${startsAt}`,
      link: ['/folie-event/evenements', eventId],
      title,
      where: `${startLabel(startsAt)}, ${spaces.join(', ')}`,
    })),
  );
  readonly canSave = computed(() => {
    const saved = this.saved();
    const selected = this.selected();
    const same = saved.length === selected.size && saved.every((id) => selected.has(id));
    return this.editable() && !this.gesture.busy() && !same;
  });

  constructor() {
    effect(() => {
      this.holder();
      this.revision();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    const holder = this.holder();
    if (this.choice() === null) {
      this.state.set('loading');
    }
    try {
      const choice = await this.api.of(holder);
      if (holder.id === this.holder().id) {
        this.choice.set(choice);
        this.state.set('ready');
      }
    } catch {
      this.state.set('error');
    }
  }

  toggle(id: string, checked: boolean): void {
    this.selected.update((held) => {
      const next = new Set(held);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  async save(): Promise<void> {
    if (this.canSave()) {
      await this.send([...this.selected()], 'Espaces enregistrés.');
    }
  }

  /** Oublie le choix propre de cette date. */
  async follow(): Promise<void> {
    await this.send(null, 'Cette date suit de nouveau l’événement récurrent.');
  }

  private async send(spaceIds: readonly string[] | null, success: string): Promise<void> {
    const version = this.choice()?.version ?? 0;
    const done = await this.gesture.run('Les espaces n’ont pas pu être enregistrés.', () =>
      this.api.choose(this.holder(), { spaceIds, version }),
    );
    if (done) {
      this.notify.success(success);
      this.changed.emit();
      await this.load();
    }
  }
}
