import {
  StaffAuthorDirectory,
  StaffAuthors,
  type StaffAuthor,
} from "../../../../../staff/directory/domain/staff-author-directory.js";
import { EntityRecords, type EntityRecord } from "../../../../channels/readings/entity-records.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/legal-entity-errors.js";
import { GetLegalEntityRecordHandler } from "../get-legal-entity-record.handler.js";
import { GetLegalEntityRecordQuery } from "../legal-entity-queries.js";
import { ListLegalEntityRecordsHandler } from "../list-legal-entity-records.handler.js";

const PROPOSER = "staff-proposer";

function record(id: string, pending: boolean): EntityRecord {
  return {
    id,
    name: `Société ${id}`,
    legalForm: "SAS",
    siren: "552100554",
    vatNumber: "FR89552100554",
    rcs: "Chambéry B 552 100 554",
    shareCapitalCents: 1_000_000,
    addressLine1: "12 rue du Fournil",
    addressLine2: "",
    postalCode: "73000",
    city: "Chambéry",
    countryCode: "FR",
    ics: "",
    creditorAccountLast4: "",
    creditorBic: "",
    creditorAccountHolder: "",
    creditorAccountLine1: "",
    creditorAccountLine2: "",
    creditorAccountPostalCode: "",
    creditorAccountCity: "",
    creditorAccountCountryCode: "",
    creditorIdentityFrozen: false,
    pendingCreditorAccount: pending
      ? {
          id: "pending-1",
          last4: "2606",
          bic: "CEPAFRPP751",
          holder: "Crazeativity",
          line1: "Route de la Balme",
          line2: "",
          postalCode: "73150",
          city: "Val d'Isère",
          countryCode: "FR",
          proposedByStaffId: PROPOSER,
          proposedAt: "2026-01-01T00:00:00.000Z",
        }
      : null,
    archivedAt: null,
    canCollect: false,
    missingToCollect: ["ICS"],
    hasLogo: false,
    isLastActive: false,
  };
}

/** Le port de lecture en mémoire : il rend ce qu'on lui a confié, dans l'ordre. */
class InMemoryRecords extends EntityRecords {
  constructor(private readonly rows: readonly EntityRecord[]) {
    super();
  }

  list(): Promise<readonly EntityRecord[]> {
    return Promise.resolve(this.rows);
  }

  of(legalEntityId: string): Promise<EntityRecord | null> {
    return Promise.resolve(this.rows.find((row) => row.id === legalEntityId) ?? null);
  }
}

/** L'annuaire, qui compte ses lectures : une liste doit le lire UNE fois. */
class CountingAuthors extends StaffAuthorDirectory {
  readonly calls: (readonly (string | null)[])[] = [];

  identify(references: readonly (string | null)[]): Promise<StaffAuthors> {
    this.calls.push(references);
    const author: StaffAuthor = {
      staffUserId: PROPOSER,
      firstName: "Léa",
      lastName: "Martin",
      role: "admin",
      roleLabel: "Admin",
      jobTitle: "",
    };
    return Promise.resolve(new StaffAuthors(new Map([[PROPOSER, author]])));
  }
}

describe("GetLegalEntityRecordHandler", () => {
  it("rend la fiche de la société, avec le nom de l'auteur du compte en attente", async () => {
    const authors = new CountingAuthors();
    const handler = new GetLegalEntityRecordHandler(
      new InMemoryRecords([record("le1", true)]),
      authors,
    );

    const view = await handler.execute(new GetLegalEntityRecordQuery("le1"));

    expect(view).toMatchObject({ id: "le1", name: "Société le1", canCollect: false });
    expect(view.pendingCreditorAccount).toMatchObject({
      proposedByStaffId: PROPOSER,
      proposedByName: "Léa Martin",
      last4: "2606",
    });
  });

  it("refuse en 404 un identifiant qui ne désigne aucune société", async () => {
    const handler = new GetLegalEntityRecordHandler(new InMemoryRecords([]), new CountingAuthors());

    await expect(handler.execute(new GetLegalEntityRecordQuery("absent"))).rejects.toBeInstanceOf(
      LegalEntityNotFoundError,
    );
  });
});

describe("ListLegalEntityRecordsHandler", () => {
  it("rend toutes les fiches dans l'ordre du port, l'annuaire lu une seule fois", async () => {
    const authors = new CountingAuthors();
    const handler = new ListLegalEntityRecordsHandler(
      new InMemoryRecords([record("le1", false), record("le2", true)]),
      authors,
    );

    const views = await handler.execute();

    expect(views.map((view) => view.id)).toEqual(["le1", "le2"]);
    expect(views[0]?.pendingCreditorAccount).toBeNull();
    expect(views[1]?.pendingCreditorAccount?.proposedByName).toBe("Léa Martin");
    expect(authors.calls).toEqual([[PROPOSER]]);
  });
});
