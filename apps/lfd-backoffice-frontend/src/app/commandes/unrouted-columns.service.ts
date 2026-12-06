import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { UnroutedPlannedColumnDrafted, UnroutedPlannedColumnView } from '@lfd/contracts';

import { B2B_API_BASE } from '../api/api-config';

const BASE = `${B2B_API_BASE}/admin/planner/unrouted`;

/**
 * **Les commandes planifiées à reprendre**
 * (`plan-reprise-commande-sans-creneau.md`, § 3.1–3.2) : manquées parce que le
 * client n'a choisi ni mode ni heure, leur jour pas encore passé. Les reprendre
 * crée le brouillon de saisie de la société ; la saisie s'ouvre ensuite dessus.
 */
@Injectable({ providedIn: 'root' })
export class UnroutedColumnsService {
  private readonly http = inject(HttpClient);

  async list(): Promise<readonly UnroutedPlannedColumnView[]> {
    return firstValueFrom(this.http.get<readonly UnroutedPlannedColumnView[]>(BASE));
  }

  /**
   * Crée le brouillon de saisie de la société depuis la colonne. `409` quand
   * une saisie est déjà en cours pour elle, ou que la colonne ne se reprend
   * plus : la phrase du serveur nomme le cas.
   */
  async draft(columnId: string): Promise<UnroutedPlannedColumnDrafted> {
    return firstValueFrom(
      this.http.post<UnroutedPlannedColumnDrafted>(
        `${BASE}/${encodeURIComponent(columnId)}/draft`,
        {},
      ),
    );
  }
}
