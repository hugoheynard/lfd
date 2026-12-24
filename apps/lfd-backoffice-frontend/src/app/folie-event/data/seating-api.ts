import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AddSeatingSpacePayload,
  AddSeatingTableModelPayload,
  ArchiveSeatingRoomPayload,
  CarrySeatingPlanPayload,
  CorrectSeatingRoomPayload,
  CorrectSeatingSetupPayload,
  CorrectSeatingTableModelPayload,
  DecideSeatingPartyRequestPayload,
  DetachSeatingBookingPayload,
  DrawSeatingRoomPayload,
  DrawSeatingSetupPayload,
  FormSeatingPartyPayload,
  LayOutSeatingSpacePayload,
  LockSeatingPartyPayload,
  MoveSeatingGuestPayload,
  MoveSeatingSpacePayload,
  OpenSeatingPlanPayload,
  PlaceSeatingBookingsPayload,
  RecordSeatingAllergiesPayload,
  RecordSeatingCelebrationPayload,
  ReleaseSeatingBookingsPayload,
  SeatingAllergyOptionsView,
  SeatingPlanLookupView,
  SeatingPlanSettingsPayload,
  SeatingRoomView,
  SeatingServiceSheetView,
  SeatingSetupView,
  SeatingSubjectRef,
  SeatingTableLayout,
  SeatingTableModelView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';
import { GestureIntents, intentOptions, sentOnce } from '../../shared/gesture-intents';

const BASE = `${B2B_API_BASE}/seating`;

interface Created {
  readonly id: string;
}

/** Une séance de Folie Events, telle que le plan de table la désigne. */
export function sessionSubject(sessionId: string): SeatingSubjectRef {
  return { type: 'folie_event_session', id: sessionId };
}

/** Un lieu de Folie Events, tel que le plan de table le désigne. */
export function venuePlace(venueId: string): SeatingSubjectRef {
  return { type: 'folie_event_venue', id: venueId };
}

/**
 * **Le plan de table** (`/seating`). Une écriture ne rend jamais le plan :
 * l'écran relit ensuite. Une création part sous sa clé d'intention, gardée tant
 * que le même envoi n'a pas abouti.
 */
@Injectable({ providedIn: 'root' })
export class SeatingApi {
  private readonly http = inject(HttpClient);
  private readonly intents = new GestureIntents();

  rooms(place: SeatingSubjectRef): Promise<readonly SeatingRoomView[]> {
    return firstValueFrom(
      this.http.get<readonly SeatingRoomView[]>(urlOf(['rooms']), {
        params: { placeType: place.type, placeId: place.id },
      }),
    );
  }

  room(id: string): Promise<SeatingRoomView> {
    return firstValueFrom(this.http.get<SeatingRoomView>(urlOf(['rooms', id])));
  }

  drawRoom(payload: DrawSeatingRoomPayload): Promise<Created> {
    return this.create(['rooms'], payload);
  }

  correctRoom(id: string, payload: CorrectSeatingRoomPayload): Promise<void> {
    return this.put(['rooms', id], payload);
  }

  moveRoom(id: string, to: 'archive' | 'restore', version: number): Promise<void> {
    return this.post(['rooms', id, to], { version });
  }

  /** Les mises en place d'un espace, archivées comprises. */
  setups(roomId: string): Promise<readonly SeatingSetupView[]> {
    return firstValueFrom(
      this.http.get<readonly SeatingSetupView[]>(urlOf(['rooms', roomId, 'setups'])),
    );
  }

  setup(id: string): Promise<SeatingSetupView> {
    return firstValueFrom(this.http.get<SeatingSetupView>(urlOf(['setups', id])));
  }

  drawSetup(roomId: string, payload: DrawSeatingSetupPayload): Promise<Created> {
    return this.create(['rooms', roomId, 'setups'], payload);
  }

  correctSetup(id: string, payload: CorrectSeatingSetupPayload): Promise<void> {
    return this.put(['setups', id], payload);
  }

