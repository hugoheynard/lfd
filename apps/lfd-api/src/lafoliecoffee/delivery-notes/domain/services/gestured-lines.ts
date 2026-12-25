import { lineTotalCents, pieces, saleQuantity, ttcCentsOf } from "@lfd/money";

import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import type {
  DeliveryNoteLineGesture,
  DeliveryNoteLineOption,
  DeliveryNoteSourceLine,
} from "../value-objects/delivery-note-line.js";
import { departingOptionChoices } from "./departing-options.js";
import { gesturedBySku } from "./departing-gestures.js";
import { paidIn } from "./offered-share.js";

/** Une part d'une ligne : des articles au prix de la commande, ou à celui d'un geste. */
interface LineSegment {
  readonly quantity: number;
  readonly gesture: DepartingGesture | null;
}

/**
 * **Les lignes du bon, découpées par leurs gestes commerciaux**
 * (`le-geste-commercial.md`, § 2.3) — pur. `quantities` dit ce qui part de
 * chaque ligne de commande. Chaque ligne rend d'abord ses articles au prix de
 * la commande — omise s'il n'en reste aucun et qu'un geste existe —, puis une
 * ligne par geste, dans l'ordre des rangs, à son prix figé. Une ligne sans
 * geste est rendue par `reduced`, telle qu'elle l'a toujours été.
 *
 * Les options se répartissent dans l'ordre des parts, leur somme reste celle
 * de la ligne : « dont 2 tranchés » ne se dit jamais sur chaque part.
 *
 * Les gestes ont été jugés contre le livré (`ensureGesturesHold`) : par
 * article, ils ne dépassent pas ce qui part de payé. Une ligne offerte par une offre
 * cadeau n'en porte jamais.
 */
export function gesturedLinesOf(
  lines: readonly DeliveryNoteSourceLine[],
  quantities: readonly number[],
  departing: readonly DepartingQuantity[],
  gestures: readonly DepartingGesture[],
  reduced: (line: DeliveryNoteSourceLine, quantity: number) => DeliveryNoteSourceLine,
): readonly DeliveryNoteSourceLine[] {
  const gestured = gesturedBySku(gestures);
  // Ce qui reste au prix de la commande, par article, puis les gestes en file.
  const atOrderPrice = new Map(
    departing.map((line) => [line.sku, paidIn(line) - (gestured.get(line.sku) ?? 0)]),
  );
  const queue = [...gestures]
    .sort((left, right) => left.rank - right.rank)
    .map((gesture) => ({ gesture, left: gesture.quantity }));
  return lines.flatMap((line, index) => {
    const quantity = quantities[index] ?? 0;
    if (line.gift === true || !gestured.has(line.sku)) {
      return [reduced(line, quantity)];
    }
    const normal = Math.min(atOrderPrice.get(line.sku) ?? 0, quantity);
    atOrderPrice.set(line.sku, (atOrderPrice.get(line.sku) ?? 0) - normal);
    const segments = segmentsOf(line.sku, normal, quantity - normal, queue);
    return splitLine(line, quantity, segments, reduced);
  });
}

function segmentsOf(
  sku: string,
  normal: number,
  toGesture: number,
  queue: { readonly gesture: DepartingGesture; left: number }[],
): readonly LineSegment[] {
  const segments: LineSegment[] = normal > 0 ? [{ quantity: normal, gesture: null }] : [];
  let rest = toGesture;
  for (const entry of queue) {
    const taken = entry.gesture.sku === sku ? Math.min(entry.left, rest) : 0;
    if (taken > 0) {
      segments.push({ quantity: taken, gesture: entry.gesture });
      entry.left -= taken;
      rest -= taken;
    }
  }
  return segments;
}

function splitLine(
  line: DeliveryNoteSourceLine,
  quantity: number,
  segments: readonly LineSegment[],
  reduced: (line: DeliveryNoteSourceLine, quantity: number) => DeliveryNoteSourceLine,
): readonly DeliveryNoteSourceLine[] {
  if (segments.length === 0) {
    return [reduced(line, quantity)];
  }
  const shares = sharedOptionsOf(departingOptionChoices(line, quantity), segments);
  return segments.map((segment, index) => {
    const priced =
      segment.gesture === null
        ? reduced(line, segment.quantity)
        : atGesturePrice(line, segment.quantity, segment.gesture);
    return line.optionChoices === undefined
      ? priced
      : { ...priced, optionChoices: shares[index] ?? [] };
  });
}

function atGesturePrice(
  line: DeliveryNoteSourceLine,
  quantity: number,
  gesture: DepartingGesture,
): DeliveryNoteSourceLine {
  const { unitPriceMillicents } = gesture;
  const htCents = lineTotalCents(unitPriceMillicents, saleQuantity(quantity, line.saleUnit));
  return {
    ...line,
    quantity,
    unitPriceMillicents,
    lineTotalCents: htCents,
    // L'étiquette d'une pièce, ou d'un kilo au poids : l'arrondi de la passation.
    unitPriceTtcCents:
      line.unitPriceTtcCents === null
        ? null
        : ttcCentsOf(lineTotalCents(unitPriceMillicents, pieces(1)), line.vatRate),
    lineTotalTtcCents: line.lineTotalTtcCents === null ? null : ttcCentsOf(htCents, line.vatRate),
    gesture: lineGestureOf(gesture),
  };
}

/** L'image du geste sur sa ligne : la forme de `order_lines.pricing_gesture`. */
function lineGestureOf(gesture: DepartingGesture): DeliveryNoteLineGesture {
  return {
    mode: gesture.mode,
    ...(gesture.value === null ? {} : { value: gesture.value }),
    chainUnitMillicents: gesture.chainUnitMillicents,
    reasonCode: gesture.reasonCode,
  };
}

/**
 * Les options de la ligne, part par part : groupe par groupe, chaque part en
 * prend au plus sa quantité, dans l'ordre. Rien n'est recopié ni perdu : un
 * groupe ne compte jamais plus que la ligne.
 */
function sharedOptionsOf(
  options: readonly DeliveryNoteLineOption[],
  segments: readonly LineSegment[],
): readonly (readonly DeliveryNoteLineOption[])[] {
  const left = options.map((option) => option.quantity);
  return segments.map((segment) => {
    const room = new Map<string, number>();
    return options.flatMap((option, index) => {
      const free = room.get(option.group) ?? segment.quantity;
      const taken = Math.min(free, left[index] ?? 0);
      room.set(option.group, free - taken);
      left[index] = (left[index] ?? 0) - taken;
      return taken === 0 ? [] : [{ ...option, quantity: taken }];
    });
  });
}
