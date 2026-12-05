import { Injectable } from "@nestjs/common";

import { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  CollectionCandidatesReader,
  type CollectableOrder,
} from "../domain/ports/collection-candidates.reader.js";
import type { CollectionCalendarReader } from "../domain/ports/collection-calendar.reader.js";
import type { CompanyNamesReader } from "../domain/ports/company-names.reader.js";
import type { CountedLotInputsReader } from "../domain/ports/counted-lot-inputs.reader.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";
import { invoiceCollectionMeansOf } from "./invoice-collection-means.js";
import type { BillingFollow } from "../domain/ports/statement-billing.reader.js";
import type { CollectableInvoice } from "../domain/services/collection-assembly.js";
import type { CollectionFormName } from "../domain/value-objects/collection-form.js";
import type { SepaScheme } from "../domain/value-objects/sepa-scheme.js";
import { billableOrderWhere } from "./billable-order-criterion.js";
import {
  BILLABLE_INVOICE_ORDER_SELECT,
  toBillableInvoiceOrder,
} from "./billable-invoice-order.mapper.js";
import { toOrderCollectionState } from "./order-collection.mapper.js";
import { LIVE_BATCH_STATUS } from "./live-batch-status.js";

/** `AAAA-MM-JJ` d'une colonne `@db.Date` (minuit UTC). */
const DAY_LENGTH = 10;

/** Les états qu'une constitution reprend : l'absence de ligne compte comme `due`. */
const OPEN_STATES = ["due", "excluded"] as const;

/**
 * Ce que lit la constitution d'un lot — trois ports (candidats, calendrier,
 * sites et mandats consommés), un seul adaptateur lié par `useExisting`. Le critère de l'assiette est celui de
 * `billable-order-criterion.ts` — écrit une fois, partagé avec l'aperçu et le
 * relevé.
 *
 * `order_collection` n'a pas de relation Prisma vers `orders` (l'id est
 * opaque) : deux lectures, jointes en mémoire.
 */
