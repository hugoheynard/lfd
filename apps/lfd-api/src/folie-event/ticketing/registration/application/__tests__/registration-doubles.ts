import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import {
  OpenSessions,
  PublishedEvents,
  type OpenSession,
  type PublishedEvent,
} from "../../../../programme/channels/index.js";
import { AccessTokens, type TicketHolder } from "../../../keys/domain/access-tokens.js";
import { TicketingKeysMissingError } from "../../../keys/domain/key-errors.js";
import { DepositedTickets } from "../../../keys/domain/ports/deposited-tickets.js";
import type { IssuingKeys } from "../../../keys/domain/ports/issuing-keys.js";
import { TicketingKeysUpkeep } from "../../../keys/domain/ports/ticketing-keys-upkeep.js";
import { TicketSigner } from "../../../keys/domain/ticket-signer.js";
import { SeatStock } from "../../../seats/domain/ports/seat-stock.js";
import type { SeatClaim, SeatReturn } from "../../../seats/domain/seat-claim.js";
import { SessionFullError } from "../../../seats/domain/seat-errors.js";
import { TicketCodes } from "../../../tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "../../../tickets/domain/ports/ticket.repository.js";
import { TICKET_CODE_ALPHABET, TICKET_CODE_LENGTH } from "../../../tickets/domain/ticket-code.js";
import type { Ticket } from "../../../tickets/domain/ticket.js";
import { AddressTickets } from "../../domain/ports/address-tickets.js";
import { RegistrationRepository } from "../../domain/ports/registration.repository.js";
import type { Registration } from "../../domain/registration.js";

/**
 * Les doubles de l'inscription, écrits à la main sur les ports. Ils partagent
 * un journal (`log`) : l'ordre des étapes est ce que les tests éprouvent.
 */

// Les dates ne se comparent qu'à l'horloge fixe du test.
export const NOW = new Date("2026-03-01T10:00:00.000Z");
export const STARTS = new Date("2026-03-20T21:00:00.000Z");

export const TICKET_TYPE = {
  id: "t1",
  name: { fr: "Entrée libre" },
  priceCents: 0,
  quota: null,
  maxPerOrder: 4,
  salesOpenAt: null,
  salesCloseAt: null,
  vatRate: null,
  floorCents: null,
  ceilingCents: null,
  hidden: false,
  steps: [],
};

export function openSession(over: Partial<OpenSession> = {}): OpenSession {
  return {
    eventId: "e1",
    legalEntityId: "arcs",
    title: { fr: "Années 80" },
    status: "published",
    opensAt: null,
    soldOut: false,
    salesEndAt: over.session?.startsAt ?? STARTS,
    session: { id: "s1", doorsAt: STARTS, startsAt: STARTS, endsAt: STARTS, capacity: 10 },
    ticketTypes: [TICKET_TYPE],
    venueName: "La Terrasse",
    offerQuota: null,
    offerQuotaPerStaff: null,
    payment: { vatRate: null, holdMinutes: 10, latePaymentPolicy: "refund" },
    resale: { price: null, opens: "sold_out", closesMinutesBefore: 120, feeCents: 0 },
    ...over,
  };
}

export function publishedEvent(): PublishedEvent {
  const open = openSession();
  return {
    id: "e1",
    legalEntityId: "arcs",
    slug: "annees-80",
    status: "published",
    title: open.title,
    text: null,
    posterUrl: null,
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    sellsAfterStart: false,
    soldOut: open.soldOut,
    partnerLogos: [],
    venue: {
      name: "La Terrasse",
      line1: "",
      line2: "",
      postalCode: "73700",
      city: "Bourg",
      countryCode: "FR",
    },
    sessions: [open.session],
    ticketTypes: open.ticketTypes,
    vatRate: open.payment.vatRate,
    resale: open.resale,
  };
}

