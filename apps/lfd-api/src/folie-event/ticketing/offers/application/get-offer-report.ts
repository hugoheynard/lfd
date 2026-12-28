import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { OfferTargetNotFoundError } from "../domain/offer-errors.js";
import { OfferReportReader, type OfferReportLine } from "../domain/ports/offer-report.reader.js";
import type {
  FolieEventOfferByReasonView,
  FolieEventOfferByStaffView,
  FolieEventOfferReportView,
} from "./offer.views.js";

export class GetOfferReportQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Le bilan des offerts d'un événement** (`plan-e2.md`, § 5.5) : combien,
 * par motif et par personne de l'équipe, à quelle valeur. Les billets
 * annulés ne comptent ni au total ni à la valeur ; ils se disent à part.
 */
@QueryHandler(GetOfferReportQuery)
export class GetOfferReportHandler implements IQueryHandler<
  GetOfferReportQuery,
  FolieEventOfferReportView
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly quotas: OfferQuotas,
    private readonly report: OfferReportReader,
    private readonly directory: StaffAuthorDirectory,
  ) {}

  /** @throws {OfferTargetNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({ eventId, staffUserId }: GetOfferReportQuery): Promise<FolieEventOfferReportView> {
    const scope = await this.scopes.of(staffUserId);
    const event = await this.quotas.of(eventId, scope.legalEntityIds);
    if (event === null) {
      throw new OfferTargetNotFoundError();
    }
    const lines = await this.report.of(event.eventId, event.legalEntityId);
    const authors = await this.directory.identify(lines.map(({ offeredBy }) => offeredBy));
    const byStaff = tally(lines, ({ offeredBy }) => offeredBy).map(
      ([staffUserId, total]): FolieEventOfferByStaffView => ({
        staffUserId,
        staffName: authors.nameOf(staffUserId),
        ...total,
      }),
    );
    return {
      offerQuota: event.offerQuota,
      offered: sumOf(lines),
      cancelledCount: lines.reduce((sum, line) => sum + line.cancelledCount, 0),
      byReason: tally(lines, ({ reason }) => reason).map(
        ([reason, total]): FolieEventOfferByReasonView => ({ reason, ...total }),
      ),
      byStaff,
    };
  }
}

interface Total {
  readonly count: number;
  readonly valueCents: number;
}

function sumOf(lines: readonly OfferReportLine[]): Total {
  return {
    count: lines.reduce((sum, line) => sum + line.validCount, 0),
    valueCents: lines.reduce((sum, line) => sum + line.validValueCents, 0),
  };
}

/** Les lignes regroupées par clé, dans l'ordre où la clé apparaît. */
function tally<K extends string>(
  lines: readonly OfferReportLine[],
  keyOf: (line: OfferReportLine) => K,
): readonly (readonly [K, Total])[] {
  const groups = new Map<K, OfferReportLine[]>();
  for (const line of lines) {
    groups.set(keyOf(line), [...(groups.get(keyOf(line)) ?? []), line]);
  }
  return [...groups.entries()].map(([key, grouped]) => [key, sumOf(grouped)] as const);
}
