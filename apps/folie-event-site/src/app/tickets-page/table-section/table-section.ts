import { httpResource } from '@angular/common/http';
import { Component, computed, input } from '@angular/core';
import type { FolieEventPublicTicketView, FolieEventTableView } from '@lfd/folie-event-contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldCardComponent } from 'fold-ng';

import { formatMoment } from '../../shared/format';
import { accessHeaders } from '../../shared/public-api';
import { lastRead, readingFailure } from '../../shared/table/last-read';
import { TABLE_URL } from '../../shared/table/table-api';
import { CelebrationNote } from './celebration-note/celebration-note';
import { GuestRow } from './guest-row/guest-row';
import { InviteFriends } from './invite-friends/invite-friends';
import { JoinFriends } from './join-friends/join-friends';

/**
 * **Votre table**, sous les billets d'une soirée qui en a un plan. Sans plan,
 * l'API répond 404 et rien ne s'affiche.
 *
 * ⚠️ « A répondu / n'a pas encore répondu » ne s'écrit pas : la vue ne dit pas si
 * les réponses en ligne sont ouvertes, et on relancerait un convive qui ne peut
 * pas répondre.
 */
@Component({
  selector: 'app-table-section',
  imports: [
    CelebrationNote,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    GuestRow,
    InviteFriends,
    JoinFriends,
  ],
  templateUrl: './table-section.html',
  styleUrl: './table-section.scss',
})
export class TableSection {
  readonly token = input.required<string>();
  readonly tickets = input.required<readonly FolieEventPublicTicketView[]>();

  private readonly reading = httpResource<FolieEventTableView>(() => {
    // Un billet rendu libère sa place : la table se relit avec la liste.
    this.tickets();
    return { url: TABLE_URL, headers: accessHeaders(this.token()) };
  });
  protected readonly view = lastRead(this.reading, this.token);
  protected readonly failure = computed(() => readingFailure(this.reading.error()));

  protected readonly deadline = computed(() => formatMoment(this.view()?.closesAt ?? ''));
  protected readonly evening = computed(() => {
    const ticket = this.tickets().find(({ state }) => state !== 'cancelled');
    return ticket === undefined
      ? 'la soirée'
      : `${ticket.eventTitle.fr}, ${formatMoment(ticket.startsAt)}`;
  });

  protected readonly guests = computed(() =>
    (this.view()?.guests ?? []).map((guest) => {
      const ticket = this.tickets().find(({ id }) => id === guest.ticketId);
      const ticketLabel =
        ticket === undefined ? 'Billet' : `Billet ${ticket.code} · ${ticket.ticketTypeName.fr}`;
      return {
        guest,
        ticketLabel,
        // Un billet entré ne change plus de nom : l'API le refuse.
        entered: ticket?.state === 'used',
      };
    }),
  );
  protected readonly celebrated = computed(() =>
    this.guests().map(({ guest, ticketLabel }) => ({
      ticketId: guest.ticketId,
      label: guest.name ?? ticketLabel,
    })),
  );

  protected reload(): void {
    this.reading.reload();
  }
}
