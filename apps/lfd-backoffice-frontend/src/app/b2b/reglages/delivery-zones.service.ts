import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  AdminDeliveryZoneListView,
  AudienceDeliveryZoneView,
  CreatedDeliveryZoneResponse,
  DeliveryPricingPatch,
  DeliveryPricingView,
  CustomerAudience,
  DeliveryDayWindowsView,
  DeliveryZoneWindowsPayload,
  DeliveryZoneWindowsView,
  DeliveryZonePayload,
  DeliveryZoneView,
  PostalCodeWindowSourceView,
  UncoveredPostalCodeView,
} from '@lfd/contracts';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

/**
 * Zones de livraison (code postal → frais). **Lecture** publique (le checkout
 * client en a besoin) ; **écriture** staff (token audience admin). Code postal
 * unique, tenu côté backend.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryZonesService {
  private readonly http = inject(HttpClient);

  /**
   * Liste les zones (par code postal). Route publique. Pour les écrans qui
   * ne lisent que les préfixes et les libellés : le frais servi sans
   * audience est celui des particuliers.
   */
  list(): Promise<readonly DeliveryZoneView[]> {
    return firstValueFrom(
      this.http.get<readonly DeliveryZoneView[]>(`${B2B_API_BASE}/delivery-zones`),
    );
  }

  /**
   * Les fenêtres du jour de la zone qui dessert `postalCode` — la route
   * publique que la boutique lit, et que la passation suit pour juger.
   *
   * @param day le jour livré, `YYYY-MM-DD`.
   */
  dayWindows(postalCode: string, day: string): Promise<DeliveryDayWindowsView> {
    return firstValueFrom(
      this.http.get<DeliveryDayWindowsView>(`${B2B_API_BASE}/delivery-zones/windows`, {
        params: { postalCode, day },
      }),
    );
  }

  /**
   * Les zones avec le frais RÉSOLU pour `audience` (plan
   * `frais-et-livraison-offerte.md`) — celui que le devis facture. La saisie
   * de commande passe la clientèle du client pour qui l'on commande.
   */
  listFor(audience: CustomerAudience): Promise<readonly AudienceDeliveryZoneView[]> {
    return firstValueFrom(
      this.http.get<readonly AudienceDeliveryZoneView[]>(
        `${B2B_API_BASE}/delivery-zones?audience=${audience}`,
      ),
    );
  }

  /**
   * Les zones AVEC leurs remplacements par audience (staff, plan
   * `frais-et-livraison-offerte.md`) — ce que la route publique ne sert pas.
   */
  listAdmin(): Promise<readonly AdminDeliveryZoneListView[]> {
    return firstValueFrom(
      this.http.get<readonly AdminDeliveryZoneListView[]>(`${B2B_API_BASE}/admin/delivery-zones`),
    );
  }

  /** Le réglage global de livraison par audience (staff, 0b). */
  pricing(): Promise<DeliveryPricingView> {
    return firstValueFrom(
      this.http.get<DeliveryPricingView>(`${B2B_API_BASE}/admin/delivery-pricing`),
    );
  }

  /** Change le réglage global : seules les valeurs présentes changent. Répond `204`. */
  async updatePricing(patch: DeliveryPricingPatch): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${B2B_API_BASE}/admin/delivery-pricing`, patch));
  }

  /** Les codes postaux d'adresses de livraison qu'aucune zone ne couvre (staff). */
  uncoveredPostalCodes(): Promise<readonly UncoveredPostalCodeView[]> {
    return firstValueFrom(
      this.http.get<readonly UncoveredPostalCodeView[]>(
        `${B2B_API_BASE}/admin/delivery-zones/uncovered-postal-codes`,
      ),
    );
  }

  /** Crée une zone (staff), une fois par intention (`Idempotency-Key`). */
  async create(
    payload: DeliveryZonePayload,
    intentKey: string,
  ): Promise<CreatedDeliveryZoneResponse> {
    return firstValueFrom(
      this.http.post<CreatedDeliveryZoneResponse>(
        `${B2B_API_BASE}/admin/delivery-zones`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Édite une zone (staff). */
  async update(id: string, payload: DeliveryZonePayload): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${B2B_API_BASE}/admin/delivery-zones/${id}`, payload),
    );
  }

  /** Supprime une zone (staff). */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${B2B_API_BASE}/admin/delivery-zones/${id}`));
  }

  /** La grille de fenêtres d'une zone (staff, `delivery_fee`) : sa source et ses règles. */
  windows(id: string): Promise<DeliveryZoneWindowsView> {
    return firstValueFrom(
      this.http.get<DeliveryZoneWindowsView>(`${B2B_API_BASE}/admin/delivery-zones/${id}/windows`),
    );
  }

  /**
   * Enregistre la grille **en bloc** (source et toutes les règles). La route
   * est `@Idempotent` : rejouée, elle retrouve la même grille et n'écrit rien —
   * aucune clé d'intention à porter. Répond `204`.
   */
  async saveWindows(id: string, payload: DeliveryZoneWindowsPayload): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${B2B_API_BASE}/admin/delivery-zones/${id}/windows`, payload),
    );
  }

  /**
   * La source des fenêtres de la zone de chaque code postal, en un appel
   * (staff, `delivery_fee:read` ou `b2b_companies:read`) : la zone s'y résout
   * au serveur par la règle des frais — la même lecture que la passation.
   */
  windowSources(postalCodes: readonly string[]): Promise<readonly PostalCodeWindowSourceView[]> {
    return firstValueFrom(
      this.http.get<readonly PostalCodeWindowSourceView[]>(
        `${B2B_API_BASE}/admin/delivery-zones/window-sources`,
        { params: { postalCodes: postalCodes.join(',') } },
      ),
    );
  }
}
