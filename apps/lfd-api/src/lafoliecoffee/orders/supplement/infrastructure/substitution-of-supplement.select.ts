import type { AdminOrderCatchUp } from "@lfd/contracts";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { preparedLinesOf } from "../../domain/services/prepared-lines.js";
import { PREPARED_GIFT_SELECT, preparedGiftOf } from "../../infrastructure/order-gift.columns.js";
import type { SubstitutedArticle } from "../domain/ports/order-substitutions.reader.js";

/**
 * **Ce qu'un complément remplace, lu avec la commande** — la sélection et sa
 * traduction que les commandes publient pour la facture du mois
 * (`plan-prix-du-remplacement.md`, § 2.3 bis) : la facture lit les bons par
 * UNE requête, et la relation `supplementOf` y entre sans second aller-retour.
 * Mêmes règles que `PrismaOrderSubstitutionsReader` : les paires
 * rangées, sinon les colonnes du lien (un lien d'avant les paires), chaque
 * article nommé comme la commande d'origine le porte.
 */

/** La sorte d'un lien de remplacement (CHECK `order_supplement_kind_known`). */
const SUBSTITUTION = "substitution";
/** La sorte d'un lien « article en plus » (même CHECK). */
const SUPPLEMENT = "supplement";
/** La sorte d'un lien de geste commercial (même CHECK). */
export const GESTURE_SUPPLEMENT_KIND = "gesture";

const NAMED_LINE_SELECT = { sku: true, productNameSnapshot: true, quantity: true } as const;

/** La relation `Order.supplementOf`, réduite à ce que dit la remise de plafond. */
export const SUBSTITUTION_OF_SUPPLEMENT_SELECT = {
  select: {
    kind: true,
    originOrderId: true,
    replacedSku: true,
    replacedQuantity: true,
    replacedSaleUnit: true,
    replacedPairs: {
      orderBy: { rank: "asc" },
      select: { replacedSku: true, replacedQuantity: true, replacedSaleUnit: true },
    },
    originOrder: {
      select: {
        orderNumber: true,
        lines: { select: NAMED_LINE_SELECT },
        gift: PREPARED_GIFT_SELECT,
      },
    },
  },
} as const satisfies Prisma.Order$supplementOfArgs;

type SupplementOfRow = Prisma.OrderSupplementGetPayload<typeof SUBSTITUTION_OF_SUPPLEMENT_SELECT>;

/** Ce qu'un complément de remplacement remplace, et sur quelle commande. */
export interface SupplementSubstitution {
  readonly originOrderNumber: string;
  /** Dans l'ordre de la saisie ; un au moins. */
  readonly replaced: readonly SubstitutedArticle[];
}

/** Une ligne de commande nommée. */
interface NamedLine {
  readonly sku: string;
  readonly productNameSnapshot: string;
}

/**
 * Le remplacement que ce complément porte ; `null` pour une commande qui
 * n'est pas un complément de remplacement, ou un lien qui ne dit pas ce qu'il
 * remplace (la base l'interdit : la facture se tait plutôt que d'inventer).
 */
export function supplementSubstitutionOf(
  row: SupplementOfRow | null,
): SupplementSubstitution | null {
  if (row?.kind !== SUBSTITUTION) {
    return null;
  }
  const lines = preparedLinesOf(row.originOrder.lines, preparedGiftOf(row.originOrder.gift));
  const replaced =
    row.replacedPairs.length > 0
      ? row.replacedPairs.map((pair) =>
          namedArticleOf(lines, pair.replacedSku, pair.replacedQuantity, pair.replacedSaleUnit),
        )
      : columnsArticle(row, lines);
  return replaced.length === 0
    ? null
    : { originOrderNumber: row.originOrder.orderNumber, replaced };
}

/**
 * L'origine d'un complément « article en plus » ; `null` pour une commande qui
 * n'en est pas un (un remplacement se lit par {@link supplementSubstitutionOf}).
 */
export function supplementOriginOf(
  row: SupplementOfRow | null,
): { readonly originOrderNumber: string } | null {
  return row?.kind === SUPPLEMENT ? { originOrderNumber: row.originOrder.orderNumber } : null;
}

/**
 * L'origine d'un complément de geste commercial ; `null` pour une commande qui
 * n'en est pas un. Ses lignes ne se regroupent avec aucune autre
 * (`le-geste-commercial.md`).
 */
export function supplementGestureOriginOf(
  row: SupplementOfRow | null,
): { readonly originOrderNumber: string } | null {
  return row?.kind === GESTURE_SUPPLEMENT_KIND
    ? { originOrderNumber: row.originOrder.orderNumber }
    : null;
}

/**
 * Le rattrapage qu'une commande de la liste de l'équipe porte — des articles en
 * plus ou remplacés ; `null` pour une commande ordinaire ou un geste commercial,
 * que la liste nomme à part.
 */
export function catchUpOf(
  row: { readonly kind: string; readonly originOrder: { readonly orderNumber: string } } | null,
): AdminOrderCatchUp | null {
  if (row?.kind !== SUPPLEMENT && row?.kind !== SUBSTITUTION) {
    return null;
  }
  return { kind: row.kind, originOrderNumber: row.originOrder.orderNumber };
}

function columnsArticle(
  row: SupplementOfRow,
  lines: readonly NamedLine[],
): readonly SubstitutedArticle[] {
  const { replacedSku, replacedQuantity, replacedSaleUnit } = row;
  if (replacedSku === null || replacedQuantity === null || replacedSaleUnit === null) {
    return [];
  }
  return [namedArticleOf(lines, replacedSku, replacedQuantity, replacedSaleUnit)];
}

/** L'article nommé comme sa commande le porte ; son SKU s'il n'y figure pas. */
export function namedArticleOf(
  lines: readonly NamedLine[],
  sku: string,
  quantity: number,
  saleUnit: string,
): SubstitutedArticle {
  const named = lines.find((line) => line.sku === sku);
  return {
    sku,
    productName: named?.productNameSnapshot ?? sku,
    quantity,
    saleUnit: saleUnit === "weight" ? "weight" : "piece",
  };
}

/**
 * La commande AVEC laquelle un complément part — son origine, qu'il soit un
 * remplacement ou un article en plus ; `null` pour une commande qui n'est pas
 * un complément. Le complément n'a pas de retrait à lui : il est remis avec
 * l'origine, et c'est le retrait de l'origine qui l'atteste.
 */
export function supplementOriginOrderIdOf(row: SupplementOfRow | null): string | null {
  return row?.originOrderId ?? null;
}
