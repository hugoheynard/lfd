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
import { unique } from "../application/unique-ids.js";
import type { FrozenInvoiceOrder } from "../domain/services/invoice-dossier.types.js";
import { LIVE_BATCH_STATUS } from "./live-batch-status.js";

/** `AAAA-MM-JJ` d'une colonne `@db.Date` (minuit UTC). */
const DAY_LENGTH = 10;

/** Les états qu'une constitution reprend : l'absence de ligne compte comme `due`. */
const OPEN_STATES = ["due", "excluded"] as const;

/** Par paquets : Postgres borne le nombre de paramètres d'une requête. */
const HEAD_CHUNK = 5_000;
/** Plus petit : un bon y vient avec ses lignes et ses envois. */
const DETAIL_CHUNK = 500;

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
    const closed = await this.closedAmong(orderIds);
    const orders = await this.openOrders(
      floor,
      closesAt,
      orderIds.filter((orderId) => !closed.has(orderId)),
    );
    const ids = orders.map((order) => order.id);
    const [stateOf, later, frozenOf] = await Promise.all([
      this.statesOf(ids),
      this.invoicedAfter(ids, closesAt),
      this.frozenOfUninvoiced(ids),
    ]);
    return orders.flatMap((order) => {
      const state = stateOf.get(order.id);
      // Les trois `null` sont exclus par l'assiette (`billableOrderWhere`) : les
      // gardes ne servent que le type. Un bon à montant facturable nul n'a rien
      // à régler : jamais au lot.
      if (
        order.companyId === null ||
        order.settledOn === null ||
        order.billableTotalCents === null ||
        order.billableTotalCents === 0 ||
        later.has(order.id) ||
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
          // Ce qui est prélevé est ce qui est parti : le montant facturable (E6c2).
          totalCents: order.billableTotalCents,
          frozen: frozenOf.get(order.id) ?? null,
          collection: state === undefined ? null : toOrderCollectionState(state),
        },
      ];
    });
  }

  /**
   * Les bons dont l'encaissement n'est plus ouvert : tout l'historique depuis
   * le plancher, dont on ne lit ainsi que l'identifiant.
   */
  private async closedAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.$queryRaw<readonly { readonly order_id: string }[]>`
      SELECT "order_id" FROM "public"."order_collection"
       WHERE "order_id" = ANY(${[...orderIds]}::text[])
         AND NOT ("state"::text = ANY(${[...OPEN_STATES]}::text[]))`;
    return new Set(rows.map((row) => row.order_id));
  }

  /** L'en-tête des bons, sans leurs lignes ; l'ordre est celui de tous, pas de chaque paquet. */
  private async openOrders(floor: Date, closesAt: Date, orderIds: readonly string[]) {
    const orders = await inChunks(orderIds, HEAD_CHUNK, (chunk) =>
      this.prisma.order.findMany({
        where: { ...billableOrderWhere(floor, closesAt), id: { in: chunk } },
        select: {
          id: true,
          orderNumber: true,
          companyId: true,
          billedCompanyId: true,
          createdAt: true,
          settledOn: true,
          billableTotalCents: true,
        },
      }),
    );
    return orders.sort(
      (left, right) =>
        left.createdAt.getTime() - right.createdAt.getTime() ||
        left.orderNumber.localeCompare(right.orderNumber),
    );
  }

  private async statesOf(orderIds: readonly string[]) {
    const rows = await inChunks(orderIds, HEAD_CHUNK, (chunk) =>
      this.prisma.orderCollection.findMany({ where: { orderId: { in: chunk } } }),
    );
    return new Map(rows.map((row) => [row.orderId, row]));
  }

  /**
   * Ce que les bons SANS facture ont figé : lignes, envois, remises. La facture
   * émise fait foi pour les autres, et ce détail est le gros de la lecture.
   */
  private async frozenOfUninvoiced(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, FrozenInvoiceOrder>> {
    const invoiced = new Set((await this.invoiceLinksOf(orderIds)).map((link) => link.orderId));
    const rows = await inChunks(
      orderIds.filter((orderId) => !invoiced.has(orderId)),
      DETAIL_CHUNK,
      (chunk) =>
        this.prisma.order.findMany({
          where: { id: { in: chunk } },
          select: { ...BILLABLE_INVOICE_ORDER_SELECT, id: true },
        }),
    );
    return new Map(rows.map((row) => [row.id, toBillableInvoiceOrder(row)]));
  }

  private invoiceLinksOf(orderIds: readonly string[]) {
    return inChunks(orderIds, HEAD_CHUNK, (chunk) =>
      this.prisma.invoiceOrder.findMany({
        where: { orderId: { in: chunk }, invoiceType: COMMERCIAL_INVOICE },
        select: { invoiceId: true, orderId: true },
      }),
    );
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
    const invoiceIds = unique((await this.invoiceLinksOf(orderIds)).map((link) => link.invoiceId));
    const links = await inChunks(invoiceIds, HEAD_CHUNK, (chunk) =>
      this.prisma.invoiceOrder.findMany({
        where: { invoiceId: { in: chunk } },
        select: { invoiceId: true, orderId: true },
        orderBy: { position: "asc" },
      }),
    );
    const nothingDue = await this.nothingDueAmong(links.map((link) => link.orderId));
    const linksOf = Map.groupBy(links, (link) => link.invoiceId);
    const rows = (await this.headers.byIds(invoiceIds)).map((header) => ({
      ...header,
      orders: linksOf.get(header.id) ?? [],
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
    const rows = await inChunks(orderIds, HEAD_CHUNK, (chunk) =>
      this.prisma.orderCollection.findMany({
        where: { orderId: { in: chunk }, state: "nothing_due" },
        select: { orderId: true },
      }),
    );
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

/** Une lecture par paquet d'identifiants, l'une après l'autre : une transaction n'a qu'une connexion. */
async function inChunks<Row>(
  ids: readonly string[],
  size: number,
  read: (chunk: string[]) => Promise<Row[]>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let start = 0; start < ids.length; start += size) {
    for (const row of await read(ids.slice(start, start + size))) {
      rows.push(row);
    }
  }
  return rows;
}
