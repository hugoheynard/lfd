import { HttpClient } from '@angular/common/http';
import { intentOptions } from '../../shared/gesture-intents';
import { inject, Injectable } from '@angular/core';
import type {
  AddSiteResupplyLinePayload,
  AppliedResupplyTemplateResponse,
  CorrectSiteResupplyLinePayload,
  NameSiteResupplyPayload,
  SeenSiteResupplyVersionPayload,
  ApplyResupplyTemplatePayload,
  PlacedSiteResupplyResponse,
  ResupplyTarget,
  SendSiteResupplyPayload,
  SiteResuppliesView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

/**
 * **Commander un réassort** — `/admin/site-resupplies/sites/:siteId`, sous
 * le droit du comptoir (`handover_counter`), lots R1 et R1c du plan
 * `reassort-boutiques/README.md`. Depuis R1c, le comptoir
 * remplit la demande en cours de chaque visée (ajouter, corriger, retirer,
 * envoyer). L'écran relit la liste après chaque geste. Le geste d'un seul
 * tenant du fournil (`place`) est retiré au lot R1d : il envoyait la
 * demande du comptoir ; le fournil envoie les siens à part.
 */
@Injectable({ providedIn: 'root' })
export class SiteResuppliesService {
  private readonly http = inject(HttpClient);

  list(siteId: string): Promise<SiteResuppliesView> {
    return firstValueFrom(this.http.get<SiteResuppliesView>(this.site(siteId)));
  }

  /**
   * Ajoute à la demande en cours de la visée ; un article présent voit sa
   * quantité s'additionner. `intentKey` : une clé par geste voulu — la même
   * requête renvoyée n'additionne pas deux fois.
   */
  addLine(
    siteId: string,
    target: ResupplyTarget,
    sku: string,
    quantity: number,
    intentKey: string,
  ): Promise<PlacedSiteResupplyResponse> {
    return firstValueFrom(
      this.http.post<PlacedSiteResupplyResponse>(
        `${this.site(siteId)}/drafts/${target}/lines`,
        { sku, quantity } satisfies AddSiteResupplyLinePayload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Applique un modèle à la demande en cours de la visée (plan
   * `commander.md § 6`, § 4) : `replace` pose le modèle, `add`
   * additionne. `intentKey` est la clé du geste : la même requête renvoyée
   * rend la même réponse sans appliquer deux fois.
   */
  applyTemplate(
    siteId: string,
    target: ResupplyTarget,
    payload: ApplyResupplyTemplatePayload,
    intentKey: string,
  ): Promise<AppliedResupplyTemplateResponse> {
    return firstValueFrom(
      this.http.post<AppliedResupplyTemplateResponse>(
        `${this.site(siteId)}/drafts/${target}/apply-template`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Nomme la demande en cours de la visée, ouverte au besoin (R1g) ; vide ou
   * `null` retire le nom. Le serveur rogne et borne.
   */
  name(
    siteId: string,
    target: ResupplyTarget,
    name: string | null,
  ): Promise<PlacedSiteResupplyResponse> {
    return firstValueFrom(
      this.http.put<PlacedSiteResupplyResponse>(`${this.site(siteId)}/drafts/${target}/name`, {
        name,
      } satisfies NameSiteResupplyPayload),
    );
  }

  correctLine(
    siteId: string,
    resupplyId: string,
    sku: string,
    quantity: number,
    version: number,
  ): Promise<void> {
    return firstValueFrom(
      this.http.patch<void>(
        `${this.resupply(siteId, resupplyId)}/lines/${encodeURIComponent(sku)}`,
        {
          quantity,
          version,
        } satisfies CorrectSiteResupplyLinePayload,
      ),
    );
  }

  withdrawLine(siteId: string, resupplyId: string, sku: string, version: number): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(
        `${this.resupply(siteId, resupplyId)}/lines/${encodeURIComponent(sku)}/withdraw`,
        { version } satisfies SeenSiteResupplyVersionPayload,
      ),
    );
  }

  /**
   * « Envoyer le réassort » : la demande en cours part au fournil, avec son
   * heure d'arrivée (`HH:MM`) pour une demande « pour demain ». Absente (un
   * « au plus tôt ») : le corps n'en porte pas.
   */
  send(siteId: string, resupplyId: string, version: number, arrivalBy?: string): Promise<void> {
    const body: SendSiteResupplyPayload =
      arrivalBy === undefined ? { version } : { version, arrivalBy };
    return firstValueFrom(this.http.post<void>(`${this.resupply(siteId, resupplyId)}/send`, body));
  }

  cancel(siteId: string, resupplyId: string): Promise<void> {
    return firstValueFrom(this.http.post<void>(`${this.resupply(siteId, resupplyId)}/cancel`, {}));
  }

  private site(siteId: string): string {
    return `${B2B_API_BASE}/admin/site-resupplies/sites/${encodeURIComponent(siteId)}`;
  }

  private resupply(siteId: string, resupplyId: string): string {
    return `${this.site(siteId)}/${encodeURIComponent(resupplyId)}`;
  }
}
