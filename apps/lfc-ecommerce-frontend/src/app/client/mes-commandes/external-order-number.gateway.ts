import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CorrectExternalOrderNumberPayload,
  EXTERNAL_ORDER_NUMBER_ERRORS,
} from '@lfd/contracts';
import { httpErrorCode } from '@lfd/endpoints';
import { firstValueFrom } from 'rxjs';
import { switchMap } from 'rxjs/operators';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { AuthFacade } from '../../auth/auth.facade';

type ExternalOrderNumberErrors = typeof EXTERNAL_ORDER_NUMBER_ERRORS;

/**
 * Les codes des refus que l'écran dit dans ses mots, recopiés en valeur : le
 * baril `@lfd/contracts` tirerait zod. Le type les tient égaux au contrat.
 */
const REFUSAL_CODES: {
  readonly [
    K in 'alreadyInvoiced' | 'inPeriodQuote' | 'notAccepted' | 'invalid'
  ]: ExternalOrderNumberErrors[K];
} = {
  alreadyInvoiced: 'external_order_number.already_invoiced',
  inPeriodQuote: 'external_order_number.in_period_quote',
  notAccepted: 'external_order_number.not_accepted',
  invalid: 'external_order_number.invalid',
};

/** L'issue d'une correction : faite, refusée pour une raison que l'écran dit, ou autre chose. */
export type ExternalOrderNumberOutcome =
  | { readonly kind: 'done' }
  | {
      readonly kind: 'refused';
      readonly reason: 'invoiced' | 'inPeriodQuote' | 'notAccepted' | 'invalid' | 'other';
    };

/**
 * **La référence de commande, corrigée par le client** depuis « Mes
 * commandes » (`PUT /orders/:id/external-order-number`, plan du numéro
 * externe, § 3) : poser, changer ou effacer, tant que la comptabilité n'a pas
 * pris la commande. Le serveur relit tout sous verrou, sur la société de la
 * commande ; l'écran ne fait que dire son refus.
 *
 * Sans clé d'intention : la route pose un état, la rejouer ne change rien.
 */
@Injectable({ providedIn: 'root' })
export class ExternalOrderNumberGateway {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);

  async correct(orderId: string, value: string | null): Promise<ExternalOrderNumberOutcome> {
    const payload: CorrectExternalOrderNumberPayload = { externalOrderNumber: value };
    try {
      await firstValueFrom(
        this.auth
          .accessToken$()
          .pipe(
            switchMap((token) =>
              this.http.put<void>(
                `${AUTH_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderId)}/external-order-number`,
                payload,
                { headers: { Authorization: `Bearer ${token}` } },
              ),
            ),
          ),
      );
      return { kind: 'done' };
    } catch (error) {
      return { kind: 'refused', reason: reasonOf(httpErrorCode(error)) };
    }
  }
}

function reasonOf(
  code: string | null,
): Extract<ExternalOrderNumberOutcome, { kind: 'refused' }>['reason'] {
  switch (code) {
    case REFUSAL_CODES.alreadyInvoiced:
      return 'invoiced';
    case REFUSAL_CODES.inPeriodQuote:
      return 'inPeriodQuote';
    case REFUSAL_CODES.notAccepted:
      return 'notAccepted';
    case REFUSAL_CODES.invalid:
      return 'invalid';
    default:
      return 'other';
  }
}
