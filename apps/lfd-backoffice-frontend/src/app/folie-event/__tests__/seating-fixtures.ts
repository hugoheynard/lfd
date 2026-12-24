import type {
  SeatingAllergiesView,
  SeatingAllergyOptionsView,
  SeatingBookingView,
  SeatingCelebrationView,
  SeatingPartyRequestView,
  SeatingPartyView,
  SeatingPlanLookupView,
  SeatingPlanSpaceView,
  SeatingPlanSourceView,
  SeatingPlanTableView,
  SeatingPlanView,
  SeatingRoomSetupView,
  SeatingRoomView,
  SeatingServiceGuestView,
  SeatingServiceSheetView,
  SeatingSetupView,
  SeatingTableLayout,
  SeatingTableModelView,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { vi } from 'vitest';

export function layout(
  number: number,
  change: Partial<SeatingTableLayout> = {},
): SeatingTableLayout {
  return {
    number,
    shape: 'round',
    xCm: 200,
    yCm: 200,
    widthCm: 150,
    lengthCm: 150,
    rotationDeg: 0,
    seats: 4,
    arrangement: 'around',
    sections: [],
    closedSeats: [],
    modelId: null,
    ...change,
  };
}

/** Une mise en place, telle que son espace la montre. */
export function roomSetup(change: Partial<SeatingRoomSetupView> = {}): SeatingRoomSetupView {
  return { id: 'setup_1', name: 'Dîner assis', tables: [layout(1)], ...change };
}

export function setup(change: Partial<SeatingSetupView> = {}): SeatingSetupView {
  return { ...roomSetup(), roomId: 'room_1', archived: false, version: 5, ...change };
}

export function room(change: Partial<SeatingRoomView> = {}): SeatingRoomView {
  return {
    id: 'room_1',
    place: { type: 'folie_event_venue', id: 'v_1' },
    name: 'Folie Ground',
    maxAttendance: 120,
    widthCm: 1000,
    lengthCm: 800,
    doors: [],
    partitions: [],
    blocks: [],
    setups: [roomSetup()],
    archived: false,
    version: 3,
    ...change,
  };
}

export function tableModel(change: Partial<SeatingTableModelView> = {}): SeatingTableModelView {
  return {
    id: 'model_1',
    place: { type: 'folie_event_venue', id: 'v_1' },
    name: 'Banquet',
    stock: 12,
    shape: 'rectangle',
    widthCm: 240,
    lengthCm: 80,
    seats: 8,
    arrangement: 'facing',
    archived: false,
    version: 2,
    ...change,
  };
}

/** Une réservation ; chaque place est `[table, chaise]`, ou `null` à placer. */
export function booking(
  ref: string,
  seats: readonly (readonly [string, number] | null)[],
  change: Partial<SeatingBookingView> = {},
): SeatingBookingView {
  return {
    ref,
    name: `Famille ${ref}`,
    partyId: null,
    guests: seats.map((seat, index) => ({
      ref: `${ref}-${index + 1}`,
      name: null,
      categoryId: 'dinner',
      seat: seat === null ? null : { tableId: seat[0], seatNumber: seat[1] },
    })),
    ...change,
  };
}

export function party(
  bookingRefs: readonly string[],
  change: Partial<SeatingPartyView> = {},
): SeatingPartyView {
  return { id: 'p_1', locked: false, bookingRefs, scattered: false, ...change };
}

/** Un espace nu de 10 m sur 8 m, à l'origine. */
export function space(
  number: number,
  change: Partial<SeatingPlanSpaceView> = {},
): SeatingPlanSpaceView {
  return {
    number,
    name: `Espace ${number}`,
    roomId: `room_${number}`,
    setupId: null,
    xCm: 0,
    yCm: 0,
    widthCm: 1000,
    lengthCm: 800,
    doors: [],
    partitions: [],
    blocks: [],
    ...change,
  };
}

/** Un plan cohérent : les chaises et les comptes se lisent des réservations. */
export function plan(
  bookings: readonly SeatingBookingView[],
  tables: Readonly<Record<string, SeatingTableLayout>> = { t_1: layout(1) },
  parties: readonly SeatingPartyView[] = [],
  change: Partial<SeatingPlanView> = {},
): SeatingPlanView {
  const guests = bookings.flatMap((held) => held.guests);
  const views = Object.entries(tables).map(([id, table]): SeatingPlanTableView => ({
    ...table,
    id,
    seatList: Array.from({ length: table.seats }, (_, index) => ({
      number: index + 1,
      guestRef:
        guests.find(({ seat }) => seat?.tableId === id && seat.seatNumber === index + 1)?.ref ??
        null,
    })),
  }));
  return {
    subject: { type: 'folie_event_session', id: 's_1' },
    label: 'Soirée du jeudi',
    place: { type: 'folie_event_venue', id: 'v_1' },
    spaces: [space(1)],
    categories: [
      { id: 'dinner', name: 'Dîner' },
      { id: 'entry', name: 'Entrée seule' },
    ],
    seatedCategoryIds: ['dinner'],
    servesMeal: false,
    guestDeadlineHours: 48,
    tables: views,
    bookings,
    parties,
    requests: [],
    celebrations: [],
    capacity: views.reduce((sum, { seats }) => sum + seats, 0),
    guestCount: guests.length,
    seatedCount: guests.filter(({ seat }) => seat !== null).length,
    version: 1,
    ...change,
  };
}

/** La réservation `asker` veut rejoindre `target`. */
export function request(
  asker: string,
  target: string,
  change: Partial<SeatingPartyRequestView> = {},
): SeatingPartyRequestView {
  return {
    id: `${asker}-${target}`,
    bookingRef: asker,
    bookingName: `Famille ${asker}`,
    guestCount: 2,
    targetBookingRef: target,
    targetBookingName: `Famille ${target}`,
    targetTableNumbers: [],
    requestedAt: '2026-01-10T18:42:00.000Z',
    ...change,
  };
}

/** Le plan d'une autre séance, à reprendre. */
export function source(
  id: string,
  change: Partial<SeatingPlanSourceView> = {},
): SeatingPlanSourceView {
  return {
    subject: { type: 'folie_event_session', id },
    label: `Soirée ${id}`,
    carriesGuests: false,
    tableCount: 12,
    ...change,
  };
}

export function lookup(
  held: SeatingPlanView | null,
  sources: readonly SeatingPlanSourceView[] = [],
): SeatingPlanLookupView {
  const { label, place, categories } = held ?? plan([]);
  return { label, place, categories, plan: held, sources };
}

export function allergies(change: Partial<SeatingAllergiesView> = {}): SeatingAllergiesView {
  return { answer: 'unanswered', choices: [], note: '', answeredAt: null, ...change };
}

/** Sans `allergies` dans `change`, le champ est absent : l'accès est réservé. */
export function serviceGuest(
  ref: string,
  change: Partial<SeatingServiceGuestView> = {},
): SeatingServiceGuestView {
  return { ref, name: null, bookingRef: 'A', bookingName: 'Dupont', seatNumber: 1, ...change };
}

export function celebration(change: Partial<SeatingCelebrationView> = {}): SeatingCelebrationView {
  return {
    bookingRef: 'A',
    bookingName: 'Dupont',
    kind: 'birthday',
    note: '',
    guestRef: null,
    guestName: null,
    surprise: false,
    ...change,
  };
}

export function serviceSheet(
  guests: readonly SeatingServiceGuestView[],
  change: Partial<SeatingServiceSheetView> = {},
): SeatingServiceSheetView {
  return {
    label: 'Soirée du jeudi',
    readAt: '2026-01-10T18:42:00.000Z',
    fingerprint: 'f1',
    servesMeal: true,
    allergiesVisible: true,
    tables: [{ tableId: 't_1', number: 7, spaceName: null, guests, celebrations: [] }],
    unseated: [],
    unseatedCelebrations: [],
    totals: [],
    unansweredCount: 0,
    ...change,
  };
}

export function allergyOptions(): SeatingAllergyOptionsView {
  return {
    categories: [
      {
        key: 'nuts',
        label: 'Fruits à coque',
        entries: [
          { code: 'hazelnut', label: 'Noisettes' },
          { code: 'walnut', label: 'Noix' },
        ],
      },
      { key: 'milk', label: 'Lait', entries: [] },
    ],
    consentText: 'Nous gardons votre réponse 30 jours.',
    consentVersion: 'v1',
  };
}

export function panelRef() {
  const close = vi.fn();
  return { close, provider: { provide: FoldPanelRef, useValue: { close } } };
}

/** Un pixel vaut un centimètre, et le coin de la salle est en (0, 0) : l'air autour fait 60. */
export function layOutFloor(widthCm = 1000, lengthCm = 800, air = 60): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(-air, -air, widthCm + 2 * air, lengthCm + 2 * air),
  );
}

/** jsdom n'a pas de `PointerEvent` : un événement de souris qui en porte les deux champs lus. */
export function pointer(
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  clientX: number,
  clientY: number,
  pointerType = 'mouse',
): Event {
  return Object.assign(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true }), {
    pointerId: 1,
    pointerType,
  });
}

export function pick(root: ParentNode, selector: string): Element {
  const found = root.querySelector(selector);
  if (found === null) {
    throw new Error(`Introuvable : ${selector}`);
  }
  return found;
}

export function click(root: ParentNode, selector: string): void {
  pick(root, selector).dispatchEvent(new MouseEvent('click', { bubbles: true }));
}
