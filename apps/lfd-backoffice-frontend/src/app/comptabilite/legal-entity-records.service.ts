import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type { LegalEntityRecordView } from '@lfd/contracts';

import { B2B_API_BASE } from '../api/api-config';

/**
 * **La société seule**, lue chez son propriétaire (`legal-entities`, sous
 * `admin/legal-entities`) : identité, ICS, compte créancier, archivage.
 *
 * L'espace Finance se charge par ici, sans le commerce : une panne de
 * l'application qui vend ne cache pas la fiche de la société. Les réglages
 * du prélèvement et de la facturation restent sur `LegalEntitiesService`
 * (`LegalEntityView`), et les gestes de la fiche aussi — leurs routes sont
 * servies par leurs propriétaires sous l'ancien préfixe.
 */
@Injectable({ providedIn: 'root' })
export class LegalEntityRecordsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${B2B_API_BASE}/admin/legal-entities`;

  async list(): Promise<readonly LegalEntityRecordView[]> {
    return firstValueFrom(this.http.get<readonly LegalEntityRecordView[]>(this.base));
  }

  /** Une fiche ouverte par son URL doit pouvoir répondre « cette entité n'existe pas ». */
  async one(id: string): Promise<LegalEntityRecordView> {
    return firstValueFrom(this.http.get<LegalEntityRecordView>(`${this.base}/${id}`));
  }
}
