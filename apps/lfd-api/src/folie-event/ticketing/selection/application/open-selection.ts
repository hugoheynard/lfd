import type { FolieEventSelectionOpenedView } from "@lfd/folie-event-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  EventLocks,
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
import { SelectionReader } from "../domain/ports/selection.reader.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import {
  SelectionAlreadyOpenError,
  SelectionSecretSpentError,
  TooManySelectionsError,
} from "../domain/selection-errors.js";
import { Selection, type SelectionSnapshot } from "../domain/selection.js";
import { SelectionExpiry } from "./selection-expiry.js";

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
    /** Tiré par l'écran ; renvoyé, il rend la même sélection. */
    readonly secret: string,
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
 *
 * Le secret vient de l'écran : une réponse perdue se redemande avec le même, et
 * rend la même sélection au lieu de bloquer l'adresse jusqu'à son échéance.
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
    private readonly known: SelectionReader,
    private readonly locks: EventLocks,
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
   * @throws {SelectionSecretSpentError} le secret d'une demande terminée, ou d'une autre.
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
    const secretHash = this.secrets.fingerprint(command.secret);
    const asked = { eventId: event.id, buyer, secret: command.secret, at };
    // Avant l'état de la vente et la limite par connexion : un rejeu n'ouvre rien de plus.
    const known = await this.known.bySecretHash(secretHash);
    if (known !== null) {
      return this.replay(known, asked);
    }
    await this.expiry.expireAll(await this.due.dueOfBuyer(event.id, buyer.email, at), at);
    try {
      const opened = await this.open(command, sessionId, secretHash, buyer, at);
      return openedView(opened, command.secret);
    } catch (error) {
      if (!(
        error instanceof SelectionAlreadyOpenError || error instanceof TooManySelectionsError
      )) {
        throw error;
      }
      // La même demande, partie deux fois en même temps : l'autre vient d'ouvrir.
      const twin = await this.known.bySecretHash(secretHash);
      if (twin === null) {
        throw error;
      }
      return this.replay(twin, asked);
    }
  }

  private open(
    command: OpenSelectionCommand,
    sessionId: string,
    secretHash: string,
    buyer: Registrant,
    at: Date,
  ): Promise<SelectionSnapshot> {
    const clientIpHash = this.secrets.fingerprint(command.clientIp);
    return this.unitOfWork.run(async () => {
      const open = openOrRefuse(await this.sessions.of(sessionId));
      const since = new Date(at.getTime() - SELECTIONS_PER_IP_WINDOW_MS);
      const recent = await this.openings.countSinceUnderLock(open.eventId, clientIpHash, since);
      if (recent >= SELECTIONS_PER_IP) {
        throw new TooManySelectionsError();
      }
      const opened = Selection.open({
        id: this.ids.next(),
        secretHash,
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
  }

  /**
   * La même demande renvoyée rend la même sélection, son échéance inchangée ;
   * un nom corrigé entre-temps est repris, tant que rien n'est engagé.
   */
  private async replay(known: SelectionSnapshot, asked: ReplayedOpening) {
    const { eventId, buyer, secret, at } = asked;
    const live =
      known.state === "paying" || (known.state === "open" && !Selection.restore(known).isDueAt(at));
    if (!live || known.eventId !== eventId || known.email !== buyer.email) {
      throw new SelectionSecretSpentError();
    }
    if (
      known.state === "open" &&
      (known.name !== buyer.name || known.language !== buyer.language)
    ) {
      await this.unitOfWork.run(async () => {
        await this.locks.share(eventId);
        const selection = await this.selections.loadForUpdate(known.id);
        selection?.rename(buyer, at);
        if (selection !== null) {
          await this.selections.save(selection);
        }
      });
    }
    return openedView(known, secret);
  }
}

interface ReplayedOpening {
  readonly eventId: string;
  readonly buyer: Registrant;
  readonly secret: string;
  readonly at: Date;
}

function openedView(
  { id, expiresAt }: SelectionSnapshot,
  secret: string,
): FolieEventSelectionOpenedView {
  return { id, secret, expiresAt: expiresAt.toISOString() };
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
