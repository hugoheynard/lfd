import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";
import { separationIsNeutral } from "../domain/services/separate-invoices.js";
import { NO_SEPARATE_ORDER_COLUMN } from "./prisma-monthly-invoice-outcomes.js";
import { payerCommitmentSheetsOf } from "./prisma-order-budget-commitments.readers.js";

/** Ce qu'on lit d'un refus rangé pour savoir s'il tient encore. */
interface StoredRefusal {
  readonly payerCompanyId: string;
  readonly budgetCommitmentNumber: string;
  readonly budgetCommitmentServiceCode: string;
  readonly separateOrderId: string;
}

/**
 * **E10 — un blocage sans commande ne s'affiche plus.** Un refus est rangé sous
 * sa clé (payeur, mandat, engagement, commande à part) ; quand l'engagement ou
 * la marque « à part » de ses bons a changé depuis, ou que sa commande est
 * annulée, la clé n'en porte plus aucun, et le refus resterait à l'écran pour
 * toujours (l'issue finale ne s'efface pas, elle reste en base).
 *
 * Il est caché quand, parmi les bons non facturés du payeur passés avant la
 * clôture, aucun ne porte sa clé ET qu'au moins un porte un engagement ou une
 * marque — ou que le refus en portait un. Un payeur privé sans commande à part
 * n'a ni l'un ni l'autre : ses refus s'affichent tous.
 *
 * Les marques d'un payeur sur devis de période ne valent rien : elles se
 * lisent comme à l'émission, neutralisées.
 */
export async function stillCarriedRefusals<T extends StoredRefusal>(
  prisma: PrismaService,
  blocked: readonly T[],
  periodClosesAt: Date,
): Promise<readonly T[]> {
  const payers = [...new Set(blocked.map((row) => row.payerCompanyId))];
  if (payers.length === 0) {
    return [];
  }
  const keys = await carriedKeysOf(prisma, payers, periodClosesAt);
  return blocked.filter((row) => {
    const carried = keys.get(row.payerCompanyId) ?? new Set<string>();
    const own = refusalKey(
      row.budgetCommitmentNumber,
      row.budgetCommitmentServiceCode,
      row.separateOrderId,
    );
    const anyMark = [...carried].some((key) => key !== USUAL_KEY);
    return carried.has(own) || (own === USUAL_KEY && !anyMark);
  });
}

/** Les clés que portent les bons non facturés de ces payeurs, passés avant la clôture. */
async function carriedKeysOf(
  prisma: PrismaService,
  payers: readonly string[],
  periodClosesAt: Date,
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
  const orders = await prisma.order.findMany({
    where: {
      createdAt: { lt: periodClosesAt },
      status: { not: "cancelled" },
      OR: [
        { billedCompanyId: { in: [...payers] } },
        { billedCompanyId: null, companyId: { in: [...payers] } },
      ],
    },
    select: {
      id: true,
      companyId: true,
      billedCompanyId: true,
      budgetCommitmentNumber: true,
      budgetCommitmentServiceCode: true,
      separateInvoiceOrderId: true,
    },
  });
  const [invoiced, sheets] = await Promise.all([
    prisma.invoiceOrder.findMany({
      where: { orderId: { in: orders.map((order) => order.id) }, invoiceType: COMMERCIAL_INVOICE },
      select: { orderId: true },
    }),
    payerCommitmentSheetsOf(prisma, payers),
  ]);
  const taken = new Set(invoiced.map((row) => row.orderId));
  const keys = new Map<string, Set<string>>();
  for (const order of orders.filter((candidate) => !taken.has(candidate.id))) {
    const payer = order.billedCompanyId ?? order.companyId ?? "";
    const separate = separationIsNeutral(payer, sheets) ? null : order.separateInvoiceOrderId;
    const set = keys.get(payer) ?? new Set<string>();
    set.add(
      refusalKey(
        order.budgetCommitmentNumber ?? "",
        order.budgetCommitmentServiceCode ?? "",
        separate ?? NO_SEPARATE_ORDER_COLUMN,
      ),
    );
    keys.set(payer, set);
  }
  return keys;
}

function refusalKey(number: string, serviceCode: string, separateOrderId: string): string {
  return JSON.stringify([number, serviceCode, separateOrderId]);
}

const USUAL_KEY = refusalKey("", "", NO_SEPARATE_ORDER_COLUMN);
