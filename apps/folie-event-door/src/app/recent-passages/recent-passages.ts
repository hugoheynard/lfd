import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { DoorDesk } from '../data/door-desk';
import { levelOf } from '../data/judge';
import type { KeptPassage } from '../data/kept';
import { guestOf } from '../labels';
import { Words } from '../words/words';

const SHOWN = 3;

interface Row {
  readonly at: string;
  readonly name: string;
  readonly type: string;
  readonly said: string;
  readonly tone: 'ok' | 'warn' | 'bad' | 'quiet';
}

/** **Les derniers passages de cette porte**, refus compris, posés sur l'image. */
@Component({
  selector: 'app-recent-passages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rows().length > 0) {
      <section [attr.aria-label]="t().recent.title" data-recent>
        <ul>
          @for (row of rows(); track $index) {
            <li [class]="row.tone">
              <span class="dot" aria-hidden="true"></span>
              <span class="who"
                ><strong>{{ row.name }}</strong>
                @if (row.type !== '') {
                  <span class="type">&ngsp;· {{ row.type }}</span>
                }
              </span>
              <span class="said">{{ row.said }}</span>
              <span class="at">{{ time(row.at) }}</span>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styleUrl: './recent-passages.scss',
})
export class RecentPassages {
  private readonly desk = inject(DoorDesk);
  private readonly words = inject(Words);
  protected readonly t = this.words.t;

  protected readonly rows = computed((): readonly Row[] => {
    const passed = this.desk.passages().map((passage) => this.passedRow(passage));
    const refused = this.desk.refusals().map(({ at, ticketId, kind }): Row => ({
      at,
      ...this.whoOf(ticketId),
      said: this.t().verdict.words[kind].title,
      tone: levelOf(kind) === 'check' ? 'warn' : 'bad',
    }));
    return [...passed, ...refused].sort((a, b) => b.at.localeCompare(a.at)).slice(0, SHOWN);
  });

  protected time(at: string): string {
    return this.words.time(at);
  }

  private passedRow({ deviceAt: at, kind, ticketId, forced }: KeptPassage): Row {
    const { recent } = this.t();
    if (kind === 'exit') {
      return { at, name: recent.exit, type: '', said: '', tone: 'quiet' };
    }
    const who = kind === 'walk_in' ? { name: recent.walkIn, type: '' } : this.whoOf(ticketId);
    return forced
      ? { at, ...who, said: recent.forced, tone: 'warn' }
      : { at, ...who, said: recent.entry, tone: 'ok' };
  }

  private whoOf(ticketId: string | null): Pick<Row, 'name' | 'type'> {
    const ticket = ticketId === null ? undefined : this.desk.tickets().get(ticketId);
    if (ticket === undefined) {
      return { name: this.t().recent.aTicket, type: '' };
    }
    const type = this.desk.session()?.ticketTypes.find(({ id }) => id === ticket.ticketTypeId);
    return { name: guestOf(ticket), type: type === undefined ? '' : this.words.of(type.name) };
  }
}