export class Keys extends AccessTokens {
  constructor(private readonly ready = true) {
    super();
  }
  assertReady(): void {
    if (!this.ready) throw new TicketingKeysMissingError();
  }
  /** `registration:r1.ok` : le genre et l'identifiant en clair, la signature « ok ». */
  issue(holder: TicketHolder): string {
    this.assertReady();
    return `${holder.kind}:${holder.id}.ok`;
  }
  open(token: string): TicketHolder | null {
    this.assertReady();
    if (!token.endsWith(".ok")) {
      return null;
    }
    const body = token.slice(0, -".ok".length);
    const [kind, id] = body.includes(":") ? body.split(":") : ["registration", body];
    if (id === undefined || id === "") {
      return null;
    }
    if (kind === "registration" || kind === "purchase" || kind === "offer" || kind === "transfer") {
      return { kind, id };
    }
    return null;
  }
}

export class Signer extends TicketSigner {
  constructor(private readonly ready = true) {
    super();
  }
  assertReady(): void {
    if (!this.ready) throw new TicketingKeysMissingError();
  }
  sign(ticketId: string): string {
    this.assertReady();
    return `qr:${ticketId}`;
  }
  verify(token: string): string | null {
    return token.startsWith("qr:") ? token.slice("qr:".length) : null;
  }
}

/** Ce que la porte dépose : `qr:<billet>` désigne son billet, le reste rien. */
export class Deposited extends DepositedTickets {
  designatedBy(qrs: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    const signer = new Signer();
    return Promise.resolve(new Map(qrs.map((qr) => [qr, signer.verify(qr)])));
  }
}

/** Le trousseau vu de l'application : prêt ou non, et ce qu'on lui a demandé. */
export class Upkeep extends TicketingKeysUpkeep implements IssuingKeys {
  ready = true;
  refreshed = 0;
  retryIfMissing(): Promise<void> {
    return Promise.resolve();
  }
  refresh(): Promise<void> {
    this.refreshed += 1;
    return this.ready ? Promise.resolve() : Promise.reject(new TicketingKeysMissingError());
  }
  assertReady(): Promise<void> {
    return this.ready ? Promise.resolve() : Promise.reject(new TicketingKeysMissingError());
  }
}

export class Published extends PublishedEvents {
  constructor(private readonly event: PublishedEvent | null) {
    super();
  }
  upcoming(): Promise<readonly PublishedEvent[]> {
    return Promise.resolve([]);
  }
  bySlug(slug: string): Promise<PublishedEvent | null> {
    return Promise.resolve(this.event?.slug === slug ? this.event : null);
  }
  addresses(): Promise<readonly string[]> {
    return Promise.resolve(this.event === null ? [] : [this.event.slug]);
  }
}

export class Sessions extends OpenSessions {
  constructor(
    private readonly log: string[],
    private readonly open: OpenSession | null = openSession(),
  ) {
    super();
  }
  of(): Promise<OpenSession | null> {
    this.log.push("séance lue");
    return Promise.resolve(this.open);
  }
}

export class Names extends EntityNames {
  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(ids.map((id) => [id, `Société ${id}`])));
  }
}

/** Une jauge en mémoire : la capacité donnée par la prise, comme en base. */
export class Stock extends SeatStock {
  taken = 0;
  constructor(private readonly log: string[]) {
    super();
  }
  take(claim: SeatClaim): Promise<void> {
    this.log.push("places prises");
    if (this.taken + claim.total > claim.capacity) {
      return Promise.reject(new SessionFullError());
    }
    this.taken += claim.total;
    return Promise.resolve();
  }
  giveBack(returned: SeatReturn): Promise<void> {
    this.log.push("places rendues");
    this.taken -= returned.total;
    return Promise.resolve();
  }
}

export class Registrations extends RegistrationRepository {
  readonly rows: Registration[] = [];
  /** Vrai : la prochaine relecture ne voit rien, comme avant l'écriture d'une demande jumelle. */
  blindOnce = false;
  constructor(private readonly log: string[]) {
    super();
  }
  byRequestId(requestId: string): Promise<Registration | null> {
    if (this.blindOnce) {
      this.blindOnce = false;
      return Promise.resolve(null);
    }
    return Promise.resolve(this.rows.find((row) => row.snapshot().requestId === requestId) ?? null);
  }
  add(registration: Registration): Promise<boolean> {
    this.log.push("inscription");
    const taken = this.rows.some(
      (row) => row.snapshot().requestId === registration.snapshot().requestId,
    );
    if (!taken) this.rows.push(registration);
    return Promise.resolve(!taken);
  }
  load(registrationId: string): Promise<Registration | null> {
    return Promise.resolve(this.rows.find((row) => row.id === registrationId) ?? null);
  }
  /** Comme en base : posé une fois ; l'écriture suivante ne change rien. */
  readonly reminded = new Set<string>();
  saveReminder(registration: Registration): Promise<boolean> {
    this.log.push("rappel posé");
    if (this.reminded.has(registration.id)) {
      return Promise.resolve(false);
    }
    this.reminded.add(registration.id);
    return Promise.resolve(registration.snapshot().remindedAt !== null);
  }
}

