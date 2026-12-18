import {
  createParamDecorator,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { QueryBus } from "@nestjs/cqrs";

import { ResolveDoorPassQuery, type DoorPass } from "../application/resolve-door-pass.js";
import { DoorAccessRefusedError, DoorScanOverError } from "../domain/door-errors.js";

/**
 * L'en-tête du jeton d'appareil, distinct de celui de l'inscription
 * (`plan-e3.md`, § 7.2). Jamais dans l'adresse, donc jamais dans un journal.
 */
export const DOOR_HEADER = "x-folie-event-door";

/** Ce qu'une route de la porte exige : scanner (jusqu'à la fin de la séance) ou déposer. */
export type DoorRightName = "scan" | "deposit";

const DOOR_RIGHT = "folie-event:door-right";

/** La route exige ce droit ; sans marque, le garde exige un accès vivant, c'est-à-dire de quoi déposer. */
export const DoorRight = (right: DoorRightName) => SetMetadata(DOOR_RIGHT, right);

interface DoorRequest {
  readonly headers: Readonly<Record<string, string | readonly string[] | undefined>>;
  doorPass?: DoorPass;
}

function tokenOf(request: DoorRequest): string | null {
  const value = request.headers[DOOR_HEADER];
  const token = typeof value === "string" ? value.trim() : "";
  return token === "" ? null : token;
}

/**
 * **Le garde de la porte** : reconnaît le téléphone par son jeton (comparaison
 * en temps constant de l'empreinte), vérifie le droit que la route exige, et
 * pose l'accès dans la requête. Les routes de la porte lisent la société et la
 * séance sur lui, jamais sur le téléphone.
 *
 * @throws {DoorAccessRefusedError} jeton absent, faux, coupé ou éteint.
 * @throws {DoorScanOverError} la route scanne, la séance est finie.
 */
@Injectable()
export class DoorAccessGuard implements CanActivate {
  constructor(
    private readonly queries: QueryBus,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<DoorRequest>();
    const pass = await this.queries.execute<ResolveDoorPassQuery, DoorPass>(
      new ResolveDoorPassQuery(tokenOf(request)),
    );
    const right = this.reflector.getAllAndOverride<DoorRightName | undefined>(DOOR_RIGHT, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (right === "scan" && !pass.rights.scan) {
      throw new DoorScanOverError();
    }
    request.doorPass = pass;
    return true;
  }
}

/** L'accès que le garde a posé ; absent, la route n'est pas gardée — c'est une faute de câblage. */
export const CurrentDoorPass = createParamDecorator(
  (_data: unknown, context: ExecutionContext): DoorPass => {
    const pass = context.switchToHttp().getRequest<DoorRequest>().doorPass;
    if (pass === undefined) {
      throw new DoorAccessRefusedError();
    }
    return pass;
  },
);
