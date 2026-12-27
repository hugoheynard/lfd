import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { DepositedTickets } from "../../keys/domain/ports/deposited-tickets.js";
import { TicketEntries } from "../../tickets/domain/ports/ticket-entries.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import {
  presenceDeltaOf,
  recordPassage,
  type DesignatedTicket,
  type DoorDepositor,
  type DoorPassage,
  type DoorPassageOutcome,
  type ReportedPassage,
} from "../domain/door-passage.js";
import { DoorPassageLedger } from "../domain/ports/door-passage-ledger.js";

/** Le billet, par le jeton de son QR, ou par son identifiant (une recherche par nom). */
export type SentTicket = { readonly qr: string } | { readonly ticketId: string };

/** Un passage tel que le téléphone l'envoie. */
export type SentPassage =
  | { readonly clientId: string; readonly deviceAt: Date; readonly kind: "walk_in" | "exit" }
  | {
      readonly clientId: string;
      readonly deviceAt: Date;
      readonly kind: "ticket_entry";
      readonly ticket: SentTicket;
    };

export class RecordDoorPassagesCommand {
  constructor(
    /** L'accès qui dépose, lu par le garde : le mur, jamais reçu du téléphone. */
    readonly depositor: DoorDepositor,
    readonly passages: readonly SentPassage[],
  ) {}
}

/** Le classement d'un passage, rendu au téléphone. */
export interface DoorPassageResult {
  readonly clientId: string;
  readonly outcome: DoorPassageOutcome;
  readonly afterService: boolean;
}

/**
 * **Les passages d'un téléphone** (`plan-e3.md`, § 2 et § 7.2). Un passage est
 * un fait : il est toujours enregistré, puis classé. Un passage déjà reçu
 * rend son premier classement et ne compte pas deux fois. Le QR d'une clé
 * retirée désigne encore son billet : la personne est entrée.
 *
 * L'ordre des verrous : le téléphone (un lot à la fois), les billets dans
 * l'ordre de leur identifiant, le compteur, puis la ligne du curseur, prise au
 * commit par les déclencheurs (§ 6.4). Aucune jauge : une entrée ne rend ni ne
 * prend de place.
 *
 * Une commande qui rend une valeur : le classement est ce que l'écriture a
 * décidé, et le téléphone en a besoin pour signaler à la porte.
 */
@CommandHandler(RecordDoorPassagesCommand)
export class RecordDoorPassagesHandler implements ICommandHandler<
  RecordDoorPassagesCommand,
  readonly DoorPassageResult[]
> {
  constructor(
    private readonly deposited: DepositedTickets,
    private readonly ledger: DoorPassageLedger,
    private readonly entries: TicketEntries,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** @throws {TicketingKeysMissingError} un QR à vérifier, et les clés ne sont pas chargées. */
  async execute({
    depositor,
    passages,
  }: RecordDoorPassagesCommand): Promise<readonly DoorPassageResult[]> {
    const designated = await this.deposited.designatedBy(passages.flatMap(qrOf));
    const reported = uniqueByClient(passages.map((passage) => reportedOf(passage, designated)));
    const at = this.clock.now();
    const kept = await this.unitOfWork.run(async () => {
      await this.ledger.serialize(depositor.accessId);
      const clientIds = reported.map(({ clientId }) => clientId);
      const known = await this.ledger.recorded(depositor.accessId, clientIds);
      const knownIds = new Set(known.map(({ clientId }) => clientId));
      const fresh = reported.filter(({ clientId }) => !knownIds.has(clientId));
      const recorded = await this.classify(depositor, fresh, at);
      await this.ledger.record(recorded);
      await this.ledger.count(depositor, presenceDeltaOf(recorded));
      return [...known, ...recorded];
    });
    const byClient = new Map(kept.map((passage) => [passage.clientId, passage]));
    return passages.flatMap(({ clientId }) => {
      const passage = byClient.get(clientId);
      return passage === undefined
        ? []
        : [{ clientId, outcome: passage.outcome, afterService: passage.afterService }];
    });
  }

  /** Les billets du lot verrouillés, chaque passage classé, les entrées écrites. */
  private async classify(
    depositor: DoorDepositor,
    fresh: readonly ReportedPassage[],
    at: Date,
  ): Promise<readonly DoorPassage[]> {
    const ids = fresh.flatMap((passage) =>
      passage.kind === "ticket_entry" && passage.ticket.ticketId !== null
        ? [passage.ticket.ticketId]
        : [],
    );
    const locked = await this.entries.lockWithin(ids, depositor.legalEntityId);
    const tickets = new Map(locked.map((ticket): [string, Ticket] => [ticket.id, ticket]));
    const recorded = fresh.map((passage) => recordPassage(depositor, passage, tickets, at));
    const admitted = new Set(
      recorded.flatMap(({ outcome, ticketId }) =>
        outcome === "admitted" && ticketId !== null ? [ticketId] : [],
      ),
    );
    await this.entries.saveEntries(locked.filter(({ id }) => admitted.has(id)));
    return recorded;
  }
}

function qrOf(passage: SentPassage): readonly string[] {
  return passage.kind === "ticket_entry" && "qr" in passage.ticket ? [passage.ticket.qr] : [];
}

function reportedOf(
  passage: SentPassage,
  designated: ReadonlyMap<string, string | null>,
): ReportedPassage {
  const { clientId, deviceAt } = passage;
  if (passage.kind !== "ticket_entry") {
    return { clientId, deviceAt, kind: passage.kind };
  }
  const ticket: DesignatedTicket =
    "qr" in passage.ticket
      ? { by: "qr", ticketId: designated.get(passage.ticket.qr) ?? null }
      : { by: "id", ticketId: passage.ticket.ticketId };
  return { clientId, deviceAt, kind: "ticket_entry", ticket };
}

/** Un identifiant du téléphone envoyé deux fois dans le même lot : le premier fait foi. */
function uniqueByClient(passages: readonly ReportedPassage[]): readonly ReportedPassage[] {
  const seen = new Set<string>();
  return passages.filter(({ clientId }) => {
    if (seen.has(clientId)) {
      return false;
    }
    seen.add(clientId);
    return true;
  });
}