export class Tickets extends TicketRepository {
  readonly rows: Ticket[] = [];
  constructor(private readonly log: string[]) {
    super();
  }
  issue(tickets: readonly Ticket[]): Promise<void> {
    this.log.push("billets");
    this.rows.push(...tickets);
    return Promise.resolve();
  }
  load(ticketId: string): Promise<Ticket | null> {
    return Promise.resolve(this.rows.find((ticket) => ticket.id === ticketId) ?? null);
  }
  loadWithin(ticketId: string, walls: readonly string[]): Promise<Ticket | null> {
    const found = this.rows.find((ticket) => ticket.id === ticketId);
    return Promise.resolve(
      found !== undefined && walls.includes(found.legalEntityId) ? found : null,
    );
  }
  standingOfSession(sessionId: string, wall: string): Promise<readonly Ticket[]> {
    return Promise.resolve(
      this.rows.filter((ticket) => {
        const row = ticket.snapshot();
        return (
          (ticket.isValid || ticket.isUsed) &&
          row.sessionId === sessionId &&
          row.legalEntityId === wall
        );
      }),
    );
  }
  validOfEvent(eventId: string, wall: string): Promise<readonly Ticket[]> {
    return Promise.resolve(
      this.rows.filter((ticket) => {
        const row = ticket.snapshot();
        return ticket.isValid && row.eventId === eventId && row.legalEntityId === wall;
      }),
    );
  }
  saveCancellation(ticket: Ticket): Promise<boolean> {
    this.log.push("billet annulé");
    return Promise.resolve(!ticket.isValid);
  }
  saveAttendee(ticket: Ticket): Promise<boolean> {
    this.log.push("attribution écrite");
    return Promise.resolve(ticket.isValid);
  }
  /** Comme en base : seul un billet que la méthode métier vient d'annuler s'écrit. */
  saveCancellations(tickets: readonly Ticket[]): Promise<ReadonlySet<string>> {
    this.log.push("billets annulés");
    return Promise.resolve(new Set(tickets.filter((t) => !t.isValid).map(({ id }) => id)));
  }
}

/** Les billets valides ou entrés d'une adresse (le contrat du port), lus dans les billets du double. */
export class Addresses extends AddressTickets {
  constructor(
    private readonly log: string[],
    private readonly tickets: Tickets,
  ) {
    super();
  }
  heldUnderLock(
    _wall: string,
    sessionId: string,
    email: string,
  ): Promise<ReadonlyMap<string, number>> {
    this.log.push("adresse verrouillée");
    const held = new Map<string, number>();
    for (const ticket of this.tickets.rows) {
      const row = ticket.snapshot();
      if (
        (ticket.isValid || ticket.isUsed) &&
        row.sessionId === sessionId &&
        row.holderEmail === email
      ) {
        held.set(row.ticketTypeId, (held.get(row.ticketTypeId) ?? 0) + 1);
      }
    }
    return Promise.resolve(held);
  }
}

/** Des codes qui se suivent, écrits dans l'alphabet des billets. */
export class Codes extends TicketCodes {
  private issued = 0;
  next(): string {
    this.issued += 1;
    let rest = this.issued;
    let code = "";
    for (let digit = 0; digit < TICKET_CODE_LENGTH; digit += 1) {
      code = TICKET_CODE_ALPHABET.charAt(rest % TICKET_CODE_ALPHABET.length) + code;
      rest = Math.floor(rest / TICKET_CODE_ALPHABET.length);
    }
    return code;
  }
}
