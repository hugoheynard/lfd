import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  ServiceUnavailableException,
} from "@nestjs/common";
import { catchError, type Observable } from "rxjs";

import { TicketingKeysMissingError } from "../domain/key-errors.js";
import { TicketingKeysUpkeep } from "../domain/ports/ticketing-keys-upkeep.js";

/**
 * **Les clés, avant une route qui signe** (`plan-cles-des-billets.md`, § 4) :
 * si elles manquent, il les relit avant de laisser passer ; toujours absentes,
 * la route répond **503**. Le filtre global rend une erreur technique en 500 au
 * message neutre ; ici, l'absence est un état connu, et la personne doit lire
 * qu'elle peut réessayer plus tard. Rien n'a été écrit : le gestionnaire vérifie
 * les clés d'abord, ou sa transaction s'annule.
 */
@Injectable()
export class TicketingKeysMissingInterceptor implements NestInterceptor {
  constructor(private readonly keys: TicketingKeysUpkeep) {}

  async intercept(_context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    await this.keys.retryIfMissing();
    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof TicketingKeysMissingError) {
          throw new ServiceUnavailableException({ code: error.code, message: error.message });
        }
        throw error;
      }),
    );
  }
}
