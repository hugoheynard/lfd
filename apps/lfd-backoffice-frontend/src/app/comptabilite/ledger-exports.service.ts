import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  GenerateLedgerExportPayload,
  LedgerExportCreatedView,
  LedgerExportsView,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const ROUTE = `${B2B_API_BASE}/admin/accounting/ledger-exports`;

/** L'**export comptable** (journal VE3) : générer un fichier, et l'historique. */
@Injectable({ providedIn: 'root' })
export class LedgerExportsService {
  private readonly http = inject(HttpClient);

  /** Ce qui reste à exporter, par société, et les fichiers déjà générés. */
  list(): Promise<LedgerExportsView> {
    return firstValueFrom(this.http.get<LedgerExportsView>(ROUTE));
  }

  /** Génère le fichier des pièces jamais exportées, et rend son identifiant. */
  async generate(payload: GenerateLedgerExportPayload, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<LedgerExportCreatedView>(ROUTE, payload, intentOptions(intentKey)),
    );
    return created.id;
  }

  /** Le fichier gardé. Un refus arrive en `Blob` : le lire avec `blobRefusalMessage`. */
  file(exportId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${ROUTE}/${encodeURIComponent(exportId)}/file`, { responseType: 'blob' }),
    );
  }
}