  moveSetup(id: string, to: 'archive' | 'restore', version: number): Promise<void> {
    return this.post(['setups', id, to], { version });
  }

  /** La bibliothèque de tables d'un lieu, modèles archivés compris. */
  tableModels(place: SeatingSubjectRef): Promise<readonly SeatingTableModelView[]> {
    return firstValueFrom(
      this.http.get<readonly SeatingTableModelView[]>(urlOf(['table-models']), {
        params: { placeType: place.type, placeId: place.id },
      }),
    );
  }

  addTableModel(payload: AddSeatingTableModelPayload): Promise<Created> {
    return this.create(['table-models'], payload);
  }

  correctTableModel(id: string, payload: CorrectSeatingTableModelPayload): Promise<void> {
    return this.put(['table-models', id], payload);
  }

  moveTableModel(id: string, to: 'archive' | 'restore', version: number): Promise<void> {
    return this.post(['table-models', id, to], { version });
  }

  plan(subject: SeatingSubjectRef): Promise<SeatingPlanLookupView> {
    return firstValueFrom(this.http.get<SeatingPlanLookupView>(urlOf(planPath(subject))));
  }

  openPlan(subject: SeatingSubjectRef, payload: OpenSeatingPlanPayload): Promise<void> {
    return this.create<void>(planPath(subject), payload);
  }

  carryPlan(subject: SeatingSubjectRef, payload: CarrySeatingPlanPayload): Promise<void> {
    return this.create<void>([...planPath(subject), 'carry'], payload);
  }

  configure(subject: SeatingSubjectRef, payload: SeatingPlanSettingsPayload): Promise<void> {
    return this.put([...planPath(subject), 'settings'], payload);
  }

  addSpace(subject: SeatingSubjectRef, payload: AddSeatingSpacePayload): Promise<void> {
    return this.create<void>([...planPath(subject), 'spaces'], payload);
  }

  moveSpace(
    subject: SeatingSubjectRef,
    number: number,
    payload: MoveSeatingSpacePayload,
  ): Promise<void> {
    return this.put([...planPath(subject), 'spaces', String(number)], payload);
  }

  layOutSpace(
    subject: SeatingSubjectRef,
    number: number,
    payload: LayOutSeatingSpacePayload,
  ): Promise<void> {
    return this.put([...planPath(subject), 'spaces', String(number), 'setup'], payload);
  }

  removeSpace(subject: SeatingSubjectRef, number: number): Promise<void> {
    return this.erase([...planPath(subject), 'spaces', String(number)]);
  }

  async addTable(subject: SeatingSubjectRef, table: SeatingTableLayout): Promise<void> {
    await this.create([...planPath(subject), 'tables'], table);
  }

  changeTable(subject: SeatingSubjectRef, id: string, table: SeatingTableLayout): Promise<void> {
    return this.put([...planPath(subject), 'tables', id], table);
  }

  removeTable(subject: SeatingSubjectRef, id: string): Promise<void> {
    return this.erase([...planPath(subject), 'tables', id]);
  }

  place(subject: SeatingSubjectRef, payload: PlaceSeatingBookingsPayload): Promise<void> {
    return this.post([...planPath(subject), 'placements'], payload);
  }

  moveGuest(subject: SeatingSubjectRef, payload: MoveSeatingGuestPayload): Promise<void> {
    return this.post([...planPath(subject), 'guest-moves'], payload);
  }

  release(subject: SeatingSubjectRef, payload: ReleaseSeatingBookingsPayload): Promise<void> {
    return this.post([...planPath(subject), 'releases'], payload);
  }

  async gather(subject: SeatingSubjectRef, payload: FormSeatingPartyPayload): Promise<void> {
    await this.create([...planPath(subject), 'parties'], payload);
  }

  lock(
    subject: SeatingSubjectRef,
    partyId: string,
    payload: LockSeatingPartyPayload,
  ): Promise<void> {
    return this.put([...planPath(subject), 'parties', partyId, 'lock'], payload);
  }

