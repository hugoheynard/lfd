import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DeclareFolieShopCategoryPayload,
  FolieShopCategoryNode,
  FolieShopCategoryTemplate,
  FolieShopCategoryView,
  FolieShopListedStatus,
  FolieShopLocalizedInput,
  SetFolieShopCategorySeoPayload,
  ChangeFolieShopCategoryTemplatePayload,
  ChangeFolieShopSlugPayload,
  FolieShopCreatedView,
  MoveFolieShopCategoryPayload,
  RenameFolieShopPayload,
  SetFolieShopCategoryRankPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from './folie-shop-api';
import { statusParams } from './reference-status';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/categories`;

function categoryPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

/**
 * **Les catégories de la Folie Shop** — `/folie-shop/admin/categories`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.3, § 5.9). La liste rend
 * l'ARBRE d'un onglet, en un appel ; la déclaration porte une clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class CategoriesService {
  private readonly http = inject(HttpClient);

  async tree(status: FolieShopListedStatus): Promise<readonly FolieShopCategoryNode[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopCategoryNode[]>(BASE, { params: statusParams(status) }),
    );
  }

  async one(id: string): Promise<FolieShopCategoryView> {
    return firstValueFrom(this.http.get<FolieShopCategoryView>(categoryPath(id)));
  }

  async declare(
    payload: DeclareFolieShopCategoryPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }

  async rename(id: string, name: FolieShopLocalizedInput): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${categoryPath(id)}/name`, {
        name,
      } satisfies RenameFolieShopPayload),
    );
  }

  async changeTemplate(id: string, template: FolieShopCategoryTemplate): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${categoryPath(id)}/template`, {
        template,
      } satisfies ChangeFolieShopCategoryTemplatePayload),
    );
  }

  /** `null` range la catégorie à la racine. */
  async move(id: string, parentId: string | null): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${categoryPath(id)}/parent`, {
        parentId,
      } satisfies MoveFolieShopCategoryPayload),
    );
  }

  async setRank(id: string, rank: number): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${categoryPath(id)}/rank`, {
        rank,
      } satisfies SetFolieShopCategoryRankPayload),
    );
  }

  /** L'ancienne adresse reste dans l'historique et redirige vers la nouvelle. */
  async changeSlug(id: string, slug: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${categoryPath(id)}/slug`, {
        slug,
      } satisfies ChangeFolieShopSlugPayload),
    );
  }

  async setSeo(id: string, payload: SetFolieShopCategorySeoPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${categoryPath(id)}/seo`, payload));
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${categoryPath(id)}/archive`, {}));
  }

  async restore(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${categoryPath(id)}/restore`, {}));
  }

  /** Supprimer : depuis l'archive seulement. */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${categoryPath(id)}/delete`, {}));
  }
}
