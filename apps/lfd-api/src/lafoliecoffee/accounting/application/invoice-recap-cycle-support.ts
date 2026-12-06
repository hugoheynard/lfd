import type { InvoiceRecapCycleView } from "@lfd/backoffice-contracts";

import type { BillingModeDatesReader } from "../domain/ports/billing-mode-dates.reader.js";
import type { CollectionBatchReader } from "../domain/ports/collection-batch.reader.js";
import type { InvoicePeriodsReader } from "../domain/ports/invoice-periods.reader.js";
import type { RecapCollection } from "../domain/ports/invoice-recap.reader.js";
import type { PayerBillingModesReader } from "../domain/ports/payer-billing-modes.reader.js";
import { procedureCodeOf } from "../domain/services/collection-procedure-code.js";
import { InvoicingCalendar } from "../domain/services/invoicing-calendar.js";
import { readBillingDates } from "./invoicing-calendar-support.js";
import { procedurePeriodsOf } from "./procedure-periods-support.js";
import { procedureRhythmsOf, readLotModesByClosureDay } from "./procedure-rhythms-support.js";

export interface RecapCycleReaders {
  readonly modeDates: BillingModeDatesReader;
  readonly payerModes: PayerBillingModesReader;
  readonly batches: CollectionBatchReader;
  readonly periods: InvoicePeriodsReader;
}

/** Nomme le cycle d'un lot : son code et la période de chaque rythme clos. */
export type RecapCycleNamer = (collection: RecapCollection) => InvoiceRecapCycleView;

/**
 * Les rythmes d'une clôture se lisent par entité, comme le nom du fichier
 * pain.008 : le code et les périodes sont donc ceux que l'écran « Procédure
 * de prélèvement » affiche. Une lecture par entité qui a un lot dans le mois.
 */
export async function readRecapCycleNamer(
  readers: RecapCycleReaders,
  collections: readonly RecapCollection[],
): Promise<RecapCycleNamer> {
  const entityIds = [...new Set(collections.map((collection) => collection.legalEntityId))];
  const namers = new Map(
    await Promise.all(
      entityIds.map(async (entityId) => [entityId, await entityNamer(readers, entityId)] as const),
    ),
  );
  return (collection) => {
    const name = namers.get(collection.legalEntityId);
    const { code, periods } =
      name === undefined ? { code: "", periods: [] } : name(collection.cycleClosesAt);
    return { code, periods, collectionDay: collection.collectionDay };
  };
}

async function entityNamer(
  readers: RecapCycleReaders,
  entityId: string,
): Promise<(closesAt: Date) => Pick<InvoiceRecapCycleView, "code" | "periods">> {
  const dates = await readBillingDates(readers, entityId);
  const calendar = InvoicingCalendar.of(dates.modes, dates.payers);
  const lotModes = await readLotModesByClosureDay(
    readers.periods,
    calendar,
    await readers.batches.list(entityId),
  );
  // Les lots existent : leurs rythmes sont ceux de leurs clients, aucun compte n'est lu.
  const rhythmsOf = procedureRhythmsOf(calendar, lotModes, new Map());
  return (closesAt) => {
    const modes = rhythmsOf(closesAt);
    return {
      code: procedureCodeOf(closesAt, modes),
      periods: procedurePeriodsOf(closesAt, modes, dates.modes),
    };
  };
}
