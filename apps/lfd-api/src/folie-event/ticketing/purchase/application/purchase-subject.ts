import type { CardPaymentLabel } from "../../../../payment/channels/requests/index.js";
import type { CardSubject } from "../../../../payment/channels/subjects/index.js";

/**
 * Le type de sujet d'une commande Folie Event chez `payment`. Une valeur
 * écrite : elle garde son nom. Aucun compte par défaut à la racine : une
 * commande nomme toujours le compte de son événement (`plan-e4.md`, § 7).
 */
export const FOLIE_EVENT_ORDER_SUBJECT_TYPE = "folie_event_order";

/** Le sujet `payment` d'une commande. */
export function orderSubject(purchaseId: string): CardSubject {
  return { type: FOLIE_EVENT_ORDER_SUBJECT_TYPE, id: purchaseId };
}

/**
 * Ce que le prestataire montre de l'intention (`plan-e4.md`, § 5.3) :
 * « Folie Event · <numéro d'événement> · <commande> », sans payeur — la page
 * d'achat est anonyme.
 */
export function purchaseLabel(eventNumber: string, purchaseId: string): CardPaymentLabel {
  return {
    description: `Folie Events · ${eventNumber} · ${purchaseId}`,
    metadata: { app: "folie_event", kind: "tickets" },
  };
}
