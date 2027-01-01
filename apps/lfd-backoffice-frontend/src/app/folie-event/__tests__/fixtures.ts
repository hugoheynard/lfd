import { HttpErrorResponse } from '@angular/common/http';
import type {
  FolieEventDoorAccessView,
  FolieEventDoorCounterView,
  FolieEventSessionView,
  FolieEventCalendarDayView,
  FolieEventCompanyView,
  FolieEventEventRowView,
  FolieEventEventView,
  FolieEventGuestTicketView,
  FolieEventGuestView,
  FolieEventBusinessLedgerAccountView,
  FolieEventLedgerEntityView,
  FolieEventLedgerExportFileView,
  FolieEventLedgerReadyPieceView,
  FolieEventLedgerSettings,
  FolieEventRecurringEventView,
  FolieEventThemeView,
  FolieEventSpaceChoiceView,
  FolieEventVenueView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';

/**
 * Les données de test de Folie Events. Les jours sont des sujets : aucun
 * composant ne les compare à l'horloge (`past` vient de l'API).
 */

/** Un refus de l'API, dans ses mots. */
export function refusal(message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status: 409, error: { message } });
}

export function company(id: string, archived = false): FolieEventCompanyView {
  return { id, name: `Société ${id}`, archived };
}

export function venue(id: string, legalEntityId = 'le_1'): FolieEventVenueView {
  return {
    id,
    legalEntityId,
    name: `Lieu ${id}`,
    address: { line1: '1 rue', line2: '', postalCode: '75001', city: 'Paris', countryCode: 'FR' },
    maxAttendance: 200,
    enteredMaxAttendance: 200,
    spaceCount: 0,
    spacesWithoutLimit: 0,
    status: 'active',
    version: 3,
  };
}

export function theme(id: string, legalEntityId = 'le_1'): FolieEventThemeView {
  return {
    id,
    legalEntityId,
    name: `Thème ${id}`,
    posterUrl: `https://cdn.test/${id}.jpg`,
    posterColor: null,
    text: { fr: `Texte ${id}` },
    status: 'active',
    version: 2,
  };
}

export function event(change: Partial<FolieEventEventView> = {}): FolieEventEventView {
  return {
    id: 'ev_1',
    number: 'EV-0001',
    legalEntityId: 'le_1',
    title: { fr: 'Soirée' },
    posterUrl: null,
    posterColor: null,
    status: 'draft',
    version: 7,
    venue: { id: 'v_1', name: 'Lieu v_1', archived: false },
    theme: null,
    startsAt: null,
    sessionCount: 0,
    capacity: 0,
    origin: null,
    text: null,
    slug: 'soiree',
    cancellationReason: null,
    opensAt: null,
    sessions: [],
    ticketTypes: [],
    payment: {
      vatRatePercent: null,
      holdMinutes: 10,
      latePaymentPolicy: 'refund',
      paymentMethods: [],
      cardAccount: null,
    },
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    offerQuota: null,
    offerQuotaPerStaff: null,
    buyerRefundHoursBefore: null,
    transferAllowed: true,
    transferInvitations: false,
    resale: { price: null, opens: 'sold_out', closesMinutesBefore: 120, feeCents: 0 },
    reportsToSibil: false,
    featured: false,
    soldOut: false,
    partnerLogos: [],
    ...change,
  };
}

/** Une ligne de la liste ; les dates sont le sujet, l'heure vient du test. */
export function eventRow(change: Partial<FolieEventEventRowView> = {}): FolieEventEventRowView {
  return {
    id: 'ev_1',
    number: 'EV-0001',
    legalEntityId: 'le_1',
    title: { fr: 'Fondance' },
    posterUrl: null,
    status: 'published',
    version: 7,
    venue: { id: 'v_1', name: 'Les Arcs', archived: false },
    theme: null,
    startsAt: '2027-01-05T18:30:00.000Z',
    sessionCount: 1,
    capacity: 120,
    origin: null,
    sessions: [
      {
        id: 's_1',
        startsAt: '2027-01-05T18:30:00.000Z',
        endsAt: '2027-01-05T22:30:00.000Z',
        capacity: 120,
        taken: 30,
      },
    ],
    spaces: [],
    featured: false,
    soldOut: false,
    sellsAfterStart: false,
    ...change,
  };
}

