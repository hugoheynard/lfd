import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PublishedEvents } from "../../../programme/channels/index.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { TicketSigner } from "../../keys/domain/ticket-signer.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { TermsOfUseDesk } from "../../terms/application/terms-of-use-desk.js";
import { SessionHolderOfAddress } from "../../tickets/domain/ports/address-holders.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { RegistrationRepository } from "../domain/ports/registration.repository.js";
import { Registrant, type RegistrationLanguage } from "../domain/registrant.js";
import {
  RegistrationRequestReusedError,
  RegistrationTargetNotFoundError,
  TicketIssuerUnknownError,
} from "../domain/registration-errors.js";
import type { RequestedLine } from "../domain/sale-opening.js";
import { AddressCapReached, RequestAlreadyRecorded } from "./registration-rollbacks.js";
import { SeatedRegistration, type RegisteredEvent } from "./seated-registration.js";

export interface RegistrationRequest {
  /** L'identifiant que l'écran donne à sa demande, unique en base. */
  readonly requestId: string;
  readonly sessionId: string;
  readonly email: string;
  readonly name: string;
  readonly language: RegistrationLanguage;
  readonly lines: readonly RequestedLine[];
  /** La version des CGU affichée à côté de la case ; absente : pas cochée. */
  readonly termsVersionId?: string | null | undefined;
}

export class RegisterCommand {
  constructor(
    /** L'adresse de la page de la soirée. */
    readonly slug: string,
    readonly request: RegistrationRequest,
  ) {}
}

/**
 * **S'inscrire à une soirée gratuite** (`plan-e2.md`, § 5.2) — une route
 * publique, sans compte. Rien ne dit au public si une adresse est déjà
 * inscrite : une demande acceptée, rejouée ou plafonnée se termine de la même
 * façon, et seuls « fermé » et « complet » se refusent, pour tout le monde
 * pareil.
 *
 * 1. Les clés posées, ou 503 sans rien écrire (§ 10).
 * 2. Le rejeu : le même `requestId` et le même contenu ne font rien ; un autre
 *    contenu est refusé (409).
 *    La case des CGU se juge après lui, et n'entre pas dans l'empreinte : une demande déjà
 *    enregistrée n'est jamais refusée parce que le texte a changé.
 * 3. La transaction, dans l'ordre de {@link SeatedRegistration}.
 * 4. Plafonnée, la transaction est annulée ; une seconde, à part, demande
 *    l'e-mail « vous avez déjà vos billets » (`fe.registration-capped:<requestId>`),
 *    avec le lien des billets que l'adresse tient déjà.
 */
@CommandHandler(RegisterCommand)
export class RegisterHandler implements ICommandHandler<RegisterCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly signer: TicketSigner,
    private readonly registrations: RegistrationRepository,
    private readonly published: PublishedEvents,
    private readonly names: EntityNames,
    private readonly seated: SeatedRegistration,
    private readonly sessionHolders: SessionHolderOfAddress,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly terms: TermsOfUseDesk,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ slug, request }: RegisterCommand): Promise<void> {
    this.tokens.assertReady();
    this.signer.assertReady();
    const registrant = Registrant.of(request);
    const fingerprint = fingerprintOf(slug, request, registrant);
    if (await this.recorded(request.requestId, fingerprint)) {
      return;
    }
    const at = this.clock.now();
    const event = await this.eventOf(slug, at);
    const terms = await this.terms.accept(request.termsVersionId ?? null, at);
    const { requestId, sessionId, lines } = request;
    try {
      await this.unitOfWork.run(() =>
        this.seated.register({
          event,
          requestId,
          fingerprint,
          sessionId,
          lines,
          registrant,
          at,
          terms,
        }),
      );
    } catch (error) {
      if (error instanceof AddressCapReached) {
        await this.tellAlreadyRegistered(event.legalEntityId, request, registrant);
        return;
      }
      if (
        error instanceof RequestAlreadyRecorded &&
        (await this.recorded(requestId, fingerprint))
      ) {
        return;
      }
      throw error;
    }
  }

  /** Dans sa propre transaction : celle de l'inscription vient d'être annulée. */
  private async tellAlreadyRegistered(
    legalEntityId: string,
    { requestId, sessionId }: RegistrationRequest,
    registrant: Registrant,
  ): Promise<void> {
    await this.unitOfWork.run(async () => {
      const holder = await this.sessionHolders.of(legalEntityId, sessionId, registrant.email);
      const found = holder === null ? null : await this.holders.of(holder);
      if (found !== null) {
        await this.mails.alreadyRegistered(found, `fe.registration-capped:${requestId.trim()}`);
      }
    });
  }

  /**
   * @returns `true` : la demande est déjà enregistrée, telle quelle.
   * @throws {RegistrationRequestReusedError} enregistrée, mais avec un autre contenu.
   */
  private async recorded(requestId: string, fingerprint: string): Promise<boolean> {
    const existing = await this.registrations.byRequestId(requestId.trim());
    if (existing === null) {
      return false;
    }
    if (!existing.isSameRequest(fingerprint)) {
      throw new RegistrationRequestReusedError();
    }
    return true;
  }

  private async eventOf(slug: string, at: Date): Promise<RegisteredEvent> {
    const event = await this.published.bySlug(slug, at);
    if (event === null) {
      throw new RegistrationTargetNotFoundError();
    }
    const names = await this.names.namesOf([event.legalEntityId]);
    const legalEntityName = names.get(event.legalEntityId);
    if (legalEntityName === undefined) {
      throw new TicketIssuerUnknownError(event.legalEntityId);
    }
    return {
      id: event.id,
      legalEntityId: event.legalEntityId,
      legalEntityName,
      venueName: event.venue?.name ?? null,
    };
  }
}

/**
 * L'empreinte de ce que la demande dit, normalisée comme elle s'enregistre :
 * une majuscule de plus dans l'adresse n'en fait pas une autre demande.
 */
function fingerprintOf(slug: string, request: RegistrationRequest, who: Registrant): string {
  const lines = [...request.lines]
    .map(({ ticketTypeId, count }) => [ticketTypeId, count] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  return intentSubject(
    "folie-event-registration",
    slug,
    request.sessionId,
    who.email,
    who.name,
    who.language,
    lines,
  );
}
