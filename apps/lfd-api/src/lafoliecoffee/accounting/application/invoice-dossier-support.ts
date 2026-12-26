import type { OrderDeliveryHistoryReader } from "../../../delivery/channels/commerce/index.js";
import type {
  OrderHandoverHistoryFact,
  OrderHandoverHistoryReader,
} from "../../../handover/channels/commerce/index.js";
import type { Clock } from "../../../platform/time/clock.js";
import { StatementCompanyNotFoundError } from "../domain/errors/statement-errors.js";
import type {
  InvoiceDossierOrder,
  InvoiceDossierReader,
} from "../domain/ports/invoice-dossier.reader.js";
import type {
  BillingFollow,
  StatementBillingReader,
} from "../domain/ports/statement-billing.reader.js";
import { billedPayerOf } from "../domain/services/billed-payer.js";
import {
  dossierCalendarNotes,
  type DossierCalendarNotes,
} from "../domain/services/invoice-dossier-calendar.js";
import {
  neverHandedOver,
  orderHistory,
  type DossierOrderHistory,
  type DossierOrderRecord,
  type DossierStopFact,
} from "../domain/services/invoice-dossier-history.js";
import { simulateInvoiceDossier } from "../domain/services/invoice-dossier.js";
import { billedDossiersOf, type BilledDossier } from "../domain/services/invoice-dossier-bills.js";
import type {
  FrozenInvoiceOrder,
  InvoiceDossier,
} from "../domain/services/invoice-dossier.types.js";
import type { StatementPeriod } from "../domain/services/statement-periods.js";
import { resolveStatementPeriod, type StatementRhythmDeps } from "./statement-period-support.js";

/**
 * Le dossier de facturation, **construit une seule fois pour quatre sorties** —
 * la vue et les trois CSV — sur le modèle de `cycle-statement-support.ts` : un
 * export qui passerait par un autre chemin que l'écran finirait par ne plus
 * dire la même chose.
 */
export interface InvoiceDossierDeps extends StatementRhythmDeps {
  readonly dossiers: InvoiceDossierReader;
  readonly billing: StatementBillingReader;
  /** Le retrait de chaque bon — déclaré et implémenté par `handover` (DF3). */
  readonly handovers: OrderHandoverHistoryReader;
  /** Les arrêts de chaque bon — déclaré et implémenté par `delivery` (DF3). */
  readonly deliveries: OrderDeliveryHistoryReader;
  readonly clock: Clock;
}

export interface BuiltInvoiceDossier {
  readonly companyId: string;
  readonly companyName: string;
  readonly period: StatementPeriod;
  /** Les bons du dossier, du plus ancien au plus récent. */
  readonly orders: readonly FrozenInvoiceOrder[];
  /** Les mêmes bons, dans le même ordre, avec leur lieu et leur frise. */
  readonly records: readonly DossierOrderRecord[];
  /** Références des bons facturés sans aucun fait de retrait (§3.3, Q1). */
  readonly neverHandedOver: readonly string[];
  /** Une par facture réelle du cycle ; vide sans bon. */
  readonly invoices: readonly BilledDossier[];
  /** Tous les bons en une seule facture : ce que lit encore un écran d'avant `invoices`. */
  readonly dossier: InvoiceDossier;
  readonly calendar: DossierCalendarNotes;
}

/**
 * La période est celle du relevé (`resolveStatementPeriod`) : même identité,
 * mêmes périodes — celles de la société, lue comme payeur (M4a).
 *
 * @param requestedClosure `periodClosesAt` (ISO), ou `undefined` pour la période en cours.
 * @throws {InvalidStatementPeriodError} la clôture demandée n'est pas un instant.
 * @throws {NotAStatementPeriodError} elle n'est pas une clôture de la société, lue comme payeur.
 * @throws {FutureStatementPeriodError} la période n'a pas commencé.
 * @throws {SeveralStatementIssuersError} plusieurs entités sont en service.
 * @throws {StatementCompanyNotFoundError} la société n'existe pas.
 * @throws {InvoiceDossierLateFeeRateMissingError} un bon porte une surtaxe sans taux.
 * @throws {InvoiceDossierUnreadableVatRateError} un bon porte un taux de ligne illisible.
 */
