import { orderLineGestureSchema, type OrderLineGestureView } from "@lfd/contracts";

import type { InvoicePriceDiscount } from "../../../invoicing/channels/body/index.js";
import type { Prisma } from "../../../platform/database/client/client.js";
import type { FrozenLinePriceTrace } from "../domain/services/invoice-dossier.types.js";
import { gesturePriceDiscountOf } from "../domain/services/invoice-gesture-discount.js";
import { gestureMention } from "../../orders/supplement/domain/services/gesture-wording.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import {
  priceDiscountOfNoteLine,
  priceTraceOfNoteLine,
} from "./invoice-line-price-discount.columns.js";

/** L'étage d'un geste dans le chemin d'un prix (`invoice-dossier-lines-csv.ts`). */
const GESTURE_STAGE = "geste";

/** Une ligne de bon au prix d'un geste que personne ne sait relire. */
export class NoteLineGestureUnreadableError extends TechnicalError {
  constructor() {
    super(
      "accounting.invoice_line.note_gesture_unreadable",
      "Une ligne de bon de livraison porte un geste commercial illisible : elle serait facturée à prix " +
        "réduit sans le dire. Rien n'est facturé ; signalez-le à l'équipe technique.",
    );
  }
}

/**
 * Le geste commercial d'une ligne de bon (`delivery_note_line.gesture`,
 * `plan-geste-sur-le-bon.md`, § 3) ; `null` sans geste.
 *
 * @throws {NoteLineGestureUnreadableError}
 */
export function lineGestureOf(value: Prisma.JsonValue): OrderLineGestureView | null {
  if (value === null) {
    return null;
  }
  const parsed = orderLineGestureSchema.safeParse(value);
  if (!parsed.success) {
    throw new NoteLineGestureUnreadableError();
  }
  return parsed.data;
}

type OrderLines = Parameters<typeof priceDiscountOfNoteLine>[0];

/**
 * La remise d'une ligne à geste : la promotion de la ligne de commande au prix
 * d'avant le geste, s'il y en a une, puis le geste.
 */
export function priceDiscountOfGesturedLine(
  orderLines: OrderLines,
  sku: string,
  gesture: OrderLineGestureView,
): InvoicePriceDiscount {
  const promotion = priceDiscountOfNoteLine(orderLines, {
    sku,
    unitPriceMillicents: gesture.chainUnitMillicents,
  });
  return gesturePriceDiscountOf(promotion ?? null, gesture);
}

/** Le chemin du prix d'une ligne à geste : celui de la ligne de commande, puis le geste. */
export function priceTraceOfGesturedLine(
  orderLines: OrderLines,
  line: { readonly sku: string; readonly unitPriceMillicents: number },
  gesture: OrderLineGestureView,
): FrozenLinePriceTrace | undefined {
  const trace = priceTraceOfNoteLine(orderLines, {
    sku: line.sku,
    unitPriceMillicents: gesture.chainUnitMillicents,
  });
  return trace === undefined
    ? undefined
    : {
        ...trace,
        steps: [
          ...trace.steps,
          {
            stage: GESTURE_STAGE,
            label: gestureMention(gesture),
            resultMillicents: line.unitPriceMillicents,
          },
        ],
      };
}
