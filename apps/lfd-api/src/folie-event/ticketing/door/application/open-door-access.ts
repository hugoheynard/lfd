import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { DoorOpeningNotFoundError } from "../domain/door-errors.js";
import { DoorAccessRepository } from "../domain/ports/door-access.repository.js";
import { DoorSecrets } from "../domain/ports/door-secrets.js";
import type { FolieEventDoorOpenedView } from "./door-access.views.js";
import { DOOR_TOKEN_SEPARATOR } from "./door-token.js";

export class OpenDoorAccessCommand {
  constructor(readonly openingCode: string) {}
}

/**
 * **Le téléphone lit le code d'ouverture** (`plan-e3.md`, § 7.2) et reçoit
 * son jeton, une seule fois. Un code faux, déjà lu, expiré ou d'un accès coupé
 * reçoit le même 404 : on ne devine pas un code. Deux lectures simultanées du
 * même code : l'écriture conditionnelle n'en laisse passer qu'une.
 *
 * Une commande qui rend une valeur : le jeton n'existe qu'ici, et le serveur
 * n'en garde que l'empreinte — il ne se relit pas.
 */
@CommandHandler(OpenDoorAccessCommand)
export class OpenDoorAccessHandler implements ICommandHandler<
  OpenDoorAccessCommand,
  FolieEventDoorOpenedView
> {
  constructor(
    private readonly accesses: DoorAccessRepository,
    private readonly secrets: DoorSecrets,
    private readonly clock: Clock,
  ) {}

  /** @throws {DoorOpeningNotFoundError} code faux, déjà lu, expiré, ou accès coupé. */
  async execute({ openingCode }: OpenDoorAccessCommand): Promise<FolieEventDoorOpenedView> {
    const access = await this.accesses.loadByOpening(this.secrets.fingerprint(openingCode));
    if (access === null) {
      throw new DoorOpeningNotFoundError();
    }
    const secret = this.secrets.deviceSecret();
    access.open(this.secrets.fingerprint(secret), this.clock.now());
    if (!(await this.accesses.saveOpening(access))) {
      throw new DoorOpeningNotFoundError();
    }
    const { id, label, scanUntil, depositUntil } = access.snapshot();
    return {
      token: `${id}${DOOR_TOKEN_SEPARATOR}${secret}`,
      label,
      scanUntil: scanUntil.toISOString(),
      depositUntil: depositUntil.toISOString(),
    };
  }
}
