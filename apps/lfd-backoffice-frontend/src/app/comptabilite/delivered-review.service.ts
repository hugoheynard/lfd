import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AdjustmentProposalOutcomeView,
  DeliveredReviewPreviewView,
  DeliveredReviewStateView,
  PreviewDeliveredReviewPayload,
  ProposeDeliveredReviewPayload,
} from '@lfd/contracts';
import type {
  DeliveredReviewDraftResponse,
  DeliveredReviewDraftSavedView,
  SaveDeliveredReviewDraftPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const ADJUSTMENTS_URL = `${B2B_API_BASE}/admin/accounting/adjustments`;

function reviewUrl(orderId: string): string {
  return `${ADJUSTMENTS_URL}/orders/${encodeURIComponent(orderId)}/delivered-review`;
}

/**
 * **« Revoir le bon remis »**, côté transport (`plan-revoir-le-bon-remis.md`,
 * §§ 2.6 à 2.10) : l'état du bon, l'aperçu, la proposition — appliquée aussitôt quand la
 * validation à quatre yeux est éteinte — et le brouillon partagé.
 */
@Injectable({ providedIn: 'root' })
export class DeliveredReviewService {
  private readonly http = inject(HttpClient);

  /** `GET …/delivered-review/state` — les gestes commerciaux du bon, et ceux qui se ramènent. */
  async state(orderId: string): Promise<DeliveredReviewStateView> {
    return firstValueFrom(this.http.get<DeliveredReviewStateView>(`${reviewUrl(orderId)}/state`));
  }

  /** `POST …/delivered-review/preview` — une lecture : les écarts sont dans le corps. */
  async preview(
    orderId: string,
    input: PreviewDeliveredReviewPayload,
  ): Promise<DeliveredReviewPreviewView> {
    return firstValueFrom(
      this.http.post<DeliveredReviewPreviewView>(`${reviewUrl(orderId)}/preview`, input),
    );
  }

  /** `POST …/delivered-review/proposal` — une fois par intention. */
  async propose(
    orderId: string,
    payload: ProposeDeliveredReviewPayload,
    intentKey: string,
  ): Promise<AdjustmentProposalOutcomeView> {
    return firstValueFrom(
      this.http.post<AdjustmentProposalOutcomeView>(
        `${reviewUrl(orderId)}/proposal`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** `GET …/delivered-review/draft` — le brouillon vivant, ou `null`. */
  async draft(orderId: string): Promise<DeliveredReviewDraftResponse> {
    return firstValueFrom(
      this.http.get<DeliveredReviewDraftResponse>(`${reviewUrl(orderId)}/draft`),
    );
  }

  /** `PUT …/delivered-review/draft` — la saisie entière ; 409 : un collègue l'a modifiée. */
  async saveDraft(
    orderId: string,
    payload: SaveDeliveredReviewDraftPayload,
  ): Promise<DeliveredReviewDraftSavedView> {
    return firstValueFrom(
      this.http.put<DeliveredReviewDraftSavedView>(`${reviewUrl(orderId)}/draft`, payload),
    );
  }

  /** `POST …/delivered-review/draft/abandon` — « Abandonner le brouillon ». */
  async abandonDraft(orderId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${reviewUrl(orderId)}/draft/abandon`, {}));
  }
}