export async function buildInvoiceDossier(
  deps: InvoiceDossierDeps,
  companyId: string,
  requestedClosure: string | undefined,
): Promise<BuiltInvoiceDossier> {
  const period = await resolveStatementPeriod(deps, companyId, requestedClosure);
  const companyName = await deps.dossiers.dossierCompanyName(companyId);
  if (companyName === null) {
    throw new StatementCompanyNotFoundError(companyId);
  }
  const { cycle } = period;
  const towards = await deps.billing.followsTowards(companyId, cycle);
  const siteIds = [...new Set(towards.map((follow) => follow.companyId))];
  const read = await deps.dossiers.dossierOrders([companyId, ...siteIds], cycle);
  const entries = payerOrders(read, companyId, towards);
  const orders = entries.map((entry) => entry.order);
  const records = await withHistories(deps, entries);
  return {
    companyId,
    companyName,
    period,
    orders,
    records,
    neverHandedOver: neverHandedOver(records),
    invoices: billedDossiersOf(entries),
    dossier: simulateInvoiceDossier(orders),
    calendar: dossierCalendarNotes(orders, cycle),
  };
}

/**
 * Le périmètre du relevé (`payerStatement`), au bon près : les bons de la
 * société elle-même, et ceux de ses sites qu'elle réglait à leur date.
 */
function payerOrders(
  read: readonly InvoiceDossierOrder[],
  payerId: string,
  towards: readonly BillingFollow[],
): readonly InvoiceDossierOrder[] {
  return read.filter(
    (entry) =>
      entry.companyId === payerId ||
      billedPayerOf(
        {
          companyId: entry.companyId,
          placedAt: entry.order.createdAt,
          billedCompanyId: entry.billedCompanyId,
        },
        towards,
      ) === payerId,
  );
}

/**
 * Deux lectures par lot, une par bloc — jamais une par bon. Un complément
 * (remplacement, article en plus) est remis avec sa commande d'origine et n'a
 * aucun fait de retrait à lui : sans fait propre, il prend ceux de l'origine,
 * lue dans le même lot. Sinon le dossier le dirait « jamais retiré » alors
 * qu'il est parti avec elle.
 */
async function withHistories(
  deps: InvoiceDossierDeps,
  entries: readonly InvoiceDossierOrder[],
): Promise<readonly DossierOrderRecord[]> {
  const ids = [
    ...new Set(
      entries.flatMap((entry) =>
        entry.deliveredWithOrderId === null
          ? [entry.orderId]
          : [entry.orderId, entry.deliveredWithOrderId],
      ),
    ),
  ];
  const [handovers, stops] = await Promise.all([
    deps.handovers.ofOrders(ids),
    deps.deliveries.ofOrders(ids),
  ]);
  const stopsByOrder = new Map<string, DossierStopFact[]>();
  for (const stop of stops) {
    const list = stopsByOrder.get(stop.orderId) ?? [];
    list.push(stop);
    stopsByOrder.set(stop.orderId, list);
  }
  return entries.map((entry) => ({
    order: entry.order,
    place: entry.place,
    cancelledAfterInvoicing: entry.cancelledAfterInvoicing,
    history: historyOf(entry, handovers, stopsByOrder),
  }));
}

/**
 * Les faits du bon, ou ceux de sa commande d'origine quand c'est un complément
 * qui n'en a aucun à lui (ni retrait, ni arrêt de tournée).
 */
function historyOf(
  entry: InvoiceDossierOrder,
  handovers: ReadonlyMap<string, OrderHandoverHistoryFact>,
  stopsByOrder: ReadonlyMap<string, readonly DossierStopFact[]>,
): DossierOrderHistory {
  const ownStops = stopsByOrder.get(entry.orderId) ?? [];
  const silent = !handovers.has(entry.orderId) && ownStops.length === 0;
  const source =
    silent && entry.deliveredWithOrderId !== null ? entry.deliveredWithOrderId : entry.orderId;
  return orderHistory(handovers.get(source) ?? null, stopsByOrder.get(source) ?? []);
}
