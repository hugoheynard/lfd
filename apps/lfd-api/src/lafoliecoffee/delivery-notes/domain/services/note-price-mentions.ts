import type { ClientNote, ClientNoteLine } from "@lfd/backoffice-contracts";
import type { OrderLinePricingTrace } from "@lfd/contracts";

import { promotionPriceDiscountOf } from "../../../../invoicing/channels/body/index.js";
import {
  gestureMention,
  promotionBeforeGestureMention,
} from "../../../orders/supplement/domain/services/gesture-wording.js";

/**
 * **Ce que le BL dit du prix sous une ligne à geste commercial**
 * (`documentation/comptabilite/facturation/plan-geste-commercial.md`, § 5) —
 * pur. Le bon du complément `gesture` dit, sous chaque ligne, la promotion
 * s'il y en a une (avec sa part), puis le geste ; le motif interne ne
 * s'imprime jamais.
 *
 * Seules les lignes À GESTE reçoivent une mention : toute autre ligne de BL
 * — et toute version déjà figée — se rend au bit près comme avant.
 */

/** Une ligne de commande, réduite à ce qu'il faut pour la reconnaître et lire son geste. */
export interface PricedOrderLine {
  readonly sku: string;
  readonly unitPriceMillicents: number;
  readonly pricing: OrderLinePricingTrace | null;
}

/** Les mentions d'une ligne de commande, et la clé qui la relie à la ligne de BL. */
export interface LinePriceMentions {
  readonly sku: string;
  readonly unitPriceMillicents: number;
  readonly mentions: readonly string[];
}

/** Les mentions des lignes à geste de la commande ; `[]` sans geste. */
export function linePriceMentionsOf(lines: readonly PricedOrderLine[]): LinePriceMentions[] {
  return lines.flatMap((line) => {
    const gesture = line.pricing?.gesture ?? null;
    if (line.pricing === null || gesture === null) {
      return [];
    }
    const promotion = promotionPriceDiscountOf(
      { ...line.pricing, gestureChainUnitMillicents: gesture.chainUnitMillicents },
      line.unitPriceMillicents,
    );
    const said =
      promotion === null
        ? []
        : [
            promotionBeforeGestureMention(
              promotion.labels,
              promotion.grossUnitPriceMillicents,
              gesture.chainUnitMillicents,
            ),
          ];
    return [
      {
        sku: line.sku,
        unitPriceMillicents: line.unitPriceMillicents,
        mentions: [...said, gestureMention(gesture)],
      },
    ];
  });
}

/**
 * Le BL client, chaque ligne à geste portant ses mentions : la ligne de BL
 * recopie la ligne de commande au même article et au même prix (comme la
 * remise de la facture, `priceDiscountOfNoteLine`).
 */
export function withPriceMentions(
  note: ClientNote,
  mentions: readonly LinePriceMentions[],
): ClientNote {
  if (mentions.length === 0) {
    return note;
  }
  return { ...note, lines: note.lines.map((line) => withLineMentions(line, mentions)) };
}

function withLineMentions(
  line: ClientNoteLine,
  mentions: readonly LinePriceMentions[],
): ClientNoteLine {
  const found = mentions.find(
    (m) => m.sku === line.sku && m.unitPriceMillicents === line.unitPriceMillicents,
  );
  return found === undefined ? line : { ...line, priceMentions: found.mentions };
}
