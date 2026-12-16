import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { AdminOrderRow } from '@lfd/contracts';
import type { LivePointagesView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';
import { inBatches } from '../../shared/in-batches';
import { PermissionsStore } from '../../auth/permissions.store';

const POINTAGES_URL = `${B2B_API_BASE}/admin/accounting/adjustments/pointages`;

/**
 * **Lesquelles de ces commandes sont pointées** — la colonne « Pointée » des
 * listes. Le pointage appartient à la comptabilité : la liste des commandes
 * ne le connaît pas, l'écran le demande pour la page affichée, en une lecture.
 *
 * `null` : la colonne se tait — pas le droit de lire les rattrapages, ou la
 * lecture a échoué. Un tiret dirait « pas pointée », ce qu'on ne sait pas.
 */
@Injectable({ providedIn: 'root' })
export class PointedOrders {
  private readonly http = inject(HttpClient);
  private readonly permissions = inject(PermissionsStore);

  async of(rows: readonly AdminOrderRow[]): Promise<ReadonlySet<string> | null> {
    if (!this.permissions.can('b2b_accounting_adjustments:read')) {
      return null;
    }
    if (rows.length === 0) {
      return new Set();
    }
    try {
      const pointed = await inBatches(
        rows.map((row) => row.id),
        async (ids) => {
          const view = await firstValueFrom(
            this.http.get<LivePointagesView>(POINTAGES_URL, {
              params: new HttpParams().set('orderIds', ids.join(',')),
            }),
          );
          return view.pointages.map((pointage) => pointage.orderId);
        },
      );
      return new Set(pointed);
    } catch {
      return null;
    }
  }
}
