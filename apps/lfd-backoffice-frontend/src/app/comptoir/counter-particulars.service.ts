import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';

import type { CreatedIdResponse, CustomerSkuStat } from '@lfd/contracts';
import type {
  AdminOrderEstimateView,
  CounterParticularCard,
  CounterParticularCreatePayload,
  CounterParticularDeliveryView,
  CounterParticularEmailPayload,
  CounterParticularOrderEstimatePayload,
  CounterParticularOrderPayload,
  CounterParticularPastOrderView,
  CounterThirdPartyReferencePayload,
  CounterParticularPlacedOrderResponse,
  CustomerShelfPricesView,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const PARTICULARS = `${B2B_API_BASE}/admin/counter/particulars`;
const PARTICULAR_ORDERS = `${B2B_API_BASE}/admin/counter/particular-orders`;

/**
 * **La commande d'un particulier notée au comptoir**, à régler à la caisse
 * de la boutique (`commande-particulier-reglee-en-boutique.md`, § 3,
 * § 5, § 5 bis) — transport pur, sous la surface du comptoir.
 *
 * Deux routes à elle, distinctes de la saisie pro : la recherche et la
 * création de LA personne, le devis et la passation, puis les deux gestes de
 * la commande non retirée. Chaque écriture porte la clé d'intention de
 * l'écran ; aucun montant n'est calculé ici.
 */
@Injectable({ providedIn: 'root' })
export class CounterParticularsService {
  private readonly http = inject(HttpClient);

  /** Au plus dix fiches, coordonnées masquées ; deux caractères au moins. */
  search(query: string): Promise<readonly CounterParticularCard[]> {
    return firstValueFrom(
      this.http.get<readonly CounterParticularCard[]>(PARTICULARS, { params: { q: query } }),
    );
  }

  /** Une fiche neuve — 409 `account.counter_particular.contact_taken` si le contact est pris. */
  async create(payload: CounterParticularCreatePayload, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<CreatedIdResponse>(PARTICULARS, payload, intentOptions(intentKey)),
    );
    return created.id;
  }

  /**
   * « Ajouter l'e-mail » à une fiche ouverte sans adresse — 409 si une autre
   * fiche la porte, ou si la fiche en a déjà une. `204` : l'appelant relit.
   */
  async addEmail(userId: string, email: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${PARTICULARS}/${encodeURIComponent(userId)}/email`,
        { email } satisfies CounterParticularEmailPayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Le rayon d'un particulier : ses articles, au TTC et aux promotions de son espace. */
  shelfPrices(): Promise<CustomerShelfPricesView> {
    return firstValueFrom(
      this.http.get<CustomerShelfPricesView>(`${PARTICULAR_ORDERS}/shelf-prices`),
    );
  }

  /** Ses dernières commandes, avec leurs lignes, sans ses coordonnées. */
  pastOrders(userId: string): Promise<readonly CounterParticularPastOrderView[]> {
    return firstValueFrom(
      this.http.get<readonly CounterParticularPastOrderView[]>(
        `${PARTICULARS}/${encodeURIComponent(userId)}/orders`,
      ),
    );
  }

  /** Ses articles les plus repris sur douze mois. */
  habits(userId: string): Promise<readonly CustomerSkuStat[]> {
    return firstValueFrom(
      this.http.get<readonly CustomerSkuStat[]>(
        `${PARTICULARS}/${encodeURIComponent(userId)}/skus`,
      ),
    );
  }

  /** L'équipe peut-elle livrer un particulier, et à la tranche ou à l'heure limite. */
  delivery(): Promise<CounterParticularDeliveryView> {
    return firstValueFrom(
      this.http.get<CounterParticularDeliveryView>(`${PARTICULAR_ORDERS}/delivery`),
    );
  }

  /** Le devis : ce que la passation écrirait, au centime. Un flux, pour l'annuler en vol. */
  estimate(payload: CounterParticularOrderEstimatePayload): Observable<AdminOrderEstimateView> {
    return this.http.post<AdminOrderEstimateView>(`${PARTICULAR_ORDERS}/estimate`, payload);
  }

  place(
    payload: CounterParticularOrderPayload,
    intentKey: string,
  ): Promise<CounterParticularPlacedOrderResponse> {
    return firstValueFrom(
      this.http.post<CounterParticularPlacedOrderResponse>(
        PARTICULAR_ORDERS,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** « Le client n'est pas venu » — refusé avant la fin du créneau, avec sa phrase. */
  async declareNoShow(orderId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${PARTICULAR_ORDERS}/${encodeURIComponent(orderId)}/no-show`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Note la référence que l'application tierce donne à la commande, une fois
   * (plan des modes de règlement, § 2). `204` : la fiche se relit ; un refus
   * (`409` déjà notée, `400` vide ou trop longue) porte sa phrase.
   */
  async recordThirdPartyReference(
    orderId: string,
    orderReference: string,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${PARTICULAR_ORDERS}/${encodeURIComponent(orderId)}/third-party-reference`,
        { orderReference } satisfies CounterThirdPartyReferencePayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** « Prévenir le client » : l'e-mail est DEMANDÉ, sous le droit de supervision. */
  async requestNoShowNotice(orderId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${PARTICULAR_ORDERS}/${encodeURIComponent(orderId)}/no-show-notice`,
        {},
        intentOptions(intentKey),
      ),
    );
  }
}
