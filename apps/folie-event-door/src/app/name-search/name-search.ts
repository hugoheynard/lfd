import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  signal,
} from '@angular/core';
import type { FolieEventDoorTicketView } from '@lfd/folie-event-contracts';
import { FoldSearchComponent } from 'fold-ng';

import { ChoiceBar } from '../choice-bar/choice-bar';
import { DoorDesk } from '../data/door-desk';
import { guestOf, hostOf } from '../labels';
import { Words } from '../words/words';
import { searchTickets } from './search-key';

/** Une lettre seule rendrait la moitié de la salle. */
const MIN_LENGTH = 2;
const SHOWN_MAX = 20;
const FILTERS = ['all', 'out', 'in'] as const;
type Filter = (typeof FILTERS)[number];

/** **Chercher un billet par nom ou par code**, dans la liste du téléphone : avec ou sans réseau. */
@Component({
  selector: 'app-name-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoiceBar, FoldSearchComponent],
  templateUrl: './name-search.html',
  styleUrl: './name-search.scss',
  host: { '(keydown.escape)': 'closed.emit()' },
})
export class NameSearch {
  private readonly desk = inject(DoorDesk);
  private readonly words = inject(Words);
  protected readonly t = this.words.t;
  /** Le billet choisi, par son identifiant. */
  readonly chosen = output<string>();
  readonly closed = output();

  protected readonly text = signal('');
  protected readonly filter = signal<Filter>('all');
  protected readonly filters = computed(() =>
    FILTERS.map((value) => ({ value, label: this.t().search.filters[value] })),
  );
  private readonly named = computed(() => {
    const text = this.text().trim();
    return text.length < MIN_LENGTH ? null : searchTickets([...this.desk.tickets().values()], text);
  });
  private readonly found = computed(() => {
    const filter = this.filter();
    return (
      this.named()
        ?.map((ticket) => ({ ticket, at: this.enteredAt(ticket) }))
        .filter(
          ({ ticket, at }) =>
            filter === 'all' ||
            (filter === 'in' ? at !== null : at === null && ticket.state !== 'cancelled'),
        ) ?? null
    );
  });
  /** Le nom est dans la liste, mais le filtre le cache : ce n'est pas « personne ». */
  protected readonly filteredOut = computed(() => (this.named()?.length ?? 0) > 0);
  protected readonly hidden = computed(() => Math.max(0, (this.found()?.length ?? 0) - SHOWN_MAX));
  protected readonly rows = computed(
    () =>
      this.found()
        ?.slice(0, SHOWN_MAX)
        .map(({ ticket, at }) => {
          const name = guestOf(ticket);
          const host = hostOf(ticket);
          const type = this.desk
            .session()
            ?.ticketTypes.find(({ id }) => id === ticket.ticketTypeId);
          return {
            id: ticket.id,
            name,
            initials: initialsOf(name),
            detail: [
              // L'un ou l'autre : la ligne se lit d'un coup d'œil.
              host === null ? type && this.words.of(type.name) : this.t().verdict.guestOf(host),
              ticket.code,
            ]
              .filter(Boolean)
              .join(' · '),
            ...this.stateOf(ticket, at),
          };
        }) ?? null,
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => host.querySelector('input')?.focus());
  }

  /** L'heure d'entrée, ici d'abord : la liste reçue peut être en retard sur ce téléphone. */
  private enteredAt(ticket: FolieEventDoorTicketView): string | null {
    return (
      this.desk.entriesHere().get(ticket.id)?.deviceAt ??
      ticket.firstEntryDeviceAt ??
      ticket.firstEntryAt
    );
  }

  private stateOf(
    { state }: FolieEventDoorTicketView,
    at: string | null,
  ): { readonly tone: '' | 'ok' | 'bad'; readonly said: string } {
    const { search } = this.t();
    if (state === 'cancelled') {
      return { tone: 'bad', said: search.cancelled };
    }
    return at === null
      ? { tone: '', said: search.notEntered }
      : { tone: 'ok', said: search.entered(this.words.time(at)) };
  }
}

/** La première lettre du premier mot et du dernier. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/u);
  const ends = words.length > 1 ? [words[0], words.at(-1)] : [words[0]];
  return ends.map((word) => [...(word ?? '')][0]?.toUpperCase() ?? '').join('');
}
