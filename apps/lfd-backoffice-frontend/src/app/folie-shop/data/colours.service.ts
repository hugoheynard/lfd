import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopColourView,
  FolieShopListedStatus,
  FolieShopLocalizedInput,
  ChangeFolieShopColourHexPayload,
  DeclareFolieShopColourPayload,
  FolieShopCreatedView,
  RenameFolieShopPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE, segment } from './folie-shop-api';
import { statusParams } from './reference-status';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/colours`;

function colourPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

/**
 * **Les couleurs de la Folie Shop** — `/folie-shop/admin/colours`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.2). Pas de clé
 * d'intention : le nom d'une couleur est unique, et une déclaration rejouée
 * bute sur la couleur qu'elle a créée (409).
 */
@Injectable({ providedIn: 'root' })
export class ColoursService {
  private readonly http = inject(HttpClient);

  async list(status: FolieShopListedStatus): Promise<readonly FolieShopColourView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopColourView[]>(BASE, { params: statusParams(status) }),
    );
  }

  async one(id: string): Promise<FolieShopColourView> {
    return firstValueFrom(this.http.get<FolieShopColourView>(colourPath(id)));
  }

  async declare(name: FolieShopLocalizedInput, hex: string): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, {
        name,
        hex,
      } satisfies DeclareFolieShopColourPayload),
    );
  }

  async rename(id: string, name: FolieShopLocalizedInput): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${colourPath(id)}/name`, {
        name,
      } satisfies RenameFolieShopPayload),
    );
  }

  async changeHex(id: string, hex: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${colourPath(id)}/hex`, {
        hex,
      } satisfies ChangeFolieShopColourHexPayload),
    );
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${colourPath(id)}/archive`, {}));
  }

  async restore(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${colourPath(id)}/restore`, {}));
  }

  /** Supprimer : depuis l'archive seulement. */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${colourPath(id)}/delete`, {}));
  }
}
