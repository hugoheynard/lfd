import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AddFolieShopSizePayload,
  DeclareFolieShopSizeChartPayload,
  FolieShopListedStatus,
  FolieShopLocalizedInput,
  FolieShopMeasurementInput,
  FolieShopSizeChartView,
  FolieShopCreatedView,
  RenameFolieShopPayload,
  ReorderFolieShopSizesPayload,
  SetFolieShopMeasurementsPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from './folie-shop-api';
import { statusParams } from './reference-status';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/size-charts`;

function chartPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

function sizePath(id: string, code: string): string {
  return `${chartPath(id)}/sizes/${segment(code)}`;
}

/**
 * **Les grilles de tailles de la Folie Shop** — `/folie-shop/admin/size-charts`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.1), sous le droit
 * `folie_shop_catalogue`. Seule la déclaration porte une clé d'intention :
 * les autres gestes posent une valeur ou un état, et se rejouent sans effet.
 */
@Injectable({ providedIn: 'root' })
export class SizeChartsService {
  private readonly http = inject(HttpClient);

  async list(status: FolieShopListedStatus): Promise<readonly FolieShopSizeChartView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopSizeChartView[]>(BASE, { params: statusParams(status) }),
    );
  }

  async one(id: string): Promise<FolieShopSizeChartView> {
    return firstValueFrom(this.http.get<FolieShopSizeChartView>(chartPath(id)));
  }

  async declare(
    payload: DeclareFolieShopSizeChartPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }

  async rename(id: string, name: FolieShopLocalizedInput): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${chartPath(id)}/name`, {
        name,
      } satisfies RenameFolieShopPayload),
    );
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${chartPath(id)}/archive`, {}));
  }

  async restore(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${chartPath(id)}/restore`, {}));
  }

  /** Supprimer : depuis l'archive seulement ; la grille sort de tous les écrans. */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${chartPath(id)}/delete`, {}));
  }

  async addSize(id: string, payload: AddFolieShopSizePayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${chartPath(id)}/sizes`, payload));
  }

  /** Range TOUTES les tailles, retirées comprises : une permutation exacte. */
  async reorder(id: string, codes: readonly string[]): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${chartPath(id)}/sizes/order`, {
        codes,
      } satisfies ReorderFolieShopSizesPayload),
    );
  }

  async retireSize(id: string, code: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${sizePath(id, code)}/retire`, {}));
  }

  async restoreSize(id: string, code: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${sizePath(id, code)}/restore`, {}));
  }

  /** La liste entière remplace le guide des mesures de la taille. */
  async setMeasurements(
    id: string,
    code: string,
    measurements: readonly FolieShopMeasurementInput[],
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${sizePath(id, code)}/measurements`, {
        measurements,
      } satisfies SetFolieShopMeasurementsPayload),
    );
  }
}