export function recurring(
  change: Partial<FolieEventRecurringEventView> = {},
): FolieEventRecurringEventView {
  return {
    id: 'rec_1',
    legalEntityId: 'le_1',
    title: { fr: 'Jeudis' },
    posterUrl: null,
    text: null,
    venue: { id: 'v_1', name: 'Lieu v_1', archived: false },
    version: 4,
    startsOn: '2030-01-03',
    endsOn: '2030-03-28',
    periods: [{ startsOn: '2030-01-03', endsOn: '2030-03-28' }],
    exceptions: [],
    everyWeeks: 1,
    slots: [
      {
        id: 'slot_1',
        title: null,
        posterUrl: null,
        text: null,
        weekdays: [4],
        startTime: '22:00',
        durationMinutes: 300,
        doorsMinutesBefore: 30,
        capacity: 150,
        rotation: [{ id: 't_1', name: 'Thème t_1', archived: false }],
      },
    ],
    opensMinutesBefore: 20160,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    ticketTypes: [
      {
        id: 'tt_1',
        name: { fr: 'Plein tarif' },
        priceCents: 1250,
        quota: null,
        maxPerOrder: 6,
        salesOpenMinutesBefore: null,
        salesCloseMinutesBefore: 120,
        vatRatePercent: null,
        floorCents: null,
        ceilingCents: null,
        hidden: false,
      },
    ],
    payment: {
      vatRatePercent: null,
      holdMinutes: 10,
      latePaymentPolicy: 'refund',
      paymentMethods: [],
      cardAccount: null,
    },
    ...change,
  };
}

export function calendarDay(
  change: Partial<FolieEventCalendarDayView> = {},
): FolieEventCalendarDayView {
  return {
    slotId: 'slot_1',
    startTime: '22:00',
    day: '2030-01-10',
    added: false,
    skipped: false,
    past: false,
    theme: null,
    startTimeExists: true,
    outOfPeriod: false,
    date: null,
    ...change,
  };
}

export function guestTicket(
  change: Partial<FolieEventGuestTicketView> = {},
): FolieEventGuestTicketView {
  return {
    id: 'tk_1',
    code: 'AB12CD',
    sessionId: 's_1',
    startsAt: '2030-01-10T21:00:00.000Z',
    ticketTypeId: 'tt_1',
    ticketTypeName: { fr: 'Entrée' },
    state: 'valid',
    cancelledAt: null,
    enteredAt: null,
    given: false,
    resold: false,
    holder: null,
    attendee: null,
    ...change,
  };
}

export function guest(change: Partial<FolieEventGuestView> = {}): FolieEventGuestView {
  return {
    kind: 'registration',
    id: 'reg_1',
    name: 'Ada Lovelace',
    email: 'ada@test.fr',
    at: '2030-01-02T10:00:00.000Z',
    purchase: null,
    tickets: [guestTicket()],
    ...change,
  };
}

export function permissions(...granted: StaffPermission[]) {
  return {
    provide: PermissionsStore,
    useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
  };
}

export function notifyDouble() {
  const notify = { success: vi.fn(), info: vi.fn(), error: vi.fn(), refused: vi.fn() };
  return { notify, provider: { provide: NotifyService, useValue: notify } };
}

/** Laisse passer les promesses en cours (un chargement lancé par un effet). */
export function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function session(id: string, startsAt = '2030-01-10T21:00:00.000Z'): FolieEventSessionView {
  return {
    id,
    day: '2030-01-10',
    startTime: '22:00',
    durationMinutes: 240,
    doorsMinutesBefore: 30,
    capacity: 100,
    startsAt,
    endsAt: '2030-01-11T01:00:00.000Z',
    exceedsVenue: false,
  };
}

