import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { AuthFacade } from '../../auth/auth.facade';

/**
 * Le **reçu** d'une vente à un particulier, tel que le serveur le bâtit sur la
 * vente enregistrée. Il n'existe que si le détail de la commande porte
 * `receiptAvailable` ; hors de là, ou pour la commande d'un autre, la route
 * rend 404.
 */
@Injectable({ providedIn: 'root' })
export class OrderReceiptService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);

  async pdfOf(orderId: string): Promise<Blob> {
    const token = await firstValueFrom(this.auth.accessToken$());
    return firstValueFrom(
      this.http.get(`${AUTH_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderId)}/recu.pdf`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob',
      }),
    );
  }
}
