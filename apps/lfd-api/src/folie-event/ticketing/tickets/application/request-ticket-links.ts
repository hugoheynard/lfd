import { createHash } from "node:crypto";

import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { holderEmail } from "../../registration/domain/registrant.js";
import { UpcomingHoldersOfAddress } from "../domain/ports/address-holders.js";
import { HolderTicketsReader, type HolderTickets } from "../domain/ports/holder-tickets.reader.js";

const HOUR_MS = 60 * 60 * 1000;

export class RequestTicketLinksCommand {
  constructor(
    readonly email: string,
    /** La langue de la page d'où la demande part : celle de l'e-mail. */
    readonly language: "fr" | "en",
  ) {}
}

/**
 * **Retrouver mes billets** (`plan-e2.md`, § 6 et § 8.1) : une adresse, et
 * l'e-mail `folie-event.ticket-links` qui liste ses soirées à venir avec leurs
 * liens. La réponse est toujours la même, que l'adresse ait des billets ou
 * non : rien ne dit au public qui est inscrit.
 *
 * Un e-mail par heure au plus et par adresse : la clé
 * `fe.links:<empreinte de l'adresse>:<heure>` le tient, sans adresse en clair.
 * Les liens ne se régénèrent pas : en demander au nom d'un autre ne casse pas
 * les siens.
 */
@CommandHandler(RequestTicketLinksCommand)
export class RequestTicketLinksHandler implements ICommandHandler<RequestTicketLinksCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly upcoming: UpcomingHoldersOfAddress,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ email, language }: RequestTicketLinksCommand): Promise<void> {
    this.tokens.assertReady();
    const address = holderEmail(email);
    if (address === null) {
      return;
    }
    const at = this.clock.now();
    const idempotencyKey = `fe.links:${printOf(address)}:${String(Math.floor(at.getTime() / HOUR_MS))}`;
    await this.unitOfWork.run(async () => {
      const found: HolderTickets[] = [];
      for (const holder of await this.upcoming.of(address, at)) {
        const tickets = await this.holders.of(holder);
        if (tickets !== null) {
          found.push(tickets);
        }
      }
      await this.mails.ticketLinks(address, language, found, idempotencyKey);
    });
  }
}

/** L'empreinte SHA-256 de l'adresse : la clé du suivi la porte, jamais l'adresse. */
function printOf(address: string): string {
  return createHash("sha256").update(address, "utf8").digest("hex");
}
