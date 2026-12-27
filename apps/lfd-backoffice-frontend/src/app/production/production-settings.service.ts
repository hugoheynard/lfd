import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreatedIdResponse } from '@lfd/contracts';
import type {
  DossierRecipientPayload,
  DossierRecipientView,
  DossierStaffCandidateView,
  ProductionClosedDayPayload,
  ProductionDisplayPayload,
  ProductionDossierCopiesPayload,
  ProductionPlanArrestPayload,
  ProductionSettingsView,
  ProductionTrackingPayload,
  ProductionTrackingView,
  ProductionTranchesPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const SETTINGS = `${B2B_API_BASE}/admin/production/settings`;
const RECIPIENTS = `${SETTINGS}/dossier-recipients`;

/**
 * **Les réglages du fournil** — qui arrête le plan et les jours fermés
 * (`documentation/fournil/arret-du-plan.md`), sous `production_settings`.
 * L'heure d'arrêt, elle, suit l'heure limite générale : elle se lit ici, et se
 * règle dans Réglages › Commandes.
 *
 * Aucun état : l'écran relit après chaque écriture. Les refus remontent tels
 * quels.
 */
@Injectable({ providedIn: 'root' })
export class ProductionSettingsService {
  private readonly http = inject(HttpClient);

  settings(): Promise<ProductionSettingsView> {
    return firstValueFrom(this.http.get<ProductionSettingsView>(SETTINGS));
  }

  /** Le niveau de suivi du fournil, sa marge et sa mise en service (`fournil/les-niveaux-de-suivi.md`). */
  tracking(): Promise<ProductionTrackingView> {
    return firstValueFrom(this.http.get<ProductionTrackingView>(`${SETTINGS}/tracking`));
  }

  /** Pose le niveau du fournil et sa marge ; par intention. */
  async saveTracking(payload: ProductionTrackingPayload, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${SETTINGS}/tracking`, payload, intentOptions(intentKey)),
    );
  }

  /** Qui arrête le plan : seul à l'heure limite, ou une personne avec un secours. */
  async savePlanArrest(payload: ProductionPlanArrestPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${SETTINGS}/plan-arrest`, payload));
  }

  async addClosedDay(date: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${SETTINGS}/closed-days`, {
        date,
      } satisfies ProductionClosedDayPayload),
    );
  }

  async removeClosedDay(date: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${SETTINGS}/closed-days/${encodeURIComponent(date)}`),
    );
  }

  /** Les tranches de production (plan `fournil/le-previsionnel.md`, T1). */
  async saveTranches(payload: ProductionTranchesPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${SETTINGS}/tranches`, payload));
  }

  /** Le rangement du fournil et le contenu du dossier ; un champ facultatif absent ne change pas. */
  async saveDisplay(payload: ProductionDisplayPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${SETTINGS}/display`, payload));
  }

  /** Les exemplaires du dossier du jour, réglés pour la maison. */
  async saveDossierCopies(payload: ProductionDossierCopiesPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${SETTINGS}/dossier-copies`, payload));
  }

  /** Les destinataires du dossier du jour (plan `dossier-prod-du-jour.md`, lot E2). */
  dossierRecipients(): Promise<DossierRecipientView[]> {
    return firstValueFrom(this.http.get<DossierRecipientView[]>(RECIPIENTS));
  }

  dossierStaffCandidates(): Promise<DossierStaffCandidateView[]> {
    return firstValueFrom(
      this.http.get<DossierStaffCandidateView[]>(`${RECIPIENTS}/staff-candidates`),
    );
  }

  async addDossierRecipient(payload: DossierRecipientPayload): Promise<void> {
    await firstValueFrom(this.http.post<CreatedIdResponse>(RECIPIENTS, payload));
  }

  async removeDossierRecipient(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${RECIPIENTS}/${encodeURIComponent(id)}`));
  }
}
