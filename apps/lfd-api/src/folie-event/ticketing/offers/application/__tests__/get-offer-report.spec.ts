import {
  StaffAuthorDirectory,
  StaffAuthors,
} from "../../../../../staff/directory/domain/staff-author-directory.js";
import { OfferQuotas, type EventOfferQuota } from "../../../../programme/channels/index.js";
import { OfferTargetNotFoundError } from "../../domain/offer-errors.js";
import { OfferReportReader, type OfferReportLine } from "../../domain/ports/offer-report.reader.js";
import { GetOfferReportHandler, GetOfferReportQuery } from "../get-offer-report.js";
import { Scopes } from "./offer-doubles.js";

class Quotas extends OfferQuotas {
  readonly walls: (readonly string[])[] = [];
  of(eventId: string, legalEntityIds: readonly string[]): Promise<EventOfferQuota | null> {
    this.walls.push(legalEntityIds);
    return Promise.resolve(
      eventId === "e1" && legalEntityIds.includes("arcs")
        ? { eventId, legalEntityId: "arcs", title: "Années 80", offerQuota: 40 }
        : null,
    );
  }
}

class Report extends OfferReportReader {
  constructor(private readonly lines: readonly OfferReportLine[]) {
    super();
  }
  of(): Promise<readonly OfferReportLine[]> {
    return Promise.resolve(this.lines);
  }
}

class Directory extends StaffAuthorDirectory {
  identify(): Promise<StaffAuthors> {
    const marie = {
      staffUserId: "marie",
      firstName: "Marie",
      lastName: "Blanc",
      role: "communication",
      roleLabel: "Communication",
      jobTitle: "",
    };
    return Promise.resolve(new StaffAuthors(new Map([["marie", marie]])));
  }
}

const LINES: readonly OfferReportLine[] = [
  { reason: "artist", offeredBy: "marie", validCount: 3, validValueCents: 0, cancelledCount: 1 },
  { reason: "press", offeredBy: "marie", validCount: 2, validValueCents: 9000, cancelledCount: 0 },
  { reason: "press", offeredBy: "paul", validCount: 1, validValueCents: 4500, cancelledCount: 0 },
];

function report(lines = LINES, companies: readonly string[] = ["arcs"]) {
  const quotas = new Quotas();
  const handler = new GetOfferReportHandler(
    new Scopes(companies),
    quotas,
    new Report(lines),
    new Directory(),
  );
  return { quotas, read: () => handler.execute(new GetOfferReportQuery("e1", "staff-1")) };
}

describe("GetOfferReportHandler — le bilan des offerts", () => {
  it("compte par motif et par personne, valides seulement, et dit les annulés à part", async () => {
    await expect(report().read()).resolves.toEqual({
      offerQuota: 40,
      offered: { count: 6, valueCents: 13_500 },
      cancelledCount: 1,
      byReason: [
        { reason: "artist", count: 3, valueCents: 0 },
        { reason: "press", count: 3, valueCents: 13_500 },
      ],
      byStaff: [
        { staffUserId: "marie", staffName: "Marie Blanc", count: 5, valueCents: 9000 },
        { staffUserId: "paul", staffName: null, count: 1, valueCents: 4500 },
      ],
    });
  });

  it("rien d'offert : un bilan à zéro, l'événement existe", async () => {
    await expect(report([]).read()).resolves.toMatchObject({
      offered: { count: 0, valueCents: 0 },
      byReason: [],
      byStaff: [],
    });
  });

  it("404 hors du mur : l'événement se cherche dans les sociétés de la personne", async () => {
    const { quotas, read } = report(LINES, ["isere"]);
    await expect(read()).rejects.toThrow(OfferTargetNotFoundError);
    expect(quotas.walls).toEqual([["isere"]]);
  });
});
