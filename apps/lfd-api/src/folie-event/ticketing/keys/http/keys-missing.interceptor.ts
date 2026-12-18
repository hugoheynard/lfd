import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  ServiceUnavailableException,
} from "@nestjs/common";
import { catchError, type Observable } from "rxjs";

import { TicketingKeysMissingError } from "../domain/key-errors.js";

/**
 * **503 quand les clés de la billetterie manquent** (`plan-e2.md`, § 10). Le
 * filtre global rend une erreur technique en 500 au message neutre ; ici,
 * l'absence est un état connu et annoncé par le bulletin de démarrage, et le
 * public doit lire qu'il peut réessayer plus tard. Rien n'a été écrit : le
 * gestionnaire vérifie les clés avant toute lecture.
 */
@Injectable()
export class TicketingKeysMissingInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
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
