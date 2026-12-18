import { createHash } from "node:crypto";

import { Inject, Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { ThrottlerException, ThrottlerStorage } from "@nestjs/throttler";

/** Une même adresse : de quoi se reprendre, pas de quoi inscrire une liste à sa place. */
export const REGISTRATION_REQUESTS_PER_ADDRESS = 5;
export const REGISTRATION_ADDRESS_WINDOW_MS = 60 * 60_000;
const NAME = "folie-event-registration-address";

interface RequestWithBody {
  readonly body?: unknown;
}

/** L'adresse du corps, normalisée comme l'inscription la range ; `null` sans adresse lisible. */
function addressOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null || !("email" in body)) {
    return null;
  }
  const { email } = body;
  return typeof email === "string" && email.trim() !== "" ? email.trim().toLowerCase() : null;
}

/**
 * **Le débit par ADRESSE de l'inscription** (`plan-e2.md`, § 3 question 3), à
 * côté du seau par IP — la figure du garde de la lettre d'information. La clé
 * du compteur est l'empreinte SHA-256 de l'adresse : elle ne reste pas en
 * clair dans la mémoire du limiteur. Il ne lit pas la base : la réponse au-delà
 * du débit (429) est la même pour toute adresse.
 *
 * ⚠️ Le stockage est celui du processus, comme le limiteur global.
 */
@Injectable()
export class RegistrationAddressThrottleGuard implements CanActivate {
  constructor(@Inject(ThrottlerStorage) private readonly storage: ThrottlerStorage) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const address = addressOf(context.switchToHttp().getRequest<RequestWithBody>().body);
    if (address === null) {
      return true;
    }
    const key = createHash("sha256").update(address, "utf8").digest("hex");
    const record = await this.storage.increment(
      `${NAME}:${key}`,
      REGISTRATION_ADDRESS_WINDOW_MS,
      REGISTRATION_REQUESTS_PER_ADDRESS,
      REGISTRATION_ADDRESS_WINDOW_MS,
      NAME,
    );
    if (record.isBlocked) {
      throw new ThrottlerException();
    }
    return true;
  }
}
