import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  AdjustmentDraftResponse,
  AdjustmentDraftSavedView,
  AdjustmentProposalApprovalView,
  AdjustmentProposalOutcomeView,
  AdjustmentProposalStatus,
  AdjustmentProposalsView,
  OrderAdjustmentStateView,
  CreatedIdResponse,
  DeliveredCorrectionPreviewView,
  DeliveredQuantitiesPayload,
  DeliveredSupplementPreviewView,
  ObservedCancellationCause,
  ObservedCancellationPreviewView,
  PreviewDeliveredCorrectionPayload,
  PreviewDeliveredSupplementPayload,
  ProposeDeliveredCorrectionPayload,
  ProposeDeliveredSupplementPayload,
  ProposeObservedCancellationPayload,
  PreviewSubstitutionPayload,
  ProposeSubstitutionPayload,
  RejectAdjustmentProposalPayload,
  SubstitutionPreviewView,
  SupplementLinesPayload,
  OpenStopsView,
  RecordHandoverAdjustmentPayload,
  RecordHandoverBatchPayload,
  RecordHandoverBatchResponse,
  ResolveStopAdjustmentPayload,
} from '@lfd/contracts';
import type {
  DeliveredCorrectionDraftPayload,
  SaveDeliveredCorrectionDraftPayload,
  SaveSubstitutionDraftPayload,
  SaveSupplementDraftPayload,
  SubstitutionDraftResponse,
  SubstitutionDraftSavedView,
  SupplementDraftPayload,
  FlowRateView,
  PointageClosurePayerView,
  PointageClosuresView,
  PointageDayView,
  PointageMonthView,
  AdjustmentFourEyesView,
  PointageHoldView,
  PointOrdersPayload,
  SetAdjustmentFourEyesPayload,
  SetPointageHoldPayload,
  UnconfirmedDeliveriesView,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const ADJUSTMENTS_URL = `${B2B_API_BASE}/admin/accounting/adjustments`;
const POINTAGE_HOLD_URL = `${B2B_API_BASE}/admin/accounting/settings/pointage`;
const FOUR_EYES_URL = `${B2B_API_BASE}/admin/accounting/settings/four-eyes`;
/** La même lecture sous le droit des rattrapages : qui fait un geste sait s'il applique. */
const FOUR_EYES_READING_URL = `${B2B_API_BASE}/admin/accounting/adjustments/four-eyes`;

/** Ce que la liste des propositions demande : un sort (ou tous), les siennes ou toutes, une page. */
export interface AdjustmentProposalsRequest {
  readonly status: AdjustmentProposalStatus | null;
  readonly mine: boolean;
  readonly page: number;
  readonly pageSize: number;
  /** Le client cherché, par le serveur avant la pagination ; vide : tous. */
  readonly search?: string;
}

/**
 * **Les rattrapages de la comptabilité** (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`). Lire : `b2b_accounting_adjustments:read` ; enregistrer
 * un geste oublié, pointer, dépointer, proposer ou retirer une proposition :
 * `b2b_accounting_adjustments:write` ; valider ou refuser :
 * `b2b_accounting_adjustments_approval:write`.
 * Le réglage « Le pointage retient la facture » (§ 28) est un réglage de la
 * comptabilité : `b2b_accounting:read` pour le lire, `:write` pour le changer.
 */
@Injectable({ providedIn: 'root' })
export class AccountingAdjustmentsService {
  private readonly http = inject(HttpClient);

  /**
   * `GET …/orders/:orderId/adjustment-state` — ce que la fiche d'une commande
   * lit pour offrir ses gestes : sa date de réception, son pointage, la
   * proposition qui vit.
   */
  async orderAdjustmentState(orderId: string): Promise<OrderAdjustmentStateView> {
    return firstValueFrom(
      this.http.get<OrderAdjustmentStateView>(
        `${ADJUSTMENTS_URL}/orders/${encodeURIComponent(orderId)}/adjustment-state`,
      ),
    );
  }

  /** `GET …/unconfirmed-deliveries` — les bons servis que personne n'a constatés. */
  async unconfirmedDeliveries(): Promise<UnconfirmedDeliveriesView> {
    return firstValueFrom(
      this.http.get<UnconfirmedDeliveriesView>(`${ADJUSTMENTS_URL}/unconfirmed-deliveries`),
    );
  }

  /**
   * `POST …/orders/:orderId/handover` — « Enregistrer le retrait », une fois
   * par intention. 409 rédigé pour le personnel (déjà retirée, annulée, en
   * livraison…), 400 sur un motif ou une heure hors bornes.
   */
  async recordHandover(
    orderId: string,
    payload: RecordHandoverAdjustmentPayload,
    intentKey: string,
  ): Promise<CreatedIdResponse> {
    return firstValueFrom(
      this.http.post<CreatedIdResponse>(
        `${ADJUSTMENTS_URL}/orders/${encodeURIComponent(orderId)}/handover`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * `POST …/handovers` — « Enregistrer le retrait » de plusieurs commandes
   * d'un coup (au plus `HANDOVER_BATCH_MAX_ORDERS`), un motif et une heure
   * pour toutes, une clé d'intention pour l'appel. `200` dès que le lot est
   * jugé : le sort de chaque commande est dans `results`. 400 seulement sur
   * un lot mal formé ou un motif invalide, qui ne touche à rien.
   */
  async recordHandovers(
    orderIds: readonly string[],
    payload: Omit<RecordHandoverBatchPayload, 'orderIds'>,
    intentKey: string,
  ): Promise<RecordHandoverBatchResponse> {
    const body: RecordHandoverBatchPayload = { ...payload, orderIds: [...orderIds] };
    return firstValueFrom(
      this.http.post<RecordHandoverBatchResponse>(
        `${ADJUSTMENTS_URL}/handovers`,
        body,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * `GET …/open-stops?page=&pageSize=` — les arrêts restés ouverts des
   * tournées parties, une page à la fois (plafond `OPEN_STOPS_MAX_PAGE_SIZE`).
   */
  async openStops(page: number, pageSize: number, search = ''): Promise<OpenStopsView> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (search.trim() !== '') {
      params = params.set('q', search.trim());
    }
    return firstValueFrom(
      this.http.get<OpenStopsView>(`${ADJUSTMENTS_URL}/open-stops`, { params }),
    );
  }

  /**
   * `GET …/flow-rate?from=&to=` — le taux de commandes passées par le flux
   * sur `[from, to[` (jours de Paris), son détail et la courbe des douze
   * dernières semaines. 400 sur une période inversée ou de plus de
   * `FLOW_RATE_MAX_DAYS` jours.
   */
  async flowRate(from: string, to: string): Promise<FlowRateView> {
    const params = new HttpParams().set('from', from).set('to', to);
    return firstValueFrom(this.http.get<FlowRateView>(`${ADJUSTMENTS_URL}/flow-rate`, { params }));
  }

  /**
   * `POST …/stops/:stopId` — « Constater l'arrêt », une fois par intention.
   * 404 sur un arrêt inconnu ; 409 rédigé pour le personnel (arrêt déjà clos,
   * issue qui ne dit pas vrai de la commande…), 400 sur un motif ou une heure
   * hors bornes.
   */
  async resolveStop(
    stopId: string,
    payload: ResolveStopAdjustmentPayload,
    intentKey: string,
  ): Promise<CreatedIdResponse> {
    return firstValueFrom(
      this.http.post<CreatedIdResponse>(
        `${ADJUSTMENTS_URL}/stops/${encodeURIComponent(stopId)}`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * `GET …/closures?entityId=&from=&to=` — les clôtures de l'entité dont
   * l'instant tombe dans `[from, to[` (jours de Paris), au plus
   * `POINTAGE_MAX_CLOSURES` ; `truncated` dit s'il y en avait davantage.
   */
  async closures(entityId: string, from: string, to: string): Promise<PointageClosuresView> {
    const params = new HttpParams().set('entityId', entityId).set('from', from).set('to', to);
    return firstValueFrom(
      this.http.get<PointageClosuresView>(`${ADJUSTMENTS_URL}/closures`, { params }),
    );
  }

  /**
   * `GET …/days?entityId=&month=` — le calendrier de la vue par jour : un
   * statut par jour du mois qui a des bons, en une lecture.
   */
  async pointageMonth(entityId: string, month: string): Promise<PointageMonthView> {
    const params = new HttpParams().set('entityId', entityId).set('month', month);
    return firstValueFrom(this.http.get<PointageMonthView>(`${ADJUSTMENTS_URL}/days`, { params }));
  }

  /**
   * `GET …/day?entityId=&day=` — les clôtures qui prendront les bons reçus ce
   * jour, réduites à ces bons : la forme de `closures`.
   */
  async pointageDay(entityId: string, day: string): Promise<PointageDayView> {
    const params = new HttpParams().set('entityId', entityId).set('day', day);
    return firstValueFrom(this.http.get<PointageDayView>(`${ADJUSTMENTS_URL}/day`, { params }));
  }

  /**
   * `GET …/closures/:closesAt/companies/:companyId?entityId=` — un client dans
   * sa clôture : ses factures, leurs bons, leur pointage et leurs écarts.
   */
  async closurePayer(
    entityId: string,
    closesAt: string,
    companyId: string,
  ): Promise<PointageClosurePayerView> {
    const params = new HttpParams().set('entityId', entityId);
    return firstValueFrom(
      this.http.get<PointageClosurePayerView>(closurePayerUrl(closesAt, companyId), { params }),
    );
  }

  /**
   * `POST …/closures/:closesAt/companies/:companyId/pointage` — « Pointer » ces
   * bons, une fois par intention. Refusé EN ENTIER (409) si l'un a un écart :
   * la phrase du refus nomme chaque bon fautif.
   */
  async pointOrders(
    closesAt: string,
    companyId: string,
    payload: PointOrdersPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${closurePayerUrl(closesAt, companyId)}/pointage`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** `POST …/orders/:orderId/pointage/retraction` — « Dépointer », une fois par intention. */
  async retractPointage(orderId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${ADJUSTMENTS_URL}/orders/${encodeURIComponent(orderId)}/pointage/retraction`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * `GET …/orders/:orderId/observed-cancellation/preview?cause=&keptOrderId=` — ce que
   * « Constater l'annulation » ferait, ou son refus ; la commande gardée, pour un doublon seul.
   */
  async previewObservedCancellation(
    orderId: string,
    cause: ObservedCancellationCause,
    keptOrderId: string | null,
  ): Promise<ObservedCancellationPreviewView> {
    let params = new HttpParams().set('cause', cause);
    if (keptOrderId !== null) {
      params = params.set('keptOrderId', keptOrderId);
    }
    return firstValueFrom(
      this.http.get<ObservedCancellationPreviewView>(
        `${observedCancellationUrl(orderId)}/preview`,
        { params },
      ),
    );
  }

  /**
   * `POST …/orders/:orderId/observed-cancellation/proposal` — « Proposer »,
   * avec le `seen` de l'aperçu, une fois par intention. Validation à quatre
   * yeux allumée, rien n'est annulé : une autre personne valide ; éteinte,
   * l'auteur l'applique aussitôt (`applied`). 409 rédigé (la commande a changé depuis
   * l'aperçu, une proposition attend déjà…).
   */
  async proposeObservedCancellation(
    orderId: string,
    payload: ProposeObservedCancellationPayload,
    intentKey: string,
  ): Promise<AdjustmentProposalOutcomeView> {
    return firstValueFrom(
      this.http.post<AdjustmentProposalOutcomeView>(
        `${observedCancellationUrl(orderId)}/proposal`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * `POST …/orders/:orderId/delivered-correction/preview` — ce que « Corriger
   * le livré » ferait du bon remis, ou son refus. Une lecture : le livré est
   * dans le corps. 400 sur un article oublié, doublé, inconnu ou au-delà de
   * la commande.
   */
  async previewDeliveredCorrection(
    orderId: string,
    departing: DeliveredQuantitiesPayload,
  ): Promise<DeliveredCorrectionPreviewView> {
    return firstValueFrom(
      this.http.post<DeliveredCorrectionPreviewView>(
        `${orderGestureUrl(orderId, 'delivered-correction')}/preview`,
        { departing } satisfies PreviewDeliveredCorrectionPayload,
      ),
    );
  }

  /** `POST …/orders/:orderId/delivered-correction/proposal` — « Proposer », une fois par intention. */
  async proposeDeliveredCorrection(
    orderId: string,
    payload: ProposeDeliveredCorrectionPayload,
    intentKey: string,
  ): Promise<AdjustmentProposalOutcomeView> {
    return this.propose(orderGestureUrl(orderId, 'delivered-correction'), payload, intentKey);
  }

  /**
   * `GET …/orders/:orderId/delivered-correction/draft` — le brouillon ouvert
   * de « Corriger le livré » (ses écarts au bon remis), ou `null`.
   */
  async deliveredCorrectionDraft(
    orderId: string,
  ): Promise<AdjustmentDraftResponse<DeliveredCorrectionDraftPayload>> {
    return firstValueFrom(
      this.http.get<AdjustmentDraftResponse<DeliveredCorrectionDraftPayload>>(
        `${orderGestureUrl(orderId, 'delivered-correction')}/draft`,
      ),
    );
  }

  /**
   * `PUT …/orders/:orderId/delivered-correction/draft` — la saisie entière,
   * avec la révision lue (`0` : aucun brouillon). 409 : un collègue l'a modifié.
   */
  async saveDeliveredCorrectionDraft(
    orderId: string,
    payload: SaveDeliveredCorrectionDraftPayload,
  ): Promise<AdjustmentDraftSavedView> {
    return firstValueFrom(
      this.http.put<AdjustmentDraftSavedView>(
        `${orderGestureUrl(orderId, 'delivered-correction')}/draft`,
        payload,
      ),
    );
  }

  /** `POST …/orders/:orderId/delivered-correction/draft/abandon` — « Abandonner le brouillon ». */
  async abandonDeliveredCorrectionDraft(orderId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${orderGestureUrl(orderId, 'delivered-correction')}/draft/abandon`, {}),
    );
  }

  /**
   * `POST …/orders/:orderId/supplement/preview` — le complément que « Des
   * articles en plus » créerait, au prix de la passation de l'origine, ou son
   * refus. Une lecture : les articles sont dans le corps.
   */
  async previewSupplement(
    orderId: string,
    lines: SupplementLinesPayload,
  ): Promise<DeliveredSupplementPreviewView> {
    return firstValueFrom(
      this.http.post<DeliveredSupplementPreviewView>(
        `${orderGestureUrl(orderId, 'supplement')}/preview`,
        { lines } satisfies PreviewDeliveredSupplementPayload,
      ),
    );
  }

  /** `POST …/orders/:orderId/supplement/proposal` — « Proposer », une fois par intention. */
  async proposeSupplement(
    orderId: string,
    payload: ProposeDeliveredSupplementPayload,
    intentKey: string,
  ): Promise<AdjustmentProposalOutcomeView> {
    return this.propose(orderGestureUrl(orderId, 'supplement'), payload, intentKey);
  }

  /**
   * `GET …/orders/:orderId/supplement/draft` — le brouillon ouvert de « Des
   * articles en plus », ou `null`.
   */
  async supplementDraft(orderId: string): Promise<AdjustmentDraftResponse<SupplementDraftPayload>> {
    return firstValueFrom(
      this.http.get<AdjustmentDraftResponse<SupplementDraftPayload>>(
        `${orderGestureUrl(orderId, 'supplement')}/draft`,
      ),
    );
  }

  /**
   * `PUT …/orders/:orderId/supplement/draft` — la saisie entière, avec la
   * révision lue (`0` : aucun brouillon). 409 : un collègue l'a modifié.
   */
  async saveSupplementDraft(
    orderId: string,
    payload: SaveSupplementDraftPayload,
  ): Promise<AdjustmentDraftSavedView> {
    return firstValueFrom(
      this.http.put<AdjustmentDraftSavedView>(
        `${orderGestureUrl(orderId, 'supplement')}/draft`,
        payload,
      ),
    );
  }

  /** `POST …/orders/:orderId/supplement/draft/abandon` — « Abandonner le brouillon ». */
  async abandonSupplementDraft(orderId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${orderGestureUrl(orderId, 'supplement')}/draft/abandon`, {}),
    );
  }

  /**
   * `POST …/orders/:orderId/substitution/preview` — le bon remis corrigé, le
   * complément et sa remise qu'« Un article remplacé » écrirait au prix
   * choisi, ou son refus. Une lecture : les articles et le prix sont dans le corps.
   */
  async previewSubstitution(
    orderId: string,
    input: PreviewSubstitutionPayload,
  ): Promise<SubstitutionPreviewView> {
    return firstValueFrom(
      this.http.post<SubstitutionPreviewView>(
        `${orderGestureUrl(orderId, 'substitution')}/preview`,
        input,
      ),
    );
  }

  /** `POST …/orders/:orderId/substitution/proposal` — « Proposer », une fois par intention. */
  async proposeSubstitution(
    orderId: string,
    payload: ProposeSubstitutionPayload,
    intentKey: string,
  ): Promise<AdjustmentProposalOutcomeView> {
    return this.propose(orderGestureUrl(orderId, 'substitution'), payload, intentKey);
  }

  /** `GET …/orders/:orderId/substitution/draft` — le brouillon ouvert du remplacement, ou `null`. */
  async substitutionDraft(orderId: string): Promise<SubstitutionDraftResponse> {
    return firstValueFrom(
      this.http.get<SubstitutionDraftResponse>(`${orderGestureUrl(orderId, 'substitution')}/draft`),
    );
  }

  /**
   * `PUT …/orders/:orderId/substitution/draft` — la saisie entière, avec la
   * révision lue (`0` : aucun brouillon). 409 : un collègue l'a modifié.
   */
  async saveSubstitutionDraft(
    orderId: string,
    payload: SaveSubstitutionDraftPayload,
  ): Promise<SubstitutionDraftSavedView> {
    return firstValueFrom(
      this.http.put<SubstitutionDraftSavedView>(
        `${orderGestureUrl(orderId, 'substitution')}/draft`,
        payload,
      ),
    );
  }

  /** `POST …/orders/:orderId/substitution/draft/abandon` — « Abandonner le brouillon ». */
  async abandonSubstitutionDraft(orderId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${orderGestureUrl(orderId, 'substitution')}/draft/abandon`, {}),
    );
  }

  /** `GET …/proposals?status=&mine=&page=&pageSize=` — « À valider » et « Mes propositions ». */
  async proposals(request: AdjustmentProposalsRequest): Promise<AdjustmentProposalsView> {
    let params = new HttpParams()
      .set('mine', request.mine ? 'true' : 'false')
      .set('page', request.page)
      .set('pageSize', request.pageSize);
    if (request.status !== null) {
      params = params.set('status', request.status);
    }
    const search = request.search?.trim() ?? '';
    if (search !== '') {
      params = params.set('q', search);
    }
    return firstValueFrom(
      this.http.get<AdjustmentProposalsView>(`${ADJUSTMENTS_URL}/proposals`, { params }),
    );
  }

  /**
   * `POST …/proposals/:id/approval` — « Valider », une fois par intention.
   * Une proposition déjà validée rend `alreadyApproved`, sans erreur. 403 :
   * l'auteur sans le droit de valider ses propres rattrapages ; 409 : le
   * refus du propriétaire, une panne, une validation en cours.
   */
  async approveProposal(
    proposalId: string,
    intentKey: string,
  ): Promise<AdjustmentProposalApprovalView> {
    return firstValueFrom(
      this.http.post<AdjustmentProposalApprovalView>(
        `${proposalUrl(proposalId)}/approval`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  /** `POST …/proposals/:id/rejection` — « Refuser », avec sa note, une fois par intention. */
  async rejectProposal(
    proposalId: string,
    payload: RejectAdjustmentProposalPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${proposalUrl(proposalId)}/rejection`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** `POST …/proposals/:id/withdrawal` — « Retirer » sa proposition, une fois par intention. */
  async withdrawProposal(proposalId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${proposalUrl(proposalId)}/withdrawal`, {}, intentOptions(intentKey)),
    );
  }

  /**
   * Une proposition d'un geste du livré : validation à quatre yeux allumée,
   * rien n'est écrit sur la commande et une autre personne valide ; éteinte,
   * l'auteur l'applique aussitôt (`applied`). 409 rédigé (le bon a changé depuis l'aperçu,
   * une proposition attend déjà…).
   */
  private async propose(
    gestureUrl: string,
    payload:
      | ProposeDeliveredCorrectionPayload
      | ProposeDeliveredSupplementPayload
      | ProposeSubstitutionPayload,
    intentKey: string,
  ): Promise<AdjustmentProposalOutcomeView> {
    return firstValueFrom(
      this.http.post<AdjustmentProposalOutcomeView>(
        `${gestureUrl}/proposal`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** `GET admin/accounting/settings/pointage` — le réglage et sa mise en service. */
  async pointageHold(): Promise<PointageHoldView> {
    return firstValueFrom(this.http.get<PointageHoldView>(POINTAGE_HOLD_URL));
  }

  /**
   * `PUT admin/accounting/settings/pointage` — allumer ou éteindre. Rejouable :
   * le même état posé deux fois n'écrit rien.
   */
  async setPointageHold(holds: boolean): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(POINTAGE_HOLD_URL, { holds } satisfies SetPointageHoldPayload),
    );
  }

  /**
   * `GET admin/accounting/adjustments/four-eyes` — la validation à quatre yeux,
   * allumée ou non, lisible avec le seul droit des rattrapages.
   */
  async adjustmentFourEyes(): Promise<AdjustmentFourEyesView> {
    return firstValueFrom(this.http.get<AdjustmentFourEyesView>(FOUR_EYES_READING_URL));
  }

  /**
   * `PUT admin/accounting/settings/four-eyes` — allumer ou éteindre. 409 rédigé
   * quand l'éteindre laisserait le pointage éteint lui aussi.
   */
  async setAdjustmentFourEyes(enabled: boolean): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(FOUR_EYES_URL, { enabled } satisfies SetAdjustmentFourEyesPayload),
    );
  }
}

/** L'adresse d'un client dans sa clôture : l'instant ISO porte des `:`, il s'encode. */
function closurePayerUrl(closesAt: string, companyId: string): string {
  return `${ADJUSTMENTS_URL}/closures/${encodeURIComponent(closesAt)}/companies/${encodeURIComponent(companyId)}`;
}

function observedCancellationUrl(orderId: string): string {
  return `${ADJUSTMENTS_URL}/orders/${encodeURIComponent(orderId)}/observed-cancellation`;
}

/** Les trois gestes du livré, chacun sous son segment de route. */
type DeliveredGestureSegment = 'delivered-correction' | 'supplement' | 'substitution';

function orderGestureUrl(orderId: string, gesture: DeliveredGestureSegment): string {
  return `${ADJUSTMENTS_URL}/orders/${encodeURIComponent(orderId)}/${gesture}`;
}

function proposalUrl(proposalId: string): string {
  return `${ADJUSTMENTS_URL}/proposals/${encodeURIComponent(proposalId)}`;
}