@Injectable()
export class PrismaCollectionCandidatesReader
  extends CollectionCandidatesReader
  implements CollectionCalendarReader, CountedLotInputsReader, CompanyNamesReader
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly headers: InvoiceHeaders,
  ) {
    super();
  }

  async floor(): Promise<Date | null> {
    const row = await this.prisma.collectionFloor.findFirst({ where: { id: true } });
    return row?.floorAt ?? null;
  }

  async collectableOrderIds(floor: Date, closesAt: Date): Promise<readonly string[]> {
    const rows = await this.prisma.order.findMany({
      where: billableOrderWhere(floor, closesAt),
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async collectableOrders(
    floor: Date,
    closesAt: Date,
    orderIds: readonly string[],
  ): Promise<readonly CollectableOrder[]> {
    const orders = await this.prisma.order.findMany({
      where: { ...billableOrderWhere(floor, closesAt), id: { in: [...orderIds] } },
      orderBy: [{ createdAt: "asc" }, { orderNumber: "asc" }],
      // Une seule lecture rend aussi ce que le bon a figé pour sa facture.
      select: {
        ...BILLABLE_INVOICE_ORDER_SELECT,
        id: true,
        companyId: true,
        billedCompanyId: true,
        settledOn: true,
      },
    });
    const ids = orders.map((order) => order.id);
    const [states, later] = await Promise.all([
      this.prisma.orderCollection.findMany({ where: { orderId: { in: ids } } }),
      this.invoicedAfter(ids, closesAt),
    ]);
    const stateOf = new Map(states.map((row) => [row.orderId, row]));
    return orders.flatMap((order) => {
      const state = stateOf.get(order.id);
      // `settledOn` est posé sur toute l'assiette (`billableOrderWhere`) ; le
      // garde ne sert que le type.
      // Ce qui est prélevé est ce qui est parti : le montant facturable (E6c2).
      const frozen = toBillableInvoiceOrder(order);
      // Un bon à montant facturable nul n'a rien à régler : jamais au lot.
      if (
        order.companyId === null ||
        order.settledOn === null ||
        later.has(order.id) ||
        frozen.totalCents === 0 ||
        (state !== undefined && !isOpen(state.state))
      ) {
        return [];
      }
      return [
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          companyId: order.companyId,
          placedAt: order.createdAt,
          settledOn: order.settledOn.toISOString().slice(0, DAY_LENGTH),
          billedCompanyId: order.billedCompanyId,
          totalCents: frozen.totalCents,
          frozen,
          collection: state === undefined ? null : toOrderCollectionState(state),
        },
      ];
    });
  }

  /**
   * Les bons portés par une facture d'une période qui se clôt APRÈS ce lot :
   * livrés avant sa clôture mais constatés après l'émission, ils sont dans la
   * facture suivante et se prélèvent avec elle (« le relevé suit la facture »,
   * Hugo 2026-10-22). Sans ce filtre, un lot constitué en retard prendrait
   * une partie de la facture suivante et l'écarterait en `invoice_split`.
   */
  private async invoicedAfter(
    orderIds: readonly string[],
    closesAt: Date,
  ): Promise<ReadonlySet<string>> {
    // L'issue de clôture porte sa facture : la jointure reste dans la comptabilité.
    const rows = await this.prisma.$queryRaw<readonly { readonly order_id: string }[]>`
      SELECT io."order_id"
        FROM "public"."invoice_order" io
        JOIN "public"."invoice_monthly_outcome" mo ON mo."invoice_id" = io."invoice_id"
       WHERE io."order_id" = ANY(${[...orderIds]}::text[])
         AND io."invoice_type" = ${COMMERCIAL_INVOICE}
         AND mo."period_closes_at" > ${closesAt}`;
    return new Set(rows.map((row) => row.order_id));
  }

  async billingFollowsOf(companyIds: readonly string[]): Promise<readonly BillingFollow[]> {
    const rows = await this.prisma.companyFollow.findMany({
      where: { companyId: { in: [...companyIds] }, aspect: "billing" },
      select: {
        companyId: true,
        parentId: true,
        validFrom: true,
        validTo: true,
        parent: { select: { raisonSociale: true } },
      },
    });
    return rows.map((row) => ({
      companyId: row.companyId,
      payerId: row.parentId,
      payerName: row.parent.raisonSociale,
      validFrom: row.validFrom,
      validTo: row.validTo,
    }));
  }

  async collectionFormsAt(
    companyIds: readonly string[],
    at: Date,
  ): Promise<ReadonlyMap<string, CollectionFormName>> {
    const rows = await this.prisma.companyCollectionForm.findMany({
      where: {
        companyId: { in: [...companyIds] },
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
      },
      select: { companyId: true, form: true },
    });
    return new Map(rows.map((row) => [row.companyId, row.form]));
  }

  async companyNames(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const rows = await this.prisma.company.findMany({
      where: { id: { in: [...companyIds] } },
      select: { id: true, raisonSociale: true },
    });
    return new Map(rows.map((row) => [row.id, row.raisonSociale]));
  }

  async consumedMandates(mandateIds: readonly string[]): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.collectionBatchLine.findMany({
      where: { mandateId: { in: [...mandateIds] }, batch: { status: "deposited" } },
      select: { mandateId: true },
      distinct: ["mandateId"],
    });
    return new Set(rows.map((row) => row.mandateId));
  }

  async previousClosure(legalEntityId: string, before: Date): Promise<Date | null> {
    const row = await this.prisma.collectionBatch.findFirst({
      where: { legalEntityId, status: LIVE_BATCH_STATUS, cycleClosesAt: { lt: before } },
      orderBy: { cycleClosesAt: "desc" },
      select: { cycleClosesAt: true },
    });
    return row?.cycleClosesAt ?? null;
  }

  async invoicingFloor(): Promise<Date | null> {
    const row = await this.prisma.invoicingFloor.findFirst({ where: { id: true } });
    return row?.floorAt ?? null;
  }

  async invoicesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, CollectableInvoice>> {
    // Les bons → leurs factures dans `invoice_order`, puis tous les bons de
    // ces factures ; la tête au canal de la facture.
    const invoiced = await this.prisma.invoiceOrder.findMany({
      where: { orderId: { in: [...orderIds] }, invoiceType: COMMERCIAL_INVOICE },
      select: { invoiceId: true },
    });
    const links = await this.prisma.invoiceOrder.findMany({
      where: { invoiceId: { in: invoiced.map((link) => link.invoiceId) } },
      select: { invoiceId: true, orderId: true },
      orderBy: { position: "asc" },
    });
    const nothingDue = await this.nothingDueAmong(links.map((link) => link.orderId));
    const rows = (await this.headers.byIds(links.map((link) => link.invoiceId))).map((header) => ({
      ...header,
      orders: links.filter((link) => link.invoiceId === header.id),
    }));
    const byOrder = new Map<string, CollectableInvoice>();
    for (const row of rows) {
      const invoice: CollectableInvoice = {
        invoiceId: row.id,
        number: row.number,
        totalCents: row.totalTtcCents,
        orderIds: row.orders.map((order) => order.orderId),
        collectableOrderIds: row.orders
          .map((order) => order.orderId)
          .filter((orderId) => !nothingDue.has(orderId)),
        means: invoiceCollectionMeansOf(row),
      };
      for (const orderId of invoice.orderIds) {
        byOrder.set(orderId, invoice);
      }
    }
    return byOrder;
  }

  /** Les bons qui n'ont rien à régler : leur ligne est `nothing_due`. */
  private async nothingDueAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.orderCollection.findMany({
      where: { orderId: { in: [...orderIds] }, state: "nothing_due" },
      select: { orderId: true },
    });
    return new Set(rows.map((row) => row.orderId));
  }

  async liveSchemes(legalEntityId: string, closesAt: Date): Promise<readonly SepaScheme[]> {
    const rows = await this.prisma.collectionBatch.findMany({
      where: { legalEntityId, status: LIVE_BATCH_STATUS, cycleClosesAt: closesAt },
      select: { scheme: true },
    });
    return rows.map((row) => row.scheme);
  }
}

function isOpen(state: string): boolean {
  return OPEN_STATES.some((open) => open === state);
}
