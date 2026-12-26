import { budgetCommitmentOf, COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";
import type { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { DossierBill } from "../domain/services/invoice-dossier-bills.js";
import { separationIsNeutral } from "../domain/services/separate-invoices.js";
import { separateOrderFieldOf } from "./prisma-monthly-invoice-outcomes.js";
import { payerCommitmentSheetsOf } from "./prisma-order-budget-commitments.readers.js";
import { separateOrdersNamed } from "./separate-orders-named.js";

/** Ce qu'on lit d'un bon pour savoir quelle facture le porte. */
interface BilledRow {
  readonly id: string;
  readonly companyId: string | null;
  readonly billedCompanyId: string | null;
  readonly budgetCommitmentNumber: string | null;
  readonly budgetCommitmentServiceCode: string | null;
  readonly separateInvoiceOrderId: string | null;
}

/** Une facture, sa commande à part encore par identifiant. */
interface UnnamedBill extends Omit<DossierBill, "separateOrder"> {
  readonly separateOrderId?: string;
}

/**
 * **La facture de chaque bon d'un dossier.** Émise : la pièce fait foi, et son
 * issue dit si elle est à part. À venir : l'engagement et la marque « à part »,
 * neutralisée comme à l'émission pour un payeur sur devis de période, et pour
 * un bon déjà rangé dans un devis.
 *
 * Le mandat n'entre pas dans une facture à venir : des sites sur leur propre
 * mandat se lisent ensemble jusqu'à l'émission, puis sur leur facture.
 */
export async function dossierBillsOf(
  prisma: PrismaService,
  headers: InvoiceHeaders,
  rows: readonly BilledRow[],
  quoted: ReadonlySet<string>,
): Promise<ReadonlyMap<string, DossierBill>> {
  const invoiced = await issuedBillsOf(
    prisma,
    headers,
    rows.map((row) => row.id),
  );
  const pending = rows.filter((row) => !invoiced.has(row.id));
  const sheets = await payerCommitmentSheetsOf(prisma, [...new Set(pending.map(payerOf))]);
  const bills = new Map<string, UnnamedBill>(invoiced);
  for (const row of pending) {
    const neutral = quoted.has(row.id) || separationIsNeutral(payerOf(row), sheets);
    bills.set(row.id, upcomingBillOf(row, neutral ? null : row.separateInvoiceOrderId));
  }
  const names = await separateOrdersNamed(
    prisma,
    [...bills.values()].flatMap(({ separateOrderId }) => separateOrderId ?? []),
  );
  return new Map([...bills].map(([orderId, bill]) => [orderId, namedBill(bill, names)]));
}

function payerOf(row: BilledRow): string {
  return row.billedCompanyId ?? row.companyId ?? "";
}

function upcomingBillOf(row: BilledRow, separateOrderId: string | null): UnnamedBill {
  const commitment = budgetCommitmentOf(
    row.budgetCommitmentNumber,
    row.budgetCommitmentServiceCode,
  );
  const number = commitment?.number ?? "";
  return {
    key: `upcoming:${JSON.stringify([number, commitment?.serviceCode ?? "", separateOrderId])}`,
    number: null,
    commitmentNumber: number === "" ? null : number,
    ...(separateOrderId === null ? {} : { separateOrderId }),
  };
}

/** Les bons portés par une facture émise, par identifiant de commande. */
async function issuedBillsOf(
  prisma: PrismaService,
  headers: InvoiceHeaders,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, UnnamedBill>> {
  const links = await prisma.invoiceOrder.findMany({
    where: { orderId: { in: [...orderIds] }, invoiceType: COMMERCIAL_INVOICE },
    select: { orderId: true, invoiceId: true },
  });
  if (links.length === 0) {
    return new Map();
  }
  const invoiceIds = [...new Set(links.map((link) => link.invoiceId))];
  const [found, outcomes] = await Promise.all([
    headers.byIds(invoiceIds),
    prisma.invoiceMonthlyOutcome.findMany({
      where: { invoiceId: { in: invoiceIds } },
      select: { invoiceId: true, separateOrderId: true },
    }),
  ]);
  const numbers = new Map(found.map((header) => [header.id, header.number]));
  const marks = new Map(outcomes.map((row) => [row.invoiceId, row.separateOrderId]));
  return new Map(
    links.map(({ orderId, invoiceId }) => [
      orderId,
      {
        key: `invoice:${invoiceId}`,
        number: numbers.get(invoiceId) ?? null,
        commitmentNumber: null,
        ...separateOrderFieldOf(marks.get(invoiceId) ?? ""),
      },
    ]),
  );
}

function namedBill(
  { separateOrderId, ...bill }: UnnamedBill,
  names: Awaited<ReturnType<typeof separateOrdersNamed>>,
): DossierBill {
  if (separateOrderId === undefined) {
    return bill;
  }
  const separateOrder = names.get(separateOrderId) ?? {
    orderId: separateOrderId,
    orderNumber: separateOrderId,
  };
  return { ...bill, separateOrder };
}
