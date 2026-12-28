import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  EVENT_FUNCTION_SHEET_DAY_FIELD,
  EVENT_FUNCTION_SHEET_FIELD,
  type CreateEventPayload,
  type EventCreated,
  type EventDetailView,
  type EventOrderCreated,
  type EventOrderPayload,
  type EventPurchaseOrderIssued,
  type EventSummaryView,
  type FunctionSheetUploaded,
  type IssueEventPurchaseOrderPayload,
  type ReviseEventPayload,
  type SetEventContactPayload,
  type SetEventOrderLinesPayload,
  type SetEventOrderTermsPayload,
  type SetEventQuotePayload,
  type SetFunctionSheetDayPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const EVENTS_BASE = `${B2B_API_BASE}/admin/events`;

function eventPath(eventId: string): string {
  return `${EVENTS_BASE}/${encodeURIComponent(eventId)}`;
}

function sheetPath(eventId: string, sheetId: string): string {
  return `${eventPath(eventId)}/function-sheets/${encodeURIComponent(sheetId)}`;
}

function orderPath(eventId: string, orderId: string): string {
  return `${eventPath(eventId)}/orders/${encodeURIComponent(orderId)}`;
}

function purchaseOrderPath(eventId: string, purchaseOrderId: string): string {
  return `${eventPath(eventId)}/purchase-orders/${encodeURIComponent(purchaseOrderId)}`;
}

/**
 * **Les événements et leurs fiches de fonction** — les routes `/admin/events`
 * (`documentation/evenements/les-evenements.md`, § 4), sous la ressource
 * `events`.
 */
@Injectable({ providedIn: 'root' })
export class EventsService {
  private readonly http = inject(HttpClient);

  /** La table : à venir du plus proche, puis les passés du plus récent. */
  async list(): Promise<readonly EventSummaryView[]> {
    return firstValueFrom(this.http.get<readonly EventSummaryView[]>(EVENTS_BASE));
  }

  /** « Créer un événement » — sous la clé du geste : un double clic n'en crée qu'un. */
  async create(payload: CreateEventPayload, intentKey: string): Promise<EventCreated> {
    return firstValueFrom(
      this.http.post<EventCreated>(EVENTS_BASE, payload, intentOptions(intentKey)),
    );
  }

  async detail(eventId: string): Promise<EventDetailView> {
    return firstValueFrom(this.http.get<EventDetailView>(eventPath(eventId)));
  }

  async revise(eventId: string, payload: ReviseEventPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(eventPath(eventId), payload));
  }

  /** Le client et le règlement : remplace l'ensemble, un refus remonte tel quel. */
  async setOrderTerms(eventId: string, payload: SetEventOrderTermsPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${eventPath(eventId)}/order-terms`, payload));
  }

  /** Le client sans compte : remplace le client enregistré, s'il y en a un. */
  async setContact(eventId: string, payload: SetEventContactPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${eventPath(eventId)}/contact`, payload));
  }

  /** Efface les coordonnées du client sans compte. */
  async clearContact(eventId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${eventPath(eventId)}/contact`));
  }

  /** Rattache le devis libre qui couvre l'événement ; `null` le détache. */
  async setQuote(eventId: string, quoteId: string | null): Promise<void> {
    const payload: SetEventQuotePayload = { quoteId };
    await firstValueFrom(this.http.put<void>(`${eventPath(eventId)}/quote`, payload));
  }

  /** Ajouter une commande — sous la clé du geste : un double clic n'en crée qu'une. */
  async addOrder(
    eventId: string,
    payload: EventOrderPayload,
    intentKey: string,
  ): Promise<EventOrderCreated> {
    return firstValueFrom(
      this.http.post<EventOrderCreated>(
        `${eventPath(eventId)}/orders`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  async reviseOrder(eventId: string, orderId: string, payload: EventOrderPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(orderPath(eventId, orderId), payload));
  }

  /** Retire la commande — elle est archivée, pas effacée. */
  async archiveOrder(eventId: string, orderId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(orderPath(eventId, orderId)));
  }

  /**
   * Les lignes d'une commande, d'un bloc — sous la clé de l'enregistrement. Un
   * 409 dit que quelqu'un d'autre a enregistré depuis la révision lue.
   */
  async setOrderLines(
    eventId: string,
    orderId: string,
    payload: SetEventOrderLinesPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${orderPath(eventId, orderId)}/lines`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Émettre le bon d'un fournisseur, ou sa version suivante — sous la clé de
   * cette émission. Un 409 dit que les lignes ont changé depuis la révision lue.
   */
  async issuePurchaseOrder(
    eventId: string,
    orderId: string,
    payload: IssueEventPurchaseOrderPayload,
    intentKey: string,
  ): Promise<EventPurchaseOrderIssued> {
    return firstValueFrom(
      this.http.post<EventPurchaseOrderIssued>(
        `${orderPath(eventId, orderId)}/purchase-orders`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Annule un bon en vigueur ; le fournisseur se prévient à la main. */
  async cancelPurchaseOrder(eventId: string, purchaseOrderId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${purchaseOrderPath(eventId, purchaseOrderId)}/cancel`, {}),
    );
  }

  /** Le PDF d'une version : lu en blob, le jeton part avec la requête. */
  async purchaseOrderFile(eventId: string, purchaseOrderId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${purchaseOrderPath(eventId, purchaseOrderId)}/pdf`, { responseType: 'blob' }),
    );
  }

  /** Déposer UNE fiche en PDF — sous la clé du dépôt ; `null` : le premier jour. */
  async depositSheet(
    eventId: string,
    file: File,
    day: string | null,
    intentKey: string,
  ): Promise<FunctionSheetUploaded> {
    const form = new FormData();
    if (day !== null) {
      form.append(EVENT_FUNCTION_SHEET_DAY_FIELD, day);
    }
    form.append(EVENT_FUNCTION_SHEET_FIELD, file, file.name);
    return firstValueFrom(
      this.http.post<FunctionSheetUploaded>(
        `${eventPath(eventId)}/function-sheets`,
        form,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Remplacer une fiche par une version plus récente : l'ancienne est archivée,
   * la nouvelle prend son rang. Sous la clé du remplacement.
   */
  async replaceSheet(
    eventId: string,
    sheetId: string,
    file: File,
    intentKey: string,
  ): Promise<FunctionSheetUploaded> {
    const form = new FormData();
    form.append(EVENT_FUNCTION_SHEET_FIELD, file, file.name);
    return firstValueFrom(
      this.http.post<FunctionSheetUploaded>(
        `${sheetPath(eventId, sheetId)}/replacement`,
        form,
        intentOptions(intentKey),
      ),
    );
  }

  /** Archive l'événement : il sort de la table, ses fiches ne bougent plus. */
  async archive(eventId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(eventPath(eventId)));
  }

  /** La fiche, servie en pièce jointe : lue en blob, le jeton part avec la requête. */
  async sheetFile(eventId: string, sheetId: string): Promise<Blob> {
    return firstValueFrom(this.http.get(sheetPath(eventId, sheetId), { responseType: 'blob' }));
  }

  /** Change le jour du dossier où la fiche s'imprime. */
  async setSheetDay(eventId: string, sheetId: string, day: string): Promise<void> {
    const payload: SetFunctionSheetDayPayload = { day };
    await firstValueFrom(this.http.patch<void>(sheetPath(eventId, sheetId), payload));
  }

  /** Retire la fiche — elle est archivée, pas effacée. */
  async archiveSheet(eventId: string, sheetId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(sheetPath(eventId, sheetId)));
  }
}
