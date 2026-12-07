import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { AutoInvoicingView, SetAutoInvoicingPayload } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

/**
 * **L'émission automatique des factures** — Réglages › Comptabilité, entité
 * par entité.
 *
 * La bascule est « par intention » côté serveur : l'écran passe la clé de son
 * geste (`GestureIntents`), et un double clic ne bascule pas deux fois.
 */
@Injectable({ providedIn: 'root' })
export class AutoInvoicingService {
  private readonly http = inject(HttpClient);

  read(): Promise<AutoInvoicingView> {
    return firstValueFrom(
      this.http.get<AutoInvoicingView>(`${B2B_API_BASE}/admin/accounting/auto-invoicing`),
    );
  }

  /** Allume ou éteint. `204` sans corps : l'appelant relit. */
  setEnabled(legalEntityId: string, enabled: boolean, intentKey: string): Promise<void> {
    const payload: SetAutoInvoicingPayload = { enabled };
    return firstValueFrom(
      this.http.put<void>(
        `${B2B_API_BASE}/admin/accounting/legal-entities/${encodeURIComponent(legalEntityId)}/auto-invoicing`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }
}
