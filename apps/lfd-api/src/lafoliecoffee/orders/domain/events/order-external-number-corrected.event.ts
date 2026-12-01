import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/** Nom stable du fait — une valeur du journal : elle ne se renomme que par migration. */
export const ORDER_EXTERNAL_NUMBER_CORRECTED = "order.external_number_corrected";

/** Qui a corrigé : une fiche de l'équipe, ou le client connecté. */
export type ExternalNumberCorrectionAuthor =
  | { readonly kind: "staff"; readonly staffUserId: string }
  | { readonly kind: "customer"; readonly userId: string };

/**
 * **« La référence de commande du client est corrigée »** (§ 3, § 3) — écrit
 * dans la boîte d'envoi, dans la transaction de la correction. Le journal en
 * garde le témoin (qui, avant, après) ; le bon de livraison en tire une
 * version neuve de chaque bon vivant de la commande (§ 4,
 * `ReissueNotesOnExternalNumberCorrected`). Clé
 * `…:<orderId>:<correctionId>` : chaque correction est un geste.
 */
export class OrderExternalNumberCorrectedEvent implements DurableEvent {
  constructor(
    readonly correctionId: string,
    readonly orderId: string,
    readonly orderNumber: string,
    readonly placedByUserId: string,
    readonly author: ExternalNumberCorrectionAuthor,
    readonly before: string | null,
    readonly after: string | null,
  ) {}

  durableFact(): DurableFact {
    return {
      type: ORDER_EXTERNAL_NUMBER_CORRECTED,
      key: `${ORDER_EXTERNAL_NUMBER_CORRECTED}:${this.orderId}:${this.correctionId}`,
      payload: {
        correctionId: this.correctionId,
        orderId: this.orderId,
        orderNumber: this.orderNumber,
        placedByUserId: this.placedByUserId,
        author: { ...this.author },
        before: this.before,
        after: this.after,
      },
    };
  }

  /** @throws {OrderExternalNumberCorrectedPayloadError} une charge illisible. */
  static fromPayload(
    payload: Readonly<Record<string, unknown>>,
  ): OrderExternalNumberCorrectedEvent {
    const text = (key: string): string | null => {
      const value = payload[key];
      return typeof value === "string" && value.length > 0 ? value : null;
    };
    const correctionId = text("correctionId");
    const orderId = text("orderId");
    const orderNumber = text("orderNumber");
    const placedByUserId = text("placedByUserId");
    const author = authorOf(payload["author"]);
    const before = numberOf(payload["before"]);
    const after = numberOf(payload["after"]);
    if (
      correctionId === null ||
      orderId === null ||
      orderNumber === null ||
      placedByUserId === null ||
      author === null ||
      before === undefined ||
      after === undefined
    ) {
      throw new OrderExternalNumberCorrectedPayloadError();
    }
    return new OrderExternalNumberCorrectedEvent(
      correctionId,
      orderId,
      orderNumber,
      placedByUserId,
      author,
      before,
      after,
    );
  }
}

/** `undefined` : illisible. */
function numberOf(raw: unknown): string | null | undefined {
  if (raw === null) {
    return null;
  }
  return typeof raw === "string" && raw.length > 0 ? raw : undefined;
}

/** `null` : illisible. */
function authorOf(raw: unknown): ExternalNumberCorrectionAuthor | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const record = new Map<string, unknown>(Object.entries(raw));
  const kind = record.get("kind");
  const staffUserId = record.get("staffUserId");
  const userId = record.get("userId");
  if (kind === "staff" && typeof staffUserId === "string" && staffUserId !== "") {
    return { kind, staffUserId };
  }
  if (kind === "customer" && typeof userId === "string" && userId !== "") {
    return { kind, userId };
  }
  return null;
}

/** Un fait « référence corrigée » illisible : aucun témoin n'est écrit, le message reste visible. */
export class OrderExternalNumberCorrectedPayloadError extends TechnicalError {
  constructor() {
    super(
      "order_external_number_corrected.payload_invalid",
      "Le fait « référence de commande corrigée » reçu est illisible (commande, auteur ou " +
        "référence manquants) : son témoin n'a pas été écrit au journal. Le message reste dans " +
        "la boîte d'envoi ; corriger l'émetteur puis le rejouer depuis la carte de santé.",
    );
  }
}
