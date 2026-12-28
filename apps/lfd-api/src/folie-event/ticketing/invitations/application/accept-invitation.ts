import { createHash } from "node:crypto";

import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffContacts } from "../../../../staff/directory/domain/staff-contacts.js";
import { CompanyWalls, OpenSessions } from "../../../programme/channels/index.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { SeatedOffer } from "../../offers/application/seated-offer.js";
import {
  OfferEventClosedError,
  OfferQuotaReachedError,
  OfferTargetNotFoundError,
  StaffOfferQuotaReachedError,
} from "../../offers/domain/offer-errors.js";
import { OfferRecipient } from "../../offers/domain/offer-recipient.js";
import { SessionFullError, TicketTypeSoldOutError } from "../../seats/domain/seat-errors.js";
import { TermsOfUseDesk } from "../../terms/application/terms-of-use-desk.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { InvitationNotFoundError, InvitationOverError } from "../domain/invitation-errors.js";
import type { OfferLinkSnapshot } from "../domain/offer-link.js";
import { OfferLinkTokens } from "../domain/offer-link-tokens.js";
import { OfferLinkRepository } from "../domain/ports/offer-link.repository.js";

const HOUR_MS = 60 * 60 * 1000;

export interface AcceptInvitationPayload {
  readonly name: string;
  readonly email: string;
  readonly language: "fr" | "en";
  /** La version des CGU affichée à côté de la case ; absente : pas cochée. */
  readonly termsVersionId?: string | null | undefined;
}

export class AcceptInvitationCommand {
  constructor(
    readonly token: string | null,
    readonly payload: AcceptInvitationPayload,
  ) {}
}

/** Ce qui arrête une prise pour une raison de l'équipe : le visiteur n'en lit pas le détail. */
const OVER = [
  OfferTargetNotFoundError,
  OfferEventClosedError,
  OfferQuotaReachedError,
  StaffOfferQuotaReachedError,
  SessionFullError,
  TicketTypeSoldOutError,
];

/**
 * **Prendre la place d'une invitation** (`plan-outils-equipe.md`, § 8), sans
 * compte : la même offre que l'équipe ferait à la main (`SeatedOffer`), au nom de
 * qui a créé le lien. Les verrous, dans l'ordre du plan E5 : l'événement en
 * partage, le lien, les offres de l'événement, la jauge.
 *
 * Le lien se juge avant l'adresse. Une adresse déjà servie ne prend rien de plus :
 * son billet repart par e-mail, une fois par heure, et la réponse est la même. Le
 * droit de qui a créé le lien se relit à chaque prise.
 *
 * @sans-journal Un geste du public : l'offre, son billet et la prise en sont la trace.
 */
@CommandHandler(AcceptInvitationCommand)
export class AcceptInvitationHandler implements ICommandHandler<AcceptInvitationCommand, void> {
  constructor(
    private readonly tokens: OfferLinkTokens,
    private readonly links: OfferLinkRepository,
    private readonly sessions: OpenSessions,
    private readonly walls: CompanyWalls,
    private readonly staff: StaffContacts,
    private readonly seated: SeatedOffer,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly terms: TermsOfUseDesk,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {InvitationNotFoundError} le jeton n'ouvre rien.
   * @throws {InvitationOverError} plus de place par ce lien, quelle qu'en soit la raison.
   * @throws {TermsNotAcceptedError} la case des CGU n'est pas cochée.
   * @throws {TermsChangedError} elles ont changé depuis.
   * @throws {InvalidOfferError} un nom vide ou une adresse illisible.
   */
  async execute({ token, payload }: AcceptInvitationCommand): Promise<void> {
    const linkId = token === null ? null : this.tokens.open(token);
    const sessionId = linkId === null ? null : await this.links.sessionOf(linkId);
    if (linkId === null || sessionId === null) {
      throw new InvitationNotFoundError();
    }
    const recipient = OfferRecipient.of({ ...payload, count: 1 });
    try {
      await this.uow.run(() =>
        this.claim(linkId, sessionId, recipient, payload.termsVersionId ?? null),
      );
    } catch (error: unknown) {
      if (OVER.some((reason) => error instanceof reason)) {
        throw new InvitationOverError();
      }
      throw error;
    }
  }

  private async claim(
    linkId: string,
    sessionId: string,
    recipient: OfferRecipient,
    termsVersionId: string | null,
  ): Promise<void> {
    const at = this.clock.now();
    const open = await this.sessions.of(sessionId);
    const found = await this.links.load(linkId);
    if (open === null || found === null) {
      throw new InvitationOverError();
    }
    found.link.assertOpen(found.claimed, open.session.startsAt, at);
    const link = found.link.snapshot();
    const addressPrint = createHash("sha256").update(recipient.email, "utf8").digest("hex");
    const taken = await this.links.offerOf(linkId, addressPrint);
    if (taken !== null) {
      await this.sendAgain(taken, at);
      return;
    }
    const terms = await this.terms.accept(termsVersionId, at);
    const { offerIds } = await this.seated.offer({
      eventId: link.eventId,
      sessionId,
      ticketTypeId: link.ticketTypeId,
      reason: link.reason,
      note: link.note,
      recipients: [recipient],
      offeredBy: link.createdBy,
      scope: await this.wallOf(link),
      at,
    });
    const [offerId] = offerIds;
    if (offerId !== undefined) {
      await this.links.claim({ linkId, addressPrint, offerId, claimedAt: at, ...terms });
    }
  }

  /** @throws {InvitationOverError} qui a créé le lien n'est plus dans l'équipe. */
  private async wallOf({ createdBy }: OfferLinkSnapshot) {
    const author = (await this.staff.contactsOf([createdBy])).get(createdBy);
    if (author?.active !== true) {
      throw new InvitationOverError();
    }
    return this.walls.of(createdBy);
  }

  /** Un billet rendu, annulé ou donné ne repart pas : il n'est plus à cette adresse. */
  private async sendAgain(offerId: string, at: Date): Promise<void> {
    const found = await this.holders.of({ kind: "offer", id: offerId });
    const tickets = found?.tickets.filter(({ state }) => state === "valid") ?? [];
    if (found !== null && tickets.length > 0) {
      const hour = String(Math.floor(at.getTime() / HOUR_MS));
      await this.mails.offered({ ...found, tickets }, `fe.invitation:${offerId}:${hour}`);
    }
  }
}
