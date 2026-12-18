import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ThirdPartyAppCreatedView,
  ThirdPartyAppNamePayload,
  ThirdPartyAppView,
  ThirdPartyAppsView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

const APPS = `${B2B_API_BASE}/admin/third-party-apps`;

/**
 * **La liste des applications tierces** — Réglages › Commandes › Applications
 * tierces, et ce que la saisie du comptoir propose
 * (`commande-particulier-reglee-en-boutique.md`, § 8.2). Transport pur.
 *
 * Une application ne s'efface pas : elle s'archive et se désarchive. Chaque
 * écriture porte la clé d'intention de l'écran ; un nom déjà pris (archivées
 * comprises) revient en 409 avec sa phrase.
 */
@Injectable({ providedIn: 'root' })
export class ThirdPartyAppsService {
  private readonly http = inject(HttpClient);

  /** Par nom ; `withArchived` : les archivées aussi. */
  async list(withArchived = false): Promise<readonly ThirdPartyAppView[]> {
    const view = await firstValueFrom(
      this.http.get<ThirdPartyAppsView>(APPS, {
        params: withArchived ? { archived: 'true' } : {},
      }),
    );
    return view.apps;
  }

  async create(name: string, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<ThirdPartyAppCreatedView>(
        APPS,
        { name } satisfies ThirdPartyAppNamePayload,
        intentOptions(intentKey),
      ),
    );
    return created.id;
  }

  async rename(appId: string, name: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${APPS}/${encodeURIComponent(appId)}`,
        { name } satisfies ThirdPartyAppNamePayload,
        intentOptions(intentKey),
      ),
    );
  }

  async archive(appId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${APPS}/${encodeURIComponent(appId)}/archive`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  async unarchive(appId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${APPS}/${encodeURIComponent(appId)}/unarchive`,
        {},
        intentOptions(intentKey),
      ),
    );
  }
}
