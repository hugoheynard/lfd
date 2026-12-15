import { HttpErrorResponse } from '@angular/common/http';

/** Un refus du serveur, avec ses mots. */
export function httpRefusal(message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status: 409, error: { message } });
}
