import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  ServiceUnavailableException,
} from "@nestjs/common";
import { catchError, type Observable } from "rxjs";

import { TicketingKeysNotAppliedError } from "../domain/key-errors.js";

/**
 * **« Enregistré, pas encore appliqué »** répond 503 avec sa phrase
 * (`plan-cles-des-billets.md`, § 4) : le filtre global rendrait une erreur
 * technique en 500 au message neutre, et la personne croirait que rien n'a été
 * fait.
 */
@Injectable()
export class TicketingKeysNotAppliedInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof TicketingKeysNotAppliedError) {
          throw new ServiceUnavailableException({ code: error.code, message: error.message });
        }
        throw error;
      }),
    );
  }
}
