import type { Prisma } from "../../../platform/database/client/client.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";
import type { InvoiceableOrder } from "../domain/services/monthly-invoicing.js";
import {
  accountOrderWhere,
  billableOrderWhere,
  unsettledWhere,
} from "./billable-order-criterion.js";
import { DETAIL_CHUNK, HEAD_CHUNK, inChunks } from "./in-chunks.js";
import { INVOICEABLE_ORDER_SELECT, toInvoiceableOrder } from "./invoiceable-order.mapper.js";
import { AWAITING_QUOTE_STATE } from "./prisma-period-quote.repository.js";

/** `AAAA-MM-JJ`. */
const DAY_LENGTH = 10;

/**
 * Un compte ouvert au comptoir n'est pas un payeur du mois tant que le
 * commerce ne l'a pas converti (`plan-comptes-du-comptoir.md`, § 6.2) : sans
 * SIREN ni adresse, il bloquerait la clôture des autres. Écarté ici, par son
 * statut, dans la requête.
 */
const MONTHLY_PAYER_COMPANY = {
  status: { not: "counter_opened" },
} as const satisfies Prisma.CompanyWhereInput;

/** Ce qu'on lit d'un bon de l'assiette : ce que la facture lit, et le jour de son solde. */
const INVOICING_BASE_SELECT = {
  ...INVOICEABLE_ORDER_SELECT,
  settledOn: true,
} as const satisfies Prisma.OrderSelect;

/** Un bon de l'assiette de l'émission, et le jour (Paris) de son solde. */
export interface InvoicingBaseOrder {
  readonly order: InvoiceableOrder;
  /** `AAAA-MM-JJ` ; `null` : remis, pas soldé. */
  readonly settledOn: string | null;
}

/**
 * **L'assiette de la facture par période, lue une fois et partagée** — par
 * l'émission (`PrismaMonthlyInvoicingReader.uninvoicedOrders`), par la vue
 * par clôture et par le pointage (`le-pointage-et-les-rattrapages.md`,
 * B2) : deux copies finiraient par ne plus prendre les mêmes bons.
 *
 * - les bons SOLDÉS de la fenêtre (`billableOrderWhere`) **et** les remis non
 *   soldés (`unsettledWhere`), marqués : le bloqueur d'émission les nomme au
 *   lieu de les taire (plan E6c2, § 1) ;
 * - les comptes ouverts au comptoir écartés ;
 * - les bons déjà portés par une 380, ou rangés dans un devis de période en
 *   attente (P2 bis), retirés : `invoice_order` n'a pas de relation vers
 *   `orders` (l'id est opaque), deux lectures jointes en mémoire — c'est ici
 *   que « jamais facturé » se juge (lot ZL) ;
 * - du plus ancien au plus récent (passation, puis numéro).
 */
export async function readInvoicingBase(
  prisma: PrismaService,
  from: Date,
  to: Date,
): Promise<readonly InvoicingBaseOrder[]> {
  const where = { OR: [billableOrderWhere(from, to), unsettledWhere(from, to)] };
  // Les identifiants d'abord : presque toute la fenêtre est déjà facturée, et le
  // détail d'un bon (lignes, envois, remises) est le gros de la lecture.
  const window = await prisma.order.findMany({
    where: { ...where, company: MONTHLY_PAYER_COMPANY },
    select: { id: true },
  });
  const ids = window.map((order) => order.id);
  const [invoiced, quoted] = await Promise.all([
    invoicedAmong(prisma, ids),
    quotedAmong(prisma, ids),
  ]);
  const taken = new Set([...invoiced, ...quoted]);
  const orders = await inChunks(
    ids.filter((id) => !taken.has(id)),
    DETAIL_CHUNK,
    (chunk) => readOrders(prisma, { AND: [where, { id: { in: chunk } }] }),
  );
  return untaken(orders.sort(byPlacement), taken);
}

/** Du plus ancien au plus récent : l'ordre de tous les bons, pas de chaque paquet. */
function byPlacement(left: BaseRow, right: BaseRow): number {
  return (
    left.createdAt.getTime() - right.createdAt.getTime() ||
    left.orderNumber.localeCompare(right.orderNumber)
  );
}

/**
 * La même assiette, sans fenêtre, pour ces bons seulement : soldés, ou remis
 * non soldés. Ce que le pointage juge sous son verrou.
 */
export async function readInvoicingBaseAmong(
  prisma: PrismaService,
  orderIds: readonly string[],
): Promise<readonly InvoicingBaseOrder[]> {
  if (orderIds.length === 0) {
    return [];
  }
  const orders = await readOrders(prisma, {
    id: { in: [...orderIds] },
    AND: [accountOrderWhere(), { receivedOn: { not: null } }],
  });
  const ids = orders.map((order) => order.id);
  // Séquentiel, pas `Promise.all` : lu sous le verrou du pointage, dans une
  // unité de travail, les lectures partageraient le client de la transaction,
  // que `pg` file en silence.
  const invoiced = await invoicedAmong(prisma, ids);
  const quoted = await quotedAmong(prisma, ids);
  return untaken(orders, new Set([...invoiced, ...quoted]));
}

type BaseRow = Prisma.OrderGetPayload<{ select: typeof INVOICING_BASE_SELECT }>;

function readOrders(prisma: PrismaService, where: Prisma.OrderWhereInput): Promise<BaseRow[]> {
  return prisma.order.findMany({
    where: { ...where, company: MONTHLY_PAYER_COMPANY },
    orderBy: [{ createdAt: "asc" }, { orderNumber: "asc" }],
    select: INVOICING_BASE_SELECT,
  });
}

async function invoicedAmong(prisma: PrismaService, ids: readonly string[]): Promise<string[]> {
  const rows = await inChunks(ids, HEAD_CHUNK, (chunk) =>
    prisma.invoiceOrder.findMany({
      where: { orderId: { in: chunk }, invoiceType: COMMERCIAL_INVOICE },
      select: { orderId: true },
    }),
  );
  return rows.map((row) => row.orderId);
}

/**
 * Rangée dans un devis de période en attente (P2 bis) : sa facture naîtra du
 * devis, la période suivante ne la reprend pas. Un devis facturé n'a pas à
 * être lu : sa facture porte déjà ses commandes.
 */
async function quotedAmong(prisma: PrismaService, ids: readonly string[]): Promise<string[]> {
  const rows = await inChunks(ids, HEAD_CHUNK, (chunk) =>
    prisma.periodQuoteOrder.findMany({
      where: { orderId: { in: chunk }, quoteState: AWAITING_QUOTE_STATE },
      select: { orderId: true },
    }),
  );
  return rows.map((row) => row.orderId);
}

function untaken(
  orders: readonly BaseRow[],
  taken: ReadonlySet<string>,
): readonly InvoicingBaseOrder[] {
  return orders.flatMap((order) =>
    order.companyId === null || taken.has(order.id)
      ? []
      : [
          {
            order: toInvoiceableOrder(order, order.companyId),
            // `@db.Date` : minuit UTC, dont la date ISO EST le jour de Paris.
            settledOn: order.settledOn?.toISOString().slice(0, DAY_LENGTH) ?? null,
          },
        ],
  );
}
