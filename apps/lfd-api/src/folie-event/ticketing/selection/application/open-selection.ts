import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  OpenSessions,
  PublishedEvents,
  type OpenSession,
} from "../../../programme/channels/index.js";
import { Registrant, type RegistrationLanguage } from "../../registration/domain/registrant.js";
import {
  RegistrationClosedError,
  RegistrationTargetNotFoundError,
} from "../../registration/domain/registration-errors.js";
import { DueSelectionsReader } from "../domain/ports/due-selections.reader.js";
import { SelectionOpenings } from "../domain/ports/selection-openings.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { SelectionAlreadyOpenError, TooManySelectionsError } from "../domain/selection-errors.js";
import { Selection } from "../domain/selection.js";
import { SelectionExpiry } from "./selection-expiry.js";
import type { FolieEventSelectionOpenedView } from "./selection.views.js";

/** Au plus trois sélections par connexion et par événement, sur une demi-heure (`plan-e4.md`, § 13). */
export const SELECTIONS_PER_IP = 3;
export const SELECTIONS_PER_IP_WINDOW_MS = 30 * 60_000;

export interface SelectionBuyer {
  readonly email: string;
  readonly name: string;
  readonly language: RegistrationLanguage;
}

export class OpenSelectionCommand {
  constructor(
    /** L'adresse de la page de la soirée. */
    readonly slug: string,
    readonly buyer: SelectionBuyer,
    /** L'IP cliente que pose le Worker d'entrée (`x-lfc-client-ip`). */
    readonly clientIp: string,
  ) {}
}

/**
 * **Ouvrir une sélection** (`plan-e4.md`, § 5.2 et § 5.8), sans compte. Son
 * échéance (`now + hold_minutes`) et la politique du paiement tardif se
 * figent ici, sur les réglages de l'événement à cet instant.
 *
 * La défense publique : une seule sélection non close par adresse et par
 * événement (unicité partielle en base), et au plus trois par connexion et
 * par événement sur une demi-heure, comptées en base sous un verrou. Une
 * sélection échue du même acheteur, que le balayage n'a pas encore rendue, est
 * rendue d'abord : elle ne l'empêche pas de recommencer.
 */
@CommandHandler(OpenSelectionCommand)
export class OpenSelectionHandler implements ICommandHandler<
  OpenSelectionCommand,
  FolieEventSelectionOpenedView
> {
  constructor(
    private readonly published: PublishedEvents,
    private readonly sessions: OpenSessions,
    private readonly openings: SelectionOpenings,
    private readonly selections: SelectionRepository,
    private readonly due: DueSelectionsReader,
    private readonly expiry: SelectionExpiry,
    private readonly secrets: SelectionSecrets,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {InvalidRegistrationError} un nom vide, une adresse illisible.
   * @throws {RegistrationTargetNotFoundError} soirée inconnue, ou sans séance.
   * @throws {RegistrationClosedError} soirée suspendue ou fermée.
   * @throws {TooManySelectionsError} trois sélections déjà ouvertes depuis cette connexion.
   * @throws {SelectionAlreadyOpenError} une sélection de cette adresse est en cours.
   */
  async execute(command: OpenSelectionCommand): Promise<FolieEventSelectionOpenedView> {
    const buyer = Registrant.of(command.buyer);
    const at = this.clock.now();
    const event = await this.published.bySlug(command.slug, at);
    const sessionId = event?.sessions[0]?.id;
    if (event === null || sessionId === undefined) {
      throw new RegistrationTargetNotFoundError();
    }
    await this.expiry.expireAll(await this.due.dueOfBuyer(event.id, buyer.email, at), at);
    const secret = this.secrets.secret();
    const clientIpHash = this.secrets.fingerprint(command.clientIp);
    const selection = await this.unitOfWork.run(async () => {
      const open = openOrRefuse(await this.sessions.of(sessionId));
      const since = new Date(at.getTime() - SELECTIONS_PER_IP_WINDOW_MS);
      const recent = await this.openings.countSinceUnderLock(open.eventId, clientIpHash, since);
      if (recent >= SELECTIONS_PER_IP) {
        throw new TooManySelectionsError();
      }
      const opened = Selection.open({
        id: this.ids.next(),
        secretHash: this.secrets.fingerprint(secret),
        buyer,
        legalEntityId: open.legalEntityId,
        eventId: open.eventId,
        clientIpHash,
        holdMinutes: open.payment.holdMinutes,
        latePaymentPolicy: open.payment.latePaymentPolicy,
        at,
      });
      if (!(await this.selections.add(opened))) {
        throw new SelectionAlreadyOpenError();
      }
      return opened.snapshot();
    });
    return { id: selection.id, secret, expiresAt: selection.expiresAt.toISOString() };
  }
}

function openOrRefuse(open: OpenSession | null): OpenSession {
  if (open === null) {
    throw new RegistrationTargetNotFoundError();
  }
  if (open.status === "paused") {
    throw new RegistrationClosedError(
      "La vente de cette soirée est suspendue : réessayez plus tard.",
    );
  }
  if (open.status === "closed") {
    throw new RegistrationClosedError("La vente de cette soirée est fermée.");
  }
  return open;
}
