import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { ClientOrderingFactsView } from '@lfd/contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

const ORDERING_GRID = `${B2B_API_BASE}/admin/ordering-grid`;

/**
 * **« Voir pour un client »** — ce que le serveur sait d'un client pour la
 * grille « Qui commande » (`plan-qui-commande-et-comment.md`, § 3.7), sous
 * `b2b_companies` en lecture. Une lecture : rien n'est écrit.
 */
@Injectable({ providedIn: 'root' })
export class OrderingGridService {
  private readonly http = inject(HttpClient);

  /** Une société, ou un sous-compte ; `404` si elle n'existe pas. */
  company(companyId: string): Promise<ClientOrderingFactsView> {
    return firstValueFrom(
      this.http.get<ClientOrderingFactsView>(
        `${ORDERING_GRID}/companies/${encodeURIComponent(companyId)}`,
      ),
    );
  }

  /** Un particulier ; `404` sans fiche, `409` pour une fiche rattachée à une société ou désactivée. */
  particular(userId: string): Promise<ClientOrderingFactsView> {
    return firstValueFrom(
      this.http.get<ClientOrderingFactsView>(
        `${ORDERING_GRID}/particulars/${encodeURIComponent(userId)}`,
      ),
    );
  }
}
