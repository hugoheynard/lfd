import { HttpErrorResponse } from '@angular/common/http';
import { httpErrorMessage } from '@lfd/endpoints';
import { describe, expect, it } from 'vitest';

function refusal(status: number, message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { message } });
}

describe('httpErrorMessage', () => {
  /** Régression : « Cannot PUT /admin/events/…/order-terms » s'affichait tel quel. */
  it('dit en français qu’une route est inconnue du serveur, sans montrer son adresse', () => {
    const message = httpErrorMessage(refusal(404, 'Cannot PUT /admin/events/evt_1/order-terms'));
    expect(message).toContain('pas à la même version');
    expect(message).not.toContain('Cannot');
    expect(message).not.toContain('/admin');
  });

  it('laisse tel quel un refus rédigé par le serveur', () => {
    const refused = 'Aucun événement « evt_1 » : rechargez la liste.';
    expect(httpErrorMessage(refusal(404, refused))).toBe(refused);
  });
});
