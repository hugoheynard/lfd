import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AddFolieShopCollectionProductPayload,
  ChangeFolieShopSlugPayload,
  DeclareFolieShopCollectionPayload,
  FolieShopCollectionSummaryView,
  FolieShopCollectionView,
  FolieShopCreatedView,
  FolieShopListedStatus,
  FolieShopLocalizedInput,
  RenameFolieShopPayload,
  ReorderFolieShopCollectionProductsPayload,
  ScheduleFolieShopCollectionPayload,
  SetFolieShopCollectionCoverPayload,
  SetFolieShopCollectionSeoPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from './folie-shop-api';
import { statusParams } from './reference-status';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/collections`;

function collectionPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

/**
 * **Les collections de la Folie Shop** — `/folie-shop/admin/collections`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.11). La collection se lit
 * en un appel, ses produits dans l'ordre compris ; la déclaration porte une
 * clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class CollectionsService {
  private readonly http = inject(HttpClient);

  async list(status: FolieShopListedStatus): Promise<readonly FolieShopCollectionSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopCollectionSummaryView[]>(BASE, {
        params: statusParams(status),
      }),
    );
  }

  async one(id: string): Promise<FolieShopCollectionView> {
    return firstValueFrom(this.http.get<FolieShopCollectionView>(collectionPath(id)));
  }

  async declare(
    payload: DeclareFolieShopCollectionPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }

  async rename(id: string, name: FolieShopLocalizedInput): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${collectionPath(id)}/name`, {
        name,
      } satisfies RenameFolieShopPayload),
    );
  }

  async changeSlug(id: string, slug: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${collectionPath(id)}/slug`, {
        slug,
      } satisfies ChangeFolieShopSlugPayload),
    );
  }

  async schedule(id: string, payload: ScheduleFolieShopCollectionPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${collectionPath(id)}/schedule`, payload));
  }

  async setCover(id: string, url: string | null): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${collectionPath(id)}/cover`, {
        url,
      } satisfies SetFolieShopCollectionCoverPayload),
    );
  }

  async setSeo(id: string, payload: SetFolieShopCollectionSeoPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${collectionPath(id)}/seo`, payload));
  }

  /** En dernier : la place se règle ensuite par l'ordre. */
  async addProduct(id: string, productId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${collectionPath(id)}/products`, {
        productId,
      } satisfies AddFolieShopCollectionProductPayload),
    );
  }

  async removeProduct(id: string, productId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${collectionPath(id)}/products/${segment(productId)}/remove`, {}),
    );
  }

  /** La permutation ENTIÈRE : le domaine refuse une liste incomplète. */
  async reorder(id: string, productIds: readonly string[]): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${collectionPath(id)}/products/order`, {
        productIds,
      } satisfies ReorderFolieShopCollectionProductsPayload),
    );
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${collectionPath(id)}/archive`, {}));
  }

  async restore(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${collectionPath(id)}/restore`, {}));
  }

  /** Supprimer : depuis l'archive seulement. */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${collectionPath(id)}/delete`, {}));
  }
}
