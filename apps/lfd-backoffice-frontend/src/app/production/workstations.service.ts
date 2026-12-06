import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { type CreatedIdResponse } from '@lfd/contracts';
import {
  PRODUCTION_GROUPING_SKUS_MAX,
  type DeclareWorkstationPayload,
  type PlaceProductsPayload,
  type ProductionGroupingPayload,
  type ProductionGrouping,
  type ProductionGroupingView,
  type ProductionTrackingLevel,
  type RenameWorkstationPayload,
  type ReorderWorkstationProductsPayload,
  type ReorderWorkstationsPayload,
  type SetFinishingWorkstationPayload,
  type SetWorkstationTrackingLevelPayload,
  type UnplacedProductsOfDayView,
  type WorkstationProductsPayload,
  type WorkstationsPageView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const WORKSTATIONS = `${B2B_API_BASE}/admin/production/workstations`;

/**
 * **Les postes du fournil** (`documentation/fournil/les-postes-du-fournil.md`, § 3.7 à
 * § 3.11) — la page Postes, le rangement servi aux écrans du fournil, et
 * l'alerte du Prod manager.
 *
 * Aucun état : l'écran relit après chaque écriture. Chaque écriture est **par
 * intention** (`Idempotency-Key`) : rejouer un renommage après celui de
 * quelqu'un d'autre le déferait.
 */
@Injectable({ providedIn: 'root' })
export class WorkstationsService {
  private readonly http = inject(HttpClient);

  page(): Promise<WorkstationsPageView> {
    return firstValueFrom(this.http.get<WorkstationsPageView>(WORKSTATIONS));
  }

  async declare(name: string, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<CreatedIdResponse>(
        WORKSTATIONS,
        { name } satisfies DeclareWorkstationPayload,
        intentOptions(intentKey),
      ),
    );
    return created.id;
  }

  async rename(id: string, name: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${WORKSTATIONS}/${encodeURIComponent(id)}/name`,
        { name } satisfies RenameWorkstationPayload,
        intentOptions(intentKey),
      ),
    );
  }

  async reorder(ids: readonly string[], intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${WORKSTATIONS}/order`,
        { ids: [...ids] } satisfies ReorderWorkstationsPayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** La pile d'un poste : exactement ses produits, du haut vers le bas. */
  async reorderProducts(id: string, skus: readonly string[], intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${WORKSTATIONS}/${encodeURIComponent(id)}/products/order`,
        { skus: [...skus] } satisfies ReorderWorkstationProductsPayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Le niveau de suivi propre au poste ; `null` : il suit le fournil. */
  async setTrackingLevel(
    id: string,
    trackingLevel: ProductionTrackingLevel | null,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${WORKSTATIONS}/${encodeURIComponent(id)}/tracking-level`,
        { trackingLevel } satisfies SetWorkstationTrackingLevelPayload,
        intentOptions(intentKey),
      ),
    );
  }

  async archive(id: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${WORKSTATIONS}/${encodeURIComponent(id)}/archive`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  async place(payload: PlaceProductsPayload, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${WORKSTATIONS}/placements`, payload, intentOptions(intentKey)),
    );
  }

  /** Ce poste de plus pour ces produits : le premier poste d'un produit le finit. */
  async addToProducts(
    id: string,
    productSkus: readonly string[],
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${WORKSTATIONS}/${encodeURIComponent(id)}/products`,
        { productSkus: [...productSkus] } satisfies WorkstationProductsPayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Ce poste quitte ces produits ; refusé pour celui qui finit tant qu'il en reste d'autres. */
  async removeFromProducts(
    id: string,
    productSkus: readonly string[],
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${WORKSTATIONS}/${encodeURIComponent(id)}/products/removal`,
        { productSkus: [...productSkus] } satisfies WorkstationProductsPayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Ce poste finit désormais ce produit : il doit déjà en être un poste. */
  async setFinishing(id: string, productSku: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${WORKSTATIONS}/${encodeURIComponent(id)}/finishing`,
        { productSku } satisfies SetFinishingWorkstationPayload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Le rangement de ces SKU selon le réglage du fournil (§ 3.7) — une LECTURE
   * en `POST`. Au-delà de la borne du serveur, la liste est coupée : c'est le
   * signe que le catalogue a changé d'échelle, et les SKU coupés retombent
   * dans le repli de l'écran.
   */
  grouping(skus: readonly string[]): Promise<ProductionGroupingView> {
    const distinct = [...new Set(skus)].slice(0, PRODUCTION_GROUPING_SKUS_MAX);
    return firstValueFrom(
      this.http.post<ProductionGroupingView>(`${WORKSTATIONS}/grouping`, {
        skus: distinct,
      } satisfies ProductionGroupingPayload),
    );
  }

  /** Les produits du jour sans poste — l'alerte du Prod manager (§ 3.10). */
  unplaced(date: string): Promise<UnplacedProductsOfDayView> {
    return firstValueFrom(
      this.http.get<UnplacedProductsOfDayView>(`${WORKSTATIONS}/unplaced`, {
        params: { date },
      }),
    );
  }

  /** Le dossier de prod simulé : rangé dans ce mode, sous-catégories affichées ou non (§ 3.11). */
  simulationPdf(mode: ProductionGrouping, showSubcategories: boolean): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${B2B_API_BASE}/admin/production/simulation.pdf`, {
        params: { mode, showSubcategories: String(showSubcategories) },
        responseType: 'blob',
      }),
    );
  }
}
