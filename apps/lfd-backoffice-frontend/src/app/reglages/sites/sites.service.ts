import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  CreatedPickupResponse,
  PickupAddressPayload,
  PickupAddressUpdatePayload,
  PublicPickupSchedulePayload,
  PublicPickupScheduleView,
} from '@lfd/contracts';
import type {
  SiteColorsPayload,
  SiteRolesPayload,
  SiteTableCountPayload,
  SiteTablesView,
  SiteView,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

const SITES = `${B2B_API_BASE}/admin/sites`;

/**
 * **Réglages › Sites** — l'API de l'écran, sous `lfc_site_settings` (doc
 * `documentation/sites/sites.md`,
 * §4, lot S1).
 *
 * Seul l'écran des sites passe par ici. Le comptoir, la saisie de commande et
 * la fiche client lisent `GET /admin/pickup-addresses` par
 * `PickupAddressesService` (depuis le 2026-10-15 : la route publique ne sert
 * plus que les points des particuliers) : mettre cette surface sous un droit
 * neuf ne leur coupe rien.
 *
 * Rôles et couleurs s'enregistrent chacun EN BLOC (`PUT`) : leur cohérence se
 * juge sur l'ensemble, côté serveur, qui reste l'autorité.
 */
@Injectable({ providedIn: 'root' })
export class SitesService {
  private readonly http = inject(HttpClient);

  /** Tous les sites — les actifs par ancienneté, les archivés à la fin. */
  list(): Promise<readonly SiteView[]> {
    return firstValueFrom(this.http.get<readonly SiteView[]>(SITES));
  }

  get(id: string): Promise<SiteView> {
    return firstValueFrom(this.http.get<SiteView>(`${SITES}/${encodeURIComponent(id)}`));
  }

  /** Crée un site, une fois par intention (`Idempotency-Key`). */
  create(payload: PickupAddressPayload, intentKey: string): Promise<CreatedPickupResponse> {
    return firstValueFrom(
      this.http.post<CreatedPickupResponse>(SITES, payload, intentOptions(intentKey)),
    );
  }

  /** Le lieu : adresse, heures pros, réduction, GPS. */
  async update(id: string, payload: PickupAddressUpdatePayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${SITES}/${encodeURIComponent(id)}`, payload));
  }

  async setRoles(id: string, payload: SiteRolesPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${SITES}/${encodeURIComponent(id)}/roles`, payload));
  }

  async setColors(id: string, payload: SiteColorsPayload): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${SITES}/${encodeURIComponent(id)}/couleurs`, payload),
    );
  }

  /** Archiver : il n'y a pas de suppression. Le serveur refuse celui qui expédie. */
  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${SITES}/${encodeURIComponent(id)}/archive`, null));
  }

  /** La grille de tables d'un site « Sur place », avec l'adresse de chaque QR. */
  tables(id: string): Promise<SiteTablesView> {
    return firstValueFrom(
      this.http.get<SiteTablesView>(`${SITES}/${encodeURIComponent(id)}/tables`),
    );
  }

  /** Le nombre de tables : le serveur en ajoute ou en retire en fin de grille. */
  async setTableCount(id: string, count: number): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${SITES}/${encodeURIComponent(id)}/tables`, {
        count,
      } satisfies SiteTableCountPayload),
    );
  }

  /**
   * (Re)génère le QR d'une table : l'ancien code imprimé ne vaut plus. Une fois
   * par intention : un double clic ne tire pas deux QR.
   */
  async generateTableQr(id: string, tableNumber: number, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${SITES}/${encodeURIComponent(id)}/tables/${tableNumber}/qr`,
        null,
        intentOptions(intentKey),
      ),
    );
  }

  async removeTableQr(id: string, tableNumber: number): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${SITES}/${encodeURIComponent(id)}/tables/${tableNumber}/qr`),
    );
  }

  /** L'horaire PUBLIC du site : plages de créneaux et fermetures. */
  publicSchedule(id: string): Promise<PublicPickupScheduleView> {
    return firstValueFrom(
      this.http.get<PublicPickupScheduleView>(
        `${SITES}/${encodeURIComponent(id)}/creneaux-publics`,
      ),
    );
  }

  /** En bloc : le refus de chevauchement se juge sur l'ensemble des plages. */
  async savePublicSchedule(id: string, payload: PublicPickupSchedulePayload): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${SITES}/${encodeURIComponent(id)}/creneaux-publics`, payload),
    );
  }
}
