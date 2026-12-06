import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type { HandoverQueueView, ProductionPackingView } from '@lfd/contracts';
import type {
  CustomerNudgesView,
  DayStockOverviewView,
  DaySupervisionView,
  ProductionProblemsView,
  ProductionWorksheetView,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

/**
 * **Les quatre lectures de la Supervision du jour**, toutes sous
 * `b2b_supervision:read` (`documentation/supervision/architecture-supervision-du-jour.md`, §3).
 *
 * Chacune rejoue au serveur la query du poste qui opère — fiche d'atelier,
 * colisage, file de retrait — et rend donc EXACTEMENT son contrat : l'écran
 * lit les mêmes types que les postes, sans en dériver un second. Ce qui change,
 * c'est la porte : `admin/supervision/*` ne demande pas `b2b_orders`, qui
 * ouvrirait les postes en écriture.
 *
 * Aucun état : la page relit périodiquement, et les règles de retard vivent
 * au serveur — les rejouer ici ferait deux vérités sur ce qui est « en retard ».
 */
@Injectable({ providedIn: 'root' })
export class SupervisionService {
  private readonly http = inject(HttpClient);

  /**
   * Les retards d'une date de service. **Sans date**, le serveur rend le jour
   * courant de SON horloge : c'est ainsi que l'écran apprend quel jour il
   * supervise — l'horloge du poste n'est pas une autorité (plan §5).
   */
  async day(date?: string): Promise<DaySupervisionView> {
    const query = date === undefined ? '' : `?date=${encodeURIComponent(date)}`;
    return firstValueFrom(
      this.http.get<DaySupervisionView>(`${B2B_API_BASE}/admin/supervision/day${query}`),
    );
  }

  /** La fiche d'atelier du jour, par rayon — le même contrat que `production/worksheet`. */
  async preparation(date: string): Promise<ProductionWorksheetView> {
    return firstValueFrom(
      this.http.get<ProductionWorksheetView>(
        `${B2B_API_BASE}/admin/supervision/preparation?date=${encodeURIComponent(date)}`,
      ),
    );
  }

  /**
   * Les bacs du jour — le board du colisage, celui que lit le poste, ouvert
   * aussi à `b2b_supervision:read` (plan du colisage, §17.6).
   */
  async packing(date: string): Promise<ProductionPackingView> {
    return firstValueFrom(
      this.http.get<ProductionPackingView>(
        `${B2B_API_BASE}/admin/packing/${encodeURIComponent(date)}/board`,
      ),
    );
  }

  /** La file de retrait du jour — le même contrat que `handover/file`. */
  async handover(day: string): Promise<HandoverQueueView> {
    return firstValueFrom(
      this.http.get<HandoverQueueView>(
        `${B2B_API_BASE}/admin/supervision/handover?jour=${encodeURIComponent(day)}`,
      ),
    );
  }

  /**
   * Les relances d'un retrait en retard (2026-10-25) : leurs délais, et qui a
   * déjà fait quoi — de quoi choisir le bouton et dire la trace.
   */
  async customerNudges(date: string): Promise<CustomerNudgesView> {
    return firstValueFrom(
      this.http.get<CustomerNudgesView>(
        `${B2B_API_BASE}/admin/supervision/customer-nudges?date=${encodeURIComponent(date)}`,
      ),
    );
  }

  /** L'onglet Stock (lot S1) : par point, ses réassorts et ses produits du jour. */
  async stock(date: string): Promise<DayStockOverviewView> {
    return firstValueFrom(
      this.http.get<DayStockOverviewView>(
        `${B2B_API_BASE}/admin/supervision/stock/${encodeURIComponent(date)}`,
      ),
    );
  }

  /** Les problèmes ouverts du fournil ce jour-là (`fournil/les-niveaux-de-suivi.md`). */
  async productionProblems(date: string): Promise<ProductionProblemsView> {
    return firstValueFrom(
      this.http.get<ProductionProblemsView>(
        `${B2B_API_BASE}/admin/supervision/production-problems?date=${encodeURIComponent(date)}`,
      ),
    );
  }

  /** « Marquer traité » : le problème quitte le rouge, son plafond reste. Par intention. */
  async resolveProductionProblem(id: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${B2B_API_BASE}/admin/supervision/production-problems/${encodeURIComponent(id)}/resolve`,
        {},
        intentOptions(intentKey),
      ),
    );
  }
}
