import { Injectable } from "@nestjs/common";

import type { SeatingVisit } from "../../../../seating/channels/guests/index.js";
import { SeatingSessions } from "../../../programme/channels/index.js";
import { AccessTokens, type TicketHolder } from "../../keys/domain/access-tokens.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { NoTableForTicketsError, TicketNotFoundError } from "../../tickets/domain/ticket-errors.js";
import type { TicketSnapshot } from "../../tickets/domain/ticket.js";
import { seatingSubjectOf } from "../domain/seating-subject.js";
import { bookingRefOf } from "../domain/session-bookings.js";

/** L'acheteur que son lien a désigné, et sa réservation au plan de table. */
export interface BuyerVisit {
  readonly visit: SeatingVisit;
  readonly bookingRef: string;
}

/**
 * **Reconnaître l'acheteur** pour le plan de table : le jeton de ses billets, puis
 * la séance de ses billets vivants. C'est ici que se tient le mur : le bloc
 * `seating` croit la référence qu'on lui passe.
 */
@Injectable()
export class BuyerVisits {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly holders: HolderTicketsReader,
    private readonly sessions: SeatingSessions,
  ) {}

  /** @throws {TicketNotFoundError} le jeton n'ouvre rien : la même réponse que « mes billets ». */
  holderOf(accessToken: string | null): TicketHolder {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    if (holder === null) {
      throw new TicketNotFoundError();
    }
    return holder;
  }

  /**
   * @throws {TicketNotFoundError}
   * @throws {NoTableForTicketsError} tous ses billets sont annulés.
   */
  async of(accessToken: string | null): Promise<BuyerVisit> {
    const holder = this.holderOf(accessToken);
    const found = await this.holders.of(holder);
    if (found === null) {
      throw new TicketNotFoundError();
    }
    // Une commande vise une seule séance ; d'un report, seuls les billets neufs vivent.
    const alive = found.tickets.find(({ state }) => state !== "cancelled");
    if (alive === undefined) {
      throw new NoTableForTicketsError();
    }
    return { visit: await this.visitOf(alive), bookingRef: bookingRefOf(holder) };
  }

  /** La séance d'un billet, à son heure du moment : celle du billet est figée à son émission. */
  async visitOf({ sessionId, print }: TicketSnapshot): Promise<SeatingVisit> {
    return {
      subject: seatingSubjectOf(sessionId),
      startsAt: (await this.sessions.startOf(sessionId)) ?? print.startsAt,
    };
  }
}
