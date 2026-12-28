import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { DoorAccessRefusedError } from "../domain/door-errors.js";
import type { DoorRights } from "../domain/door-access.js";
import { DoorAccessReader } from "../domain/ports/door-access.reader.js";
import { DoorSecrets } from "../domain/ports/door-secrets.js";
import { readDoorToken } from "./door-token.js";

export class ResolveDoorPassQuery {
  constructor(readonly token: string | null) {}
}

/**
 * Ce qu'un jeton d'appareil ouvre : la société et la séance **lues sur
 * l'accès**, jamais reçues du téléphone (`plan-e3.md`, § 7.2) — c'est le mur
 * des routes de la porte.
 */
export interface DoorPass {
  readonly accessId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly label: string;
  readonly rights: DoorRights;
  /** La création de l'accès : un passage dit fait avant est hors service. */
  readonly createdAt: Date;
  readonly scanUntil: Date;
  readonly depositUntil: Date;
}

/**
 * **Reconnaître un téléphone de porte** par son jeton, pour le garde. Un
 * jeton faux, coupé ou éteint (le dépôt fini) reçoit le même refus.
 */
@QueryHandler(ResolveDoorPassQuery)
export class ResolveDoorPassHandler implements IQueryHandler<ResolveDoorPassQuery, DoorPass> {
  constructor(
    private readonly accesses: DoorAccessReader,
    private readonly secrets: DoorSecrets,
    private readonly clock: Clock,
  ) {}

  /** @throws {DoorAccessRefusedError} jeton absent, faux, coupé ou éteint. */
  async execute({ token }: ResolveDoorPassQuery): Promise<DoorPass> {
    const parts = token === null ? null : readDoorToken(token);
    const access = parts === null ? null : await this.accesses.byId(parts.accessId);
    const fingerprint = access?.snapshot().secretHash ?? null;
    if (parts === null || access === null || fingerprint === null) {
      throw new DoorAccessRefusedError();
    }
    if (!this.secrets.matches(parts.secret, fingerprint)) {
      throw new DoorAccessRefusedError();
    }
    const rights = access.rightsAt(this.clock.now());
    if (!rights.deposit) {
      throw new DoorAccessRefusedError();
    }
    const { id, legalEntityId, eventId, sessionId, label, createdAt, scanUntil, depositUntil } =
      access.snapshot();
    return {
      accessId: id,
      legalEntityId,
      eventId,
      sessionId,
      label,
      rights,
      createdAt,
      scanUntil,
      depositUntil,
    };
  }
}
