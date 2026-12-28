import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { FoldButtonComponent, FoldSearchComponent } from 'fold-ng';

import { DoorDesk } from '../data/door-desk';
import { clockLabel, guestOf, hostOf } from '../labels';
import { matches, searchKey } from './search-key';

/** Une lettre seule rendrait la moitié de la salle. */
const MIN_LENGTH = 2;
const SHOWN_MAX = 20;

/** **Chercher un billet par nom ou par code**, dans la liste du téléphone : avec ou sans réseau. */
@Component({
  selector: 'app-name-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldSearchComponent],
  templateUrl: './name-search.html',
  styleUrl: './name-search.scss',
})
export class NameSearch {
  private readonly desk = inject(DoorDesk);
  /** Le billet choisi, par son identifiant. */
  readonly chosen = output<string>();
  readonly closed = output();

  protected readonly text = signal('');
  private readonly found = computed(() => {
    const words = searchKey(this.text());
    return words.length < MIN_LENGTH
      ? null
      : [...this.desk.tickets().values()].filter((ticket) => matches(ticket, words));
  });
  protected readonly hidden = computed(() => Math.max(0, (this.found()?.length ?? 0) - SHOWN_MAX));
  protected readonly rows = computed(() => {
    const here = this.desk.entriesHere();
    return (
      this.found()
        ?.slice(0, SHOWN_MAX)
        .map((ticket) => {
          const at =
            here.get(ticket.id)?.deviceAt ?? ticket.firstEntryDeviceAt ?? ticket.firstEntryAt;
          const state =
            ticket.state === 'cancelled'
              ? 'annulé'
              : at === null
                ? ''
                : `entré à ${clockLabel(at)}`;
          return {
            id: ticket.id,
            name: guestOf(ticket),
            detail: [hostOf(ticket), ticket.code, state].filter(Boolean).join(' · '),
          };
        }) ?? null
    );
  });
}
