import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import { instantToLocal } from "@lfd/contracts";
import { type BillingRhythmsCalendarView } from "@lfd/backoffice-contracts";

import { Clock } from "../../../../platform/time/clock.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import {
  ClosureBatchesReader,
  type ClosureBatchRead,
} from "../../domain/ports/closure-batches.reader.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { CollectionMandatesReader } from "../../domain/ports/collection-mandates.reader.js";
import { CountedLotInputsReader } from "../../domain/ports/counted-lot-inputs.reader.js";
import { PayersCollectionMeansReader } from "../../domain/ports/payers-collection-means.reader.js";
import { PayerStandingsReader } from "../../domain/ports/payer-standings.reader.js";
import { isRhythmFollowed, payerCountsAt } from "../../domain/services/rhythm-payer-counts.js";
import { procedureCodeOf } from "../../domain/services/collection-procedure-code.js";
import { procedureIdOf } from "../../domain/services/collection-procedure-id.js";
import { InvoicingCalendar } from "../../domain/services/invoicing-calendar.js";
import { collectionSettingsOf } from "../collection-calendar-settings-support.js";
import {
  calendarMonthAt,
  rhythmCalendarMonth,
  rhythmPeriodsIn,
} from "../../domain/services/rhythm-calendar-window.js";
import type { BillingMode } from "../../domain/value-objects/billing-mode.js";
import { countedPayerIdsOf } from "../counted-payers-support.js";
import {
  procedureRhythmsOf,
  readLotModesByClosureDay,
  type ProcedureRhythmsOf,
} from "../procedure-rhythms-support.js";
import { CollectionBatchReader } from "../../domain/ports/collection-batch.reader.js";
import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { GetBillingRhythmsCalendarQuery } from "./get-billing-rhythms-calendar.query.js";
import { isDeadBatchStatus } from "../../domain/entities/collection-batch-status.js";

/** L'ordre de l'écran : du plus fréquent au plus rare. */
const LANE_ORDER: readonly BillingMode[] = ["weekly", "semimonthly", "monthly"];

/**
 * Les trois rythmes d'une entité sur un même axe : pour chacun, ses clôtures
 * (et la facture de la veille), l'avis de prélèvement et l'échéance.
 *
 * Tout vient du code du lot : la suite des clôtures de chaque mode
 * (`ModeDatesTimeline`, dates programmées comprises), et les jalons de
 * `collectionCalendar` sous les réglages de l'entité. Un rythme que personne
 * ne suit a quand même ses dates — l'écran le montre éteint, pas absent.
 */
@QueryHandler(GetBillingRhythmsCalendarQuery)
export class GetBillingRhythmsCalendarHandler implements IQueryHandler<
  GetBillingRhythmsCalendarQuery,
  BillingRhythmsCalendarView
> {
  constructor(
    private readonly entities: LegalEntityReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly standings: PayerStandingsReader,
    private readonly mandates: CollectionMandatesReader,
    private readonly lotInputs: CountedLotInputsReader,
    private readonly collectionMeans: PayersCollectionMeansReader,
    private readonly batches: ClosureBatchesReader,
    private readonly storedBatches: CollectionBatchReader,
    private readonly periods: InvoicePeriodsReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetBillingRhythmsCalendarQuery): Promise<BillingRhythmsCalendarView> {
    const entity = await this.entities.byId(query.legalEntityId);
    if (entity === null) {
      throw new LegalEntityNotFoundError(query.legalEntityId);
    }
    const now = this.clock.now();
    const [modes, chosen, payerIds, stored] = await Promise.all([
      this.modeDates.timelinesOf(entity.id),
      this.payerModes.segmentsOf(entity.id),
      countedPayerIdsOf(
        {
          standings: this.standings,
          mandates: this.mandates,
          lot: this.lotInputs,
          means: this.collectionMeans,
        },
        entity.id,
        now,
      ),
      this.storedBatches.list(entity.id),
    ]);
    const counts = payerCountsAt(modes, chosen, payerIds, now);
    const calendar = InvoicingCalendar.of(modes, chosen);
    const rhythmsOf = procedureRhythmsOf(
      calendar,
      await readLotModesByClosureDay(this.periods, calendar, stored),
      counts,
    );
    const settings = collectionSettingsOf(entity);
    const month = query.month ?? calendarMonthAt(now);
    const window = rhythmCalendarMonth(month);
    const lanes = LANE_ORDER.map((mode) => ({
      mode,
      periods: rhythmPeriodsIn(window, modes[mode], settings),
    }));
    const batchOf = batchIdsByClosure(
      await this.batches.ofClosures(
        entity.id,
        lanes.flatMap((lane) => lane.periods.map((period) => period.closesAt)),
      ),
    );
    return {
      legalEntityId: entity.id,
      today: instantToLocal(now).day,
      month,
      startsOn: window.startsOn,
      endsOn: window.endsOn,
      preNotificationDays: entity.preNotificationDays,
      rhythms: lanes.map(({ mode, periods }) => {
        const payerCount = counts.get(mode) ?? 0;
        return {
          mode,
          followed: isRhythmFollowed(mode, payerCount),
          payerCount,
          periods: periods.map((period) => ({
            ...period,
            closesAt: period.closesAt.toISOString(),
            batchId: batchOf.get(period.closesAt.getTime()) ?? null,
            procedureId: procedureIdOf(entity.id, period.closesAt),
            ...procedureNaming(rhythmsOf, period.closesAt),
          })),
        };
      }),
    };
  }
}

/** Le code et les rythmes de la clôture — la règle de la table des procédures. */
function procedureNaming(
  rhythmsOf: ProcedureRhythmsOf,
  closesAt: Date,
): { readonly procedureCode: string; readonly closureModes: readonly BillingMode[] } {
  const closureModes = rhythmsOf(closesAt);
  return { procedureCode: procedureCodeOf(closesAt, closureModes), closureModes };
}

/**
 * Le lot à ouvrir pour chaque clôture : le vivant (constitué ou déposé)
 * d'abord, sinon le dernier annulé — une procédure abandonnée se relit.
 */
function batchIdsByClosure(reads: readonly ClosureBatchRead[]): ReadonlyMap<number, string> {
  const chosen = new Map<number, ClosureBatchRead>();
  for (const read of reads) {
    const key = read.closesAt.getTime();
    const current = chosen.get(key);
    if (current === undefined || isDeadBatchStatus(current.batch.status)) {
      chosen.set(key, read);
    }
  }
  return new Map([...chosen].map(([key, read]) => [key, read.batch.batchId]));
}
