import { isPublicBuyerForm } from "../../../invoicing/channels/documents/index.js";
import type { StatementBuyer } from "../domain/entities/billing-statement.js";
import type { CollectionMandate } from "../domain/ports/collection-mandates.reader.js";
import type { CollectionMandatesReader } from "../domain/ports/collection-mandates.reader.js";
import type { MonthlyInvoicingReader } from "../domain/ports/monthly-invoicing.reader.js";
import type { PayerCommitmentRequirementsReader } from "../domain/ports/payer-commitment-requirements.reader.js";
import type { PayersCollectionMeansReader } from "../domain/ports/payers-collection-means.reader.js";
import type { PayerCommitmentSheet } from "../domain/services/public-commitment-blocker.js";
import type { BillingFollow } from "../domain/ports/statement-billing.reader.js";
import type { StatementBuyerReader } from "../domain/ports/statement-buyer.reader.js";
import type { PayerOrders } from "../domain/services/monthly-invoicing.js";
import { PayersCollectionMeans } from "../domain/services/payers-collection-means.js";
import type { CollectionMeans } from "../domain/value-objects/collection-means.js";
import type { CollectionFormName } from "../domain/value-objects/collection-form.js";
import { unique } from "./unique-ids.js";

/**
 * Ce que la facture du mois lit UNE fois pour tous ses payeurs — jamais une
 * lecture par payeur, ni par bon (lot E4). Rien n'est écrit ici.
 */
export interface MonthlyContextReaders {
  readonly reader: MonthlyInvoicingReader;
  readonly buyers: StatementBuyerReader;
  readonly mandates: CollectionMandatesReader;
  /** Le moyen d'encaissement des payeurs, en une lecture (K10). */
  readonly means: PayersCollectionMeansReader;
  /** Ce que la fiche Chorus des payeurs publics exige (P2, E7), en une lecture. */
  readonly requirements: PayerCommitmentRequirementsReader;
}

/** La période que l'émission ferme pour un payeur : où lire son moyen. */
export interface MonthlyPeriods {
  readonly legalEntityId: string;
  /** Le début de la période du payeur close à cette clôture. */
  readonly periodStartOf: (payerId: string) => Date;
}

export interface MonthlyContext {
  readonly follows: readonly BillingFollow[];
  readonly buyers: ReadonlyMap<string, StatementBuyer>;
  readonly names: ReadonlyMap<string, string>;
  readonly mandates: readonly CollectionMandate[];
  readonly collectionForms: ReadonlyMap<string, CollectionFormName>;
  /**
   * La date de livraison de chaque bon : `orders.received_on`, celle qui l'a
   * fait entrer dans l'assiette (lot ZL) — plus recalculée depuis les faits
   * du retrait et de la tournée à l'émission, pour que « livré le … » et le
   * mois de la facture ne puissent pas diverger.
   */
  readonly receivedOn: ReadonlyMap<string, string | null>;
  /**
   * Le moyen de la période de chaque payeur — celui en vigueur à son DÉBUT
   * (V3', K10) : la facture le fige, le lot le relira sur elle.
   */
  readonly collectionMeansOf: (payerId: string) => CollectionMeans;
  /** Le dernier moyen posé sur la fiche : il vaut pour un payeur sans mandat. */
  readonly currentMeansOf?: (payerId: string) => CollectionMeans;
  /**
   * L'exigence d'engagement des payeurs publics (E7) et le moment du numéro
   * (P2 bis) ; absent = rien d'exigé, à la commande.
   */
  readonly commitmentRequirements: ReadonlyMap<string, PayerCommitmentSheet>;
}

/**
 * Ce que le contexte lit, avant d'être rapporté à une clôture : les payeurs,
 * leurs sites, et le moyen de chaque payeur dans le temps. La vue par clôture
 * le lit une fois et en tire le contexte de chaque clôture de sa fenêtre.
 */
export interface MonthlyFacts {
  readonly buyers: ReadonlyMap<string, StatementBuyer>;
  readonly names: ReadonlyMap<string, string>;
  readonly mandates: readonly CollectionMandate[];
  readonly collectionForms: ReadonlyMap<string, CollectionFormName>;
  readonly receivedOn: ReadonlyMap<string, string | null>;
  readonly means: PayersCollectionMeans;
  readonly commitmentRequirements: ReadonlyMap<string, PayerCommitmentSheet>;
}

/**
 * Lu AVANT le découpage par mandat (E4b) : c'est ce contexte qui le décide.
 *
 * @param at l'instant de l'émission : la forme de prélèvement d'un site y
 *        est lue, comme le lot la lit à sa clôture.
 */
export async function readMonthlyContext(
  readers: MonthlyContextReaders,
  payerOrders: readonly PayerOrders[],
  follows: readonly BillingFollow[],
  at: Date,
  periods: MonthlyPeriods,
): Promise<MonthlyContext> {
  const facts = await readMonthlyFacts(readers, payerOrders, at, periods.legalEntityId);
  return monthlyContextOf(facts, follows, periods.periodStartOf);
}

/** Les lectures du contexte, une fois pour tous les payeurs. */
export async function readMonthlyFacts(
  readers: MonthlyContextReaders,
  payerOrders: readonly PayerOrders[],
  at: Date,
  legalEntityId: string,
): Promise<MonthlyFacts> {
  const payers = payerOrders.map((payer) => payer.payerId);
  // Tous les bons, non facturables compris : leur mandat range aussi les
  // bons signalés dans la facture de leur mandat (E4b).
  const orders = payerOrders.flatMap((payer) => payer.orders);
  const sites = unique(orders.map((order) => order.companyId));
  const companies = unique([...payers, ...sites]);
  const [buyers, names, mandates, collectionForms, meansEntries, commitmentRequirements] =
    await Promise.all([
      readers.buyers.buyersOf(payers),
      readers.reader.companyNames(payers),
      readers.mandates.activeFor(companies),
      readers.reader.collectionFormsAt(sites, at),
      readers.means.entriesOfPayers(legalEntityId, payers),
      readers.requirements.requirementsOf(payers),
    ]);
  return {
    buyers,
    names,
    mandates,
    collectionForms,
    receivedOn: new Map(orders.map((order) => [order.orderId, order.receivedOn])),
    means: PayersCollectionMeans.of(meansEntries),
    commitmentRequirements,
  };
}

/** Le contexte d'une clôture : le moyen de chaque payeur, lu au début de SA période. */
export function monthlyContextOf(
  facts: MonthlyFacts,
  follows: readonly BillingFollow[],
  periodStartOf: (payerId: string) => Date,
): MonthlyContext {
  const { means, ...read } = facts;
  const ofPeriod = (payerId: string): CollectionMeans => means.at(payerId, periodStartOf(payerId));
  return {
    follows,
    ...read,
    collectionMeansOf: ofPeriod,
    // Un organisme public garde le moyen de la période : sa facture se refuse
    // en nommant le réglage, elle ne change pas de moyen en silence.
    currentMeansOf: (payerId: string): CollectionMeans =>
      isPublicBuyerForm(read.buyers.get(payerId)?.legalForm ?? "")
        ? ofPeriod(payerId)
        : means.latest(payerId),
  };
}
