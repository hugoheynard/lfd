import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type { AdminOpenShopCartView } from '@lfd/contracts';

import { B2B_API_BASE } from '../api/api-config';

/**
 * **Les paniers pro en cours de construction** — ce qu'un client compose dans
 * la boutique pour sa société et n'a pas encore commandé. L'équipe le regarde,
 * et peut le vider quand il n'a plus lieu d'être.
 */
@Injectable({ providedIn: 'root' })
export class OpenShopCartsService {
  private readonly http = inject(HttpClient);

  /** Les paniers non vides des sociétés, le plus récent d'abord (200 au plus). */
  async list(): Promise<readonly AdminOpenShopCartView[]> {
    return firstValueFrom(
      this.http.get<readonly AdminOpenShopCartView[]>(`${B2B_API_BASE}/admin/shop-carts`),
    );
  }

  /**
   * Vide le panier du client : il sort de la liste. Rejette sur 404 (panier
   * déjà disparu) ou 403 (pas le droit d'écriture sur les commandes).
   */
  async empty(cartId: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${B2B_API_BASE}/admin/shop-carts/${encodeURIComponent(cartId)}`),
    );
  }
}
