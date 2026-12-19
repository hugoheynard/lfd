import {
  DOSSIER_PUBLIC_PICKUP_LAYOUTS,
  type ProvisionalPrintPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import type { ProvisionalChoice } from "../domain/entities/provisional-print.js";
import { DOSSIER_PARTS } from "../domain/services/day-dossier-selection.js";
import { dossierCopiesSchema } from "./dossier-selection.query-schema.js";

/**
 * **Ce que la fenêtre coche pour une impression provisoire** — la forme
 * seulement : qu'une commande ou un rayon soit au jour, qu'un tirage #N
 * existe, c'est le domaine qui le dit.
 *
 * - `parts` : les parties du dossier, au moins une ;
 * - `groups` : `"all"`, ou les libellés de rayons ou de postes cochés ;
 * - `orders` : toutes (`all`), nouvelles ou modifiées depuis le tirage `run`
 *   (`since`), ou celles cochées (`chosen`) ;
 * - `copies` : les exemplaires par partie, absent : les nombres par défaut ;
 * - `layout` : le format des retraits particuliers, absent : celui de la maison.
 */
export const provisionalPrintPayloadSchema = z.object({
  parts: z.array(z.enum(DOSSIER_PARTS)).min(1, "cochez au moins une partie"),
  groups: z.union([
    z.literal("all"),
    z.array(z.string().trim().min(1)).min(1, "cochez au moins un rayon ou un poste"),
  ]),
  orders: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("all") }),
    z.object({ kind: z.literal("since"), run: z.number().int().min(1) }),
    z.object({
      kind: z.literal("chosen"),
      orderIds: z.array(z.string().min(1)).min(1, "cochez au moins une commande"),
    }),
  ]),
  copies: dossierCopiesSchema.optional(),
  layout: z.enum(DOSSIER_PUBLIC_PICKUP_LAYOUTS).optional(),
});

/**
 * Le corps lu : celui du contrat, plus la partie `pickupTable`, que la
 * fenêtre servie ne connaît pas encore (elle arrive avec son écran).
 */
export type ProvisionalPrintBody = z.infer<typeof provisionalPrintPayloadSchema>;

export type { ProvisionalPrintPayload };

/** Le choix du domaine. */
export function provisionalChoiceOf(payload: ProvisionalPrintBody): ProvisionalChoice {
  const { orders } = payload;
  return {
    parts: new Set(payload.parts),
    groups: payload.groups === "all" ? "all" : new Set(payload.groups),
    orders:
      orders.kind === "chosen" ? { kind: "chosen", orderIds: new Set(orders.orderIds) } : orders,
    ...(payload.copies === undefined ? {} : { copies: payload.copies }),
    ...(payload.layout === undefined ? {} : { layout: payload.layout }),
  };
}
