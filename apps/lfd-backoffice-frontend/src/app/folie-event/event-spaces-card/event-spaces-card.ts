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
import { namesOf, roomIn, spacesFor } from '../data/space-need';
import { type SpaceHolder, SpacesService } from '../data/spaces.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Où ça se tient** : les espaces du lieu, pour un événement ou pour toutes les dates
 * d'un récurrent. On peut vendre avant de choisir : la carte compare les billets pris aux
 * espaces, et propose ceux qu'il faut. La jauge exploitable suit ce qu'on a choisi. Deux soirées au même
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
  /** Les billets vendus face aux espaces cochés, enregistrés ou non ; `null` : rien à comparer. */
  protected readonly need = computed(() => {
    const choice = this.choice();
    if (choice === null || choice.sold === null || choice.spaces.length === 0) {
      return null;
    }
    const { sold, spaces } = choice;
    const picked = spaces.filter(({ id }) => this.selected().has(id));
    if (sold === 0 && picked.length > 0) {
      return null;
    }
    const room = roomIn(picked);
    const enough = picked.length > 0 && room !== null && sold <= room;
    const proposed = enough || sold === 0 ? null : spacesFor(sold, this.selected(), spaces);
    const tickets =
      sold === 0 ? 'Aucun billet pris' : `${sold} ${sold > 1 ? 'billets pris' : 'billet pris'}`;
    const message = enough
      ? `${tickets} : ${namesOf(picked)} ${picked.length > 1 ? 'suffisent' : 'suffit'} (${room}).`
      : picked.length === 0
        ? `${tickets}, espaces à attribuer. La vente continue sans attendre.`
        : room === null
          ? `${tickets}. Une jauge manque : impossible de dire si ces espaces suffisent.`
          : `${tickets}, et ${room} places dans ${namesOf(picked)} : il faut un espace de plus.`;
    return { message, enough, short: picked.length > 0 && room !== null && !enough, proposed };
  });
  protected readonly proposal = computed(() => {
    const proposed = this.need()?.proposed ?? null;
    return proposed === null || !this.editable()
      ? null
      : { spaces: proposed, label: `Attribuer ${namesOf(proposed)} (${roomIn(proposed)})` };
  });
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

  /** Enregistre la proposition, sans passer par les cases. */
  async assign(spaces: readonly { readonly id: string }[]): Promise<void> {
    if (this.editable() && !this.gesture.busy()) {
      await this.send(
        spaces.map(({ id }) => id),
        'Espaces attribués.',
      );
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
