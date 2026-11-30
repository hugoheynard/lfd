import { type AdminOrderSort, companyDisplayName } from "@lfd/contracts";

import type { Prisma } from "../../../platform/database/client/client.js";
import { customerLabelOf } from "./handover-order.query.js";

/** Le départage commun : la plus récente d'abord, puis l'id — un ordre total. */
const NEWEST_FIRST: Prisma.OrderOrderByWithRelationInput[] = [
  { createdAt: "desc" },
  { id: "desc" },
];

/**
 * L'ordre que la base sait tenir seule. Le client n'y est pas : son nom se
 * calcule (enseigne, sinon raison sociale, sinon la personne) et se trie en
 * mémoire, `customerSortKeyOf`.
 */
export const DATABASE_ORDER_BY: Readonly<
  Record<Exclude<AdminOrderSort, `customer_${string}`>, Prisma.OrderOrderByWithRelationInput[]>
> = {
  placed_desc: NEWEST_FIRST,
  placed_asc: [{ createdAt: "asc" }, { id: "asc" }],
  // Une commande sans jour (d'avant les créneaux) ne se range nulle part : en dernier.
  fulfillment_desc: [{ requestedDeliveryDate: { sort: "desc", nulls: "last" } }, ...NEWEST_FIRST],
  fulfillment_asc: [{ requestedDeliveryDate: { sort: "asc", nulls: "last" } }, ...NEWEST_FIRST],
};

export function isCustomerSort(
  sort: AdminOrderSort,
): sort is Extract<AdminOrderSort, `customer_${string}`> {
  return sort === "customer_asc" || sort === "customer_desc";
}

/** Ce qu'il faut lire pour ranger une commande par client. */
export const CUSTOMER_SORT_SELECT = {
  id: true,
  createdAt: true,
  company: { select: { raisonSociale: true, enseigne: true } },
  placedBy: { select: { email: true, firstName: true, lastName: true } },
} satisfies Prisma.OrderSelect;

type CustomerSortRow = Prisma.OrderGetPayload<{ select: typeof CUSTOMER_SORT_SELECT }>;

/** Le nom que la colonne Client affiche en premier : c'est lui qu'on range. */
function customerSortKeyOf(row: CustomerSortRow): string {
  return row.company === null ? customerLabelOf(row) : companyDisplayName(row.company);
}

const COLLATOR = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

/**
 * Les identifiants rangés par client, à la française (sans casse ni accent),
 * les commandes d'un même client de la plus récente à la plus ancienne.
 */
export function idsByCustomer(
  rows: readonly CustomerSortRow[],
  sort: Extract<AdminOrderSort, `customer_${string}`>,
): readonly string[] {
  const direction = sort === "customer_asc" ? 1 : -1;
  return [...rows]
    .map((row) => ({ row, key: customerSortKeyOf(row) }))
    .sort(
      (a, b) =>
        direction * COLLATOR.compare(a.key, b.key) ||
        b.row.createdAt.getTime() - a.row.createdAt.getTime() ||
        (a.row.id < b.row.id ? 1 : -1),
    )
    .map(({ row }) => row.id);
}
