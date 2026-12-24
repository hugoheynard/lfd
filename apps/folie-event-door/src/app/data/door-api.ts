import { HttpClient, HttpErrorResponse, type HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  FOLIE_EVENT_DOOR_HEADER,
  FOLIE_EVENT_DOOR_REFUSED,
  FOLIE_EVENT_DOOR_SCAN_OVER,
  type FolieEventDoorChangesView,
  type FolieEventDoorOpenedView,
  type FolieEventDoorPassagesPayload,
  type FolieEventDoorPassagesView,
  type FolieEventDoorSessionView,
  type FolieEventDoorTablesView,
  type FolieEventOpenDoorPayload,
} from '@lfd/folie-event-contracts';
import { firstValueFrom, type Observable, timeout } from 'rxjs';

import { DoorClock } from './door-clock';

const ROOT = '/api/lfd/folie-event/door';
const ANSWER_WITHIN_MS = 15_000;

/**
 * Pourquoi un appel n'a pas abouti :
 * - `unreachable` : pas de réseau, une panne, ou une réponse qui n'est pas la
 *   nôtre (le portail d'un wifi public répond 200 ou 403 à notre place) ;
 * - `refused` : le serveur ne reconnaît plus ce téléphone ;
 * - `over` : la séance est finie, il reste à déposer ;
 * - `throttled` : trop d'appels depuis cette adresse ;
 * - `invalid` : l'envoi lui-même est refusé ; `not_found` : le code d'ouverture.
 */
export type DoorFailureKind =
  'unreachable' | 'refused' | 'over' | 'throttled' | 'invalid' | 'not_found';

export class DoorFailure extends Error {
  constructor(
    readonly kind: DoorFailureKind,
    /** Ce que le serveur demande d'attendre. */
    readonly retryAfterMs: number | null = null,
  ) {
    super(kind);
  }
}

/** **Les routes de la porte**, réponses vérifiées avant d'y croire. */
@Injectable({ providedIn: 'root' })
export class DoorApi {
  private readonly http = inject(HttpClient);
  private readonly clock = inject(DoorClock);

  open(code: string): Promise<FolieEventDoorOpenedView> {
    const payload: FolieEventOpenDoorPayload = { code };
    return this.answer(
      this.http.post<FolieEventDoorOpenedView>(`${ROOT}/open`, payload, { observe: 'response' }),
      'token',
    );
  }

  session(token: string): Promise<FolieEventDoorSessionView> {
    return this.answer(
      this.http.get<FolieEventDoorSessionView>(`${ROOT}/session`, {
        observe: 'response',
        headers: { [FOLIE_EVENT_DOOR_HEADER]: token },
      }),
      'verificationKeys',
    );
  }

  changes(token: string, since: string): Promise<FolieEventDoorChangesView> {
    return this.answer(
      this.http.get<FolieEventDoorChangesView>(`${ROOT}/changes`, {
        observe: 'response',
        headers: { [FOLIE_EVENT_DOOR_HEADER]: token },
        params: { since },
      }),
      'cursor',
    );
  }

  tables(token: string): Promise<FolieEventDoorTablesView> {
    return this.answer(
      this.http.get<FolieEventDoorTablesView>(`${ROOT}/tables`, {
        observe: 'response',
        headers: { [FOLIE_EVENT_DOOR_HEADER]: token },
      }),
      'seats',
    );
  }

  deposit(
    token: string,
    payload: FolieEventDoorPassagesPayload,
  ): Promise<FolieEventDoorPassagesView> {
    return this.answer(
      this.http.post<FolieEventDoorPassagesView>(`${ROOT}/passages`, payload, {
        observe: 'response',
        headers: { [FOLIE_EVENT_DOOR_HEADER]: token },
      }),
      'results',
    );
  }

  /** @param mark le champ sans lequel la réponse n'est pas la nôtre. */
  private async answer<T extends object>(
    call: Observable<HttpResponse<T>>,
    mark: keyof T,
  ): Promise<T> {
    const from = Date.now();
    try {
      const { body, headers } = await firstValueFrom(call.pipe(timeout(ANSWER_WITHIN_MS)));
      if (typeof body !== 'object' || body === null || !(mark in body)) {
        throw new DoorFailure('unreachable');
      }
      this.clock.learn(headers.get('Date'), from, Date.now());
      return body;
    } catch (error) {
      throw error instanceof DoorFailure ? error : failureOf(error);
    }
  }
}

const SECOND_MS = 1_000;

function failureOf(error: unknown): DoorFailure {
  if (!(error instanceof HttpErrorResponse)) {
    return new DoorFailure('unreachable');
  }
  const body: unknown = error.error;
  const code = typeof body === 'object' && body !== null && 'code' in body ? body.code : null;
  if (code === FOLIE_EVENT_DOOR_REFUSED) {
    return new DoorFailure('refused');
  }
  if (code === FOLIE_EVENT_DOOR_SCAN_OVER) {
    return new DoorFailure('over');
  }
  switch (error.status) {
    case 429: {
      const seconds = Number(error.headers.get('Retry-After'));
      return new DoorFailure('throttled', seconds > 0 ? seconds * SECOND_MS : null);
    }
    case 400:
      return new DoorFailure('invalid');
    case 404:
      return new DoorFailure('not_found');
    default:
      return new DoorFailure('unreachable');
  }
}
