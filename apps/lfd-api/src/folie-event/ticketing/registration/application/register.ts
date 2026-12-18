import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PublishedEvents } from "../../../programme/channels/index.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { TicketSigner } from "../../keys/domain/ticket-signer.js";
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
 * 3. La transaction, dans l'ordre de {@link SeatedRegistration}.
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
    const { requestId, sessionId, lines } = request;
    try {
      await this.unitOfWork.run(() =>
        this.seated.register({ event, requestId, fingerprint, sessionId, lines, registrant, at }),
      );
    } catch (error) {
      if (error instanceof AddressCapReached) {
        // E2.3 : l'e-mail « vous avez déjà vos billets » (`folie-event.already-registered`,
        // clé `fe.registration-capped:<requestId>`) se demandera ici, dans sa
        // propre transaction : celle de l'inscription vient d'être annulée.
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
    return { id: event.id, legalEntityName, venueName: event.venue?.name ?? null };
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