export function doorAccess(
  change: Partial<FolieEventDoorAccessView> = {},
): FolieEventDoorAccessView {
  return {
    id: 'da_1',
    label: 'Porte B',
    state: 'opened',
    createdAt: '2030-01-10T20:00:00.000Z',
    createdBy: 'st_1',
    openingExpiresAt: '2030-01-10T20:15:00.000Z',
    openedAt: '2030-01-10T20:05:00.000Z',
    scanUntil: '2030-01-11T01:00:00.000Z',
    depositUntil: '2030-01-11T13:00:00.000Z',
    revokedAt: null,
    ...change,
  };
}

export function doorCounter(
  change: Partial<FolieEventDoorCounterView> = {},
): FolieEventDoorCounterView {
  return {
    entered: 40,
    expected: 100,
    ticketEntries: 41,
    walkIns: 5,
    exits: 6,
    present: 40,
    maxAttendance: 200,
    overMaximum: false,
    negative: false,
    flagged: { items: [], total: 0, offset: 0, limit: 20 },
    ...change,
  };
}

export function readyPiece(
  id: string,
  change: Partial<FolieEventLedgerReadyPieceView> = {},
): FolieEventLedgerReadyPieceView {
  return {
    invoiceId: id,
    number: `FE-${id}`,
    kind: 'invoice',
    issuedOn: '2030-01-10',
    buyerName: 'Ada Lovelace',
    totalTtcCents: 1250,
    account: 'FEPART',
    ...change,
  };
}

export function ledgerFile(id: string): FolieEventLedgerExportFileView {
  return {
    id,
    reference: `BIL-2030-${id}`,
    fileName: `BIL-2030-${id}_FE-1_FE-2.csv`,
    createdAt: '2030-01-11T10:00:00.000Z',
    pieceCount: 2,
    netTtcCents: -500,
    firstNumber: 'FE-1',
    lastNumber: 'FE-2',
  };
}

export function ledgerEntity(
  id: string,
  change: Partial<FolieEventLedgerEntityView> = {},
): FolieEventLedgerEntityView {
  return {
    legalEntityId: id,
    name: `Société ${id}`,
    ready: [readyPiece('1'), readyPiece('2')],
    blocked: [],
    exports: [],
    ...change,
  };
}

export function ledgerSettings(
  change: Partial<FolieEventLedgerSettings> = {},
): FolieEventLedgerSettings {
  return {
    journalCode: 'BIL',
    personAccount: 'FEPART',
    businessAccount: 'FEPRO',
    salesAccounts: [
      { ratePercent: 20, account: '706200' },
      { ratePercent: 5.5, account: '706055' },
    ],
    vatAccounts: [{ ratePercent: 5.5, account: '445755' }],
    journalLocked: false,
    updatedAt: '2030-01-01T10:00:00.000Z',
    ...change,
  };
}

export function businessAccount(
  siren: string,
  code: string | null = null,
): FolieEventBusinessLedgerAccountView {
  return { siren, name: `Client ${siren}`, pieceCount: 3, code };
}

/** Un lieu à deux espaces, dont le premier est choisi. */
export function spaceChoice(
  over: Partial<FolieEventSpaceChoiceView> = {},
): FolieEventSpaceChoiceView {
  const space = { archived: false, maxAttendance: 120, chosen: false, busy: false };
  return {
    version: 4,
    venueId: 'v_1',
    follows: false,
    recurringEventId: null,
    spaces: [
      { ...space, id: 'ground', name: 'Folie Ground', chosen: true },
      { ...space, id: 'atelier', name: 'L’Atelier', maxAttendance: null },
    ],
    attendance: { max: 120, fromSpaces: true },
    clashes: [],
    sold: 0,
    ...over,
  };
}
