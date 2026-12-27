import { Injectable } from "@nestjs/common";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { OpenSessions, type OpenSession } from "../../../programme/channels/index.js";
import { IssuingKeys } from "../../keys/domain/ports/issuing-keys.js";
import { TicketIssuerUnknownError } from "../../registration/domain/registration-errors.js";
import { PaidSeats } from "../../seats/domain/ports/paid-seats.js";
import type { SeatHold } from "../../selection/domain/seat-hold.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { TicketCodes } from "../../tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import type { PurchaseSnapshot } from "../domain/purchase.js";
import { missingSessions, soldLinesOf, ticketsOfPurchase } from "../domain/purchase-tickets.js";

/** Les billets prêts à émettre, et les séances lues pour eux. */
export interface PreparedTickets {
  readonly holds: readonly SeatHold[];
  readonly sessions: ReadonlyMap<string, OpenSession>;
  readonly tickets: readonly Ticket[];
}

/**
 * **Émettre les billets d'une commande payée** (`plan-e4.md`, § 5.3 à § 5.5),
 * en deux temps pour tenir l'ordre des verrous : `prepare` lit (les séances au
 * programme, sous le verrou de l'événement déjà pris, la raison sociale) et
 * fabrique les billets sans rien écrire ; `recordSold` fait monter le rang de
 * l'échelle (`ticket_type_stock`) ; `issue` insère les billets et demande
 * l'e-mail de l'acheteur. L'appelant écrit ses gardes entre les deux derniers
 * (`plan-e5.md`, § 6.0).
 */
@Injectable()
export class PurchaseIssuer {
  constructor(
    private readonly sessions: OpenSessions,
    private readonly names: EntityNames,
    private readonly paid: PaidSeats,
    private readonly tickets: TicketRepository,
    private readonly codes: TicketCodes,
    private readonly ids: IdGenerator,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly keys: IssuingKeys,
  ) {}

  /**
   * @returns `null` : une séance ou un tarif n'est plus au programme, aucun billet ne s'émet.
   * @throws {TicketIssuerUnknownError} la société n'a plus de nom à imprimer.
   * @throws {TicketingKeysMissingError} pas de clé, même après relecture : le
   * paiement échoue en entier, et le rejeu du prestataire le reprend.
   */
  async prepare(
    purchase: PurchaseSnapshot,
    holds: readonly SeatHold[],
    at: Date,
  ): Promise<PreparedTickets | null> {
    const sessions = new Map<string, OpenSession>();
    for (const sessionId of [...new Set(holds.map((hold) => hold.sessionId))].sort()) {
      const open = await this.sessions.of(sessionId);
      if (open !== null) sessions.set(sessionId, open);
    }
    if (missingSessions(holds, sessions)) {
      return null;
    }
    await this.keys.assertReady();
    const names = await this.names.namesOf([purchase.legalEntityId]);
    const legalEntityName = names.get(purchase.legalEntityId);
    if (legalEntityName === undefined) {
      throw new TicketIssuerUnknownError(purchase.legalEntityId);
    }
    const tickets = ticketsOfPurchase({
      purchase,
      holds,
      sessions,
      legalEntityName,
      at,
      nextId: () => this.ids.next(),
      nextCode: () => this.codes.next(),
    });
    return { holds, sessions, tickets };
  }

  /** Le rang de chaque tarif monte de ses places payées (`ticket_type_stock`, par identifiant). */
  async recordSold(purchase: PurchaseSnapshot, prepared: PreparedTickets): Promise<void> {
    await this.paid.recordSold(purchase.legalEntityId, soldLinesOf(prepared.holds));
  }

  /**
   * Les billets naissent, en dernier : ils sont le dernier verrou de l'ordre
   * unique. Puis l'e-mail `folie-event.tickets` à l'acheteur, dans la même
   * transaction (`fe.purchase:<commande>`) : un QR par billet et le lien de sa
   * commande — jamais de coordonnées bancaires, le paiement est fait.
   */
  async issue(purchase: PurchaseSnapshot, prepared: PreparedTickets): Promise<void> {
    await this.tickets.issue(prepared.tickets);
    const found = await this.holders.of({ kind: "purchase", id: purchase.id });
    if (found !== null) {
      await this.mails.tickets(found, `fe.purchase:${purchase.id}`);
    }
  }
}
