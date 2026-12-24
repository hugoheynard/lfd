import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { OpenSessions, type OpenSession } from "../../../programme/channels/index.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { SeatClaim } from "../../seats/domain/seat-claim.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { TicketCodes } from "../../tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { Ticket } from "../../tickets/domain/ticket.js";
import { exceedsAddressCap } from "../domain/address-cap.js";
import { AddressTickets } from "../domain/ports/address-tickets.js";
import { RegistrationRepository } from "../domain/ports/registration.repository.js";
import type { AcceptedTermsOfUse } from "../../terms/domain/accepted-terms.js";
import type { Registrant } from "../domain/registrant.js";
import { RegistrationTargetNotFoundError } from "../domain/registration-errors.js";
import { Registration } from "../domain/registration.js";
import { openLines, type AdmittedLine, type RequestedLine } from "../domain/sale-opening.js";
import { AddressCapReached, RequestAlreadyRecorded } from "./registration-rollbacks.js";

/** L'événement tel que la page publique l'a résolu, et ce que ses billets en copient. */
export interface RegisteredEvent {
  readonly id: string;
  readonly legalEntityId: string;
  readonly legalEntityName: string;
  readonly venueName: string | null;
}

export interface SeatedRegistrationInput {
  readonly event: RegisteredEvent;
  readonly requestId: string;
  readonly fingerprint: string;
  readonly sessionId: string;
  readonly lines: readonly RequestedLine[];
  readonly registrant: Registrant;
  readonly at: Date;
  readonly terms: AcceptedTermsOfUse;
}

/**
 * **L'inscription, dans sa transaction** (`plan-e2.md`, § 5.1 et § 5.2). À
 * appeler sous une unité de travail ; l'ordre des étapes est celui des
 * verrous du plan, et celui des refus :
 *
 * 1. la séance, lue au programme — l'événement verrouillé en partage ;
 * 2. « fermé », jugé sur elle, avec l'horloge — pour tout le monde pareil ;
 * 3. le verrou de l'adresse, puis ses billets valides comptés ;
 * 4. les places prises dans la jauge — « complet » (409), pour tout le monde
 *    pareil, adresse plafonnée comprise ;
 * 5. le plafond de l'adresse, EN DERNIER : dépassé, {@link AddressCapReached}
 *    annule la transaction, donc les places de l'étape 4 ;
 * 6. l'inscription et ses billets ;
 * 7. l'e-mail `folie-event.tickets` (`fe.registration:<id>`), demandé dans la
 *    même transaction : une inscription annulée n'envoie rien.
 *
 * Prendre les places AVANT de juger le plafond, puis les rendre par
 * l'annulation, est ce qui fait dire « complet » à une adresse plafonnée
 * exactement quand on le dirait à une autre : le jugement de la jauge est
 * l'écriture conditionnelle elle-même, et aucune lecture préalable ne le
 * vaudrait sous des inscriptions simultanées.
 */
@Injectable()
export class SeatedRegistration {
  constructor(
    private readonly sessions: OpenSessions,
    private readonly addresses: AddressTickets,
    private readonly stock: SeatStock,
    private readonly registrations: RegistrationRepository,
    private readonly tickets: TicketRepository,
    private readonly codes: TicketCodes,
    private readonly ids: IdGenerator,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
  ) {}

  /**
   * @throws {RegistrationTargetNotFoundError} la séance n'est pas celle de l'événement.
   * @throws {RegistrationClosedError} la séance ou un tarif est fermé.
   * @throws {SessionFullError} la séance n'a plus assez de places.
   * @throws {TicketTypeSoldOutError} un tarif a atteint son quota.
   * @throws {AddressCapReached} le plafond de l'adresse est dépassé (signal).
   * @throws {RequestAlreadyRecorded} la même demande vient d'être enregistrée (signal).
   */
  async register(input: SeatedRegistrationInput): Promise<void> {
    const open = await this.sessions.of(input.sessionId);
    if (open?.eventId !== input.event.id) {
      throw new RegistrationTargetNotFoundError();
    }
    const lines = openLines(open, input.lines, input.at);
    const { legalEntityId, eventId, session } = open;
    const held = await this.addresses.heldUnderLock(
      legalEntityId,
      session.id,
      input.registrant.email,
    );
    await this.stock.take(claimOf(open, lines));
    if (exceedsAddressCap(lines, held)) {
      throw new AddressCapReached();
    }
    const registration = Registration.register({
      id: this.ids.next(),
      requestId: input.requestId,
      requestFingerprint: input.fingerprint,
      registrant: input.registrant,
      legalEntityId,
      eventId,
      sessionId: session.id,
      at: input.at,
      terms: input.terms,
    });
    if (!(await this.registrations.add(registration))) {
      throw new RequestAlreadyRecorded();
    }
    await this.tickets.issue(this.ticketsOf(registration.id, open, lines, input));
    await this.sendTickets(registration.id);
  }

  private async sendTickets(registrationId: string): Promise<void> {
    const found = await this.holders.of({ kind: "registration", id: registrationId });
    if (found !== null) {
      await this.mails.tickets(found, `fe.registration:${registrationId}`);
    }
  }

  private ticketsOf(
    registrationId: string,
    open: OpenSession,
    lines: readonly AdmittedLine[],
    { event, registrant, at }: SeatedRegistrationInput,
  ): readonly Ticket[] {
    return lines.flatMap((line) => {
      const type = open.ticketTypes.find(({ id }) => id === line.ticketTypeId);
      if (type === undefined) {
        return [];
      }
      const print = {
        legalEntityName: event.legalEntityName,
        eventTitle: open.title,
        startsAt: open.session.startsAt,
        venueName: event.venueName,
        ticketTypeName: type.name,
        priceCents: type.priceCents,
        mention: "free" as const,
      };
      return Array.from({ length: line.count }, () =>
        Ticket.issueForRegistration({
          id: this.ids.next(),
          code: this.codes.next(),
          legalEntityId: open.legalEntityId,
          eventId: open.eventId,
          sessionId: open.session.id,
          ticketTypeId: type.id,
          registrationId,
          holderName: registrant.name,
          holderEmail: registrant.email,
          print,
          issuedAt: at,
        }),
      );
    });
  }
}

function claimOf(open: OpenSession, lines: readonly AdmittedLine[]): SeatClaim {
  const { legalEntityId, eventId, session } = open;
  return SeatClaim.of({
    legalEntityId,
    eventId,
    sessionId: session.id,
    capacity: session.capacity,
    lines,
  });
}