  detach(
    subject: SeatingSubjectRef,
    partyId: string,
    payload: DetachSeatingBookingPayload,
  ): Promise<void> {
    return this.post([...planPath(subject), 'parties', partyId, 'detachments'], payload);
  }

  decideRequest(
    subject: SeatingSubjectRef,
    requestId: string,
    payload: DecideSeatingPartyRequestPayload,
  ): Promise<void> {
    return this.put([...planPath(subject), 'requests', requestId], payload);
  }

  serviceSheet(subject: SeatingSubjectRef): Promise<SeatingServiceSheetView> {
    return firstValueFrom(
      this.http.get<SeatingServiceSheetView>(urlOf([...planPath(subject), 'service-sheet'])),
    );
  }

  allergyOptions(subject: SeatingSubjectRef): Promise<SeatingAllergyOptionsView> {
    return firstValueFrom(
      this.http.get<SeatingAllergyOptionsView>(urlOf([...planPath(subject), 'allergy-options'])),
    );
  }

  /** Une donnée de santé part dans le corps, jamais dans l'adresse. */
  recordAllergies(
    subject: SeatingSubjectRef,
    guestRef: string,
    payload: RecordSeatingAllergiesPayload,
  ): Promise<void> {
    return this.put([...planPath(subject), 'guests', guestRef, 'allergies'], payload);
  }

  eraseAllergies(subject: SeatingSubjectRef, guestRef: string): Promise<void> {
    return this.erase([...planPath(subject), 'guests', guestRef, 'allergies']);
  }

  recordCelebration(
    subject: SeatingSubjectRef,
    bookingRef: string,
    payload: RecordSeatingCelebrationPayload,
  ): Promise<void> {
    return this.put([...planPath(subject), 'bookings', bookingRef, 'celebration'], payload);
  }

  eraseCelebration(subject: SeatingSubjectRef, bookingRef: string): Promise<void> {
    return this.erase([...planPath(subject), 'bookings', bookingRef, 'celebration']);
  }

  /** La clé tient à l'adresse ET au contenu : corriger la saisie est une autre intention. */
  private create<T = Created>(
    path: readonly string[],
    body:
      | DrawSeatingRoomPayload
      | DrawSeatingSetupPayload
      | AddSeatingTableModelPayload
      | OpenSeatingPlanPayload
      | CarrySeatingPlanPayload
      | SeatingTableLayout
      | AddSeatingSpacePayload
      | FormSeatingPartyPayload,
  ): Promise<T> {
    const url = urlOf(path);
    return sentOnce(this.intents, `${url} ${JSON.stringify(body)}`, (intentKey) =>
      firstValueFrom(this.http.post<T>(url, body, intentOptions(intentKey))),
    );
  }

  private async post(
    path: readonly string[],
    body:
      | ArchiveSeatingRoomPayload
      | PlaceSeatingBookingsPayload
      | MoveSeatingGuestPayload
      | ReleaseSeatingBookingsPayload
      | DetachSeatingBookingPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.post<void>(urlOf(path), body));
  }

  private async put(
    path: readonly string[],
    body:
      | CorrectSeatingRoomPayload
      | CorrectSeatingSetupPayload
      | LayOutSeatingSpacePayload
      | CorrectSeatingTableModelPayload
      | SeatingPlanSettingsPayload
      | SeatingTableLayout
      | MoveSeatingSpacePayload
      | LockSeatingPartyPayload
      | DecideSeatingPartyRequestPayload
      | RecordSeatingAllergiesPayload
      | RecordSeatingCelebrationPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(urlOf(path), body));
  }

  private async erase(path: readonly string[]): Promise<void> {
    await firstValueFrom(this.http.delete<void>(urlOf(path)));
  }
}

function planPath({ type, id }: SeatingSubjectRef): readonly string[] {
  return ['plans', type, id];
}

function urlOf(path: readonly string[]): string {
  return [BASE, ...path.map(encodeURIComponent)].join('/');
}
