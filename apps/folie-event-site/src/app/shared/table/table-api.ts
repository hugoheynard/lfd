import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AnswerFolieEventAllergiesPayload,
  CelebrateFolieEventPayload,
  FolieEventGuestLinkView,
  FolieEventPartyCodeView,
  FolieEventPartyJoinedView,
  JoinFolieEventPartyPayload,
  NameFolieEventGuestPayload,
  NameMyselfPayload,
} from '@lfd/folie-event-contracts';
import { firstValueFrom } from 'rxjs';

import { accessHeaders, PUBLIC_API } from '../public-api';

export const TABLE_URL = `${PUBLIC_API}/tickets/table`;
export const GUEST_URL = `${PUBLIC_API}/guest`;

/** L'en-tête du lien d'un convive : il n'ouvre pas les billets, et l'inverse non plus. */
const GUEST_HEADER = 'x-folie-event-guest';

export const guestHeaders = (token: string): Record<string, string> => ({ [GUEST_HEADER]: token });

/**
 * Les gestes de la table : ceux de l'acheteur, par le jeton de ses billets, et
 * ceux du convive, par le sien. Un jeton ne voyage que dans un en-tête.
 */
@Injectable({ providedIn: 'root' })
export class TableApi {
  private readonly http = inject(HttpClient);

  createCode(token: string): Promise<FolieEventPartyCodeView> {
    return firstValueFrom(
      this.http.post<FolieEventPartyCodeView>(`${TABLE_URL}/code`, null, {
        headers: accessHeaders(token),
      }),
    );
  }

  join(token: string, payload: JoinFolieEventPartyPayload): Promise<FolieEventPartyJoinedView> {
    return firstValueFrom(
      this.http.post<FolieEventPartyJoinedView>(`${TABLE_URL}/join`, payload, {
        headers: accessHeaders(token),
      }),
    );
  }

  celebrate(token: string, payload: CelebrateFolieEventPayload): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(`${TABLE_URL}/celebration`, payload, { headers: accessHeaders(token) }),
    );
  }

  eraseCelebration(token: string): Promise<void> {
    return firstValueFrom(
      this.http.delete<void>(`${TABLE_URL}/celebration`, { headers: accessHeaders(token) }),
    );
  }

  nameGuest(token: string, ticketId: string, payload: NameFolieEventGuestPayload): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(
        `${PUBLIC_API}/tickets/${encodeURIComponent(ticketId)}/attendee`,
        payload,
        { headers: accessHeaders(token) },
      ),
    );
  }

  /** Un lien neuf : le précédent ne s'ouvre plus. */
  renewGuestLink(token: string, ticketId: string): Promise<FolieEventGuestLinkView> {
    return firstValueFrom(
      this.http.post<FolieEventGuestLinkView>(
        `${PUBLIC_API}/tickets/${encodeURIComponent(ticketId)}/guest-link`,
        null,
        { headers: accessHeaders(token) },
      ),
    );
  }

  nameMyself(guestToken: string, payload: NameMyselfPayload): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(`${GUEST_URL}/name`, payload, { headers: guestHeaders(guestToken) }),
    );
  }

  answerAllergies(guestToken: string, payload: AnswerFolieEventAllergiesPayload): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(`${GUEST_URL}/allergies`, payload, { headers: guestHeaders(guestToken) }),
    );
  }

  eraseAllergies(guestToken: string): Promise<void> {
    return firstValueFrom(
      this.http.delete<void>(`${GUEST_URL}/allergies`, { headers: guestHeaders(guestToken) }),
    );
  }
}
