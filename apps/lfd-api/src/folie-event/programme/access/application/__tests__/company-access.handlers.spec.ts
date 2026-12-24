import { EntitiesInService } from "../../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/printable-identity.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  StaffContacts,
  type StaffContact,
} from "../../../../../staff/directory/domain/staff-contacts.js";
import type { CompanyScope } from "../../domain/company-scope.js";
import { CompanyAccess } from "../../domain/entities/company-access.js";
import {
  ArchivedCompanyNotGrantableError,
  CompanyNotFoundError,
  ManagerNotFoundError,
  SuspendedManagerError,
} from "../../domain/errors/company-access-errors.js";
import { CompanyAccessRepository } from "../../domain/ports/company-access.repository.js";
import { CompanyScopes } from "../../domain/ports/company-scopes.js";
import { GrantCompanyAccessCommand, GrantCompanyAccessHandler } from "../grant-company-access.js";
import { ListMyCompaniesHandler, ListMyCompaniesQuery } from "../list-my-companies.js";
import {
  RevokeCompanyAccessCommand,
  RevokeCompanyAccessHandler,
} from "../revoke-company-access.js";

const ARCS = "le-arcs";
const OLD = "le-old";
const MARIE = "marie";
const LEO = "leo";

class InMemoryAccesses extends CompanyAccessRepository {
  readonly rows = new Map<string, readonly string[]>();
  saves = 0;

  load(staffUserId: string): Promise<CompanyAccess> {
    return Promise.resolve(CompanyAccess.restore(staffUserId, this.rows.get(staffUserId) ?? []));
  }

  save(access: CompanyAccess): Promise<void> {
    this.saves += 1;
    this.rows.set(access.staffUserId, [...access.companyIds]);
    return Promise.resolve();
  }
}

class ScopesOf extends CompanyScopes {
  constructor(private readonly accesses: InMemoryAccesses) {
    super();
  }

  async of(staffUserId: string): Promise<CompanyScope> {
    return (await this.accesses.load(staffUserId)).scope();
  }
}

class Names extends EntityNames {
  private readonly all = new Map([
    [ARCS, "La Folie Douce Les Arcs"],
    [OLD, "Ancienne société"],
  ]);

  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map([...this.all].filter(([id]) => ids.includes(id))));
  }
}

class OnlyArcsInService extends EntitiesInService {
  list(): Promise<readonly PrintableIdentityView[]> {
    return Promise.resolve([
      {
        id: ARCS,
        name: "La Folie Douce Les Arcs",
        legalForm: "SAS",
        siren: "552100554",
        vatNumber: "",
        rcs: "",
        shareCapitalCents: 0,
        addressLines: [],
        archived: false,
      },
    ]);
  }
}

class Team extends StaffContacts {
  contactsOf(ids: readonly string[]): Promise<ReadonlyMap<string, StaffContact>> {
    const person = (staffUserId: string, firstName: string, active: boolean): StaffContact => ({
      staffUserId,
      firstName,
      lastName: "Blanc",
      email: `${staffUserId}@lfc.test`,
      jobTitle: "",
      active,
    });
    const team = [person(MARIE, "Marie", true), person(LEO, "Léo", false)];
    return Promise.resolve(
      new Map(team.filter((p) => ids.includes(p.staffUserId)).map((p) => [p.staffUserId, p])),
    );
  }
}

function scene() {
  const accesses = new InMemoryAccesses();
  const journal = new RecordingJournal();
  const clock = new FixedClock(new Date("2026-01-01T00:00:00.000Z"));
  const [team, names, inService, uow] = [
    new Team(),
    new Names(),
    new OnlyArcsInService(),
    new DirectUnitOfWork(),
  ];
  return {
    accesses,
    journal,
    grant: new GrantCompanyAccessHandler(accesses, team, inService, names, journal, uow, clock),
    revoke: new RevokeCompanyAccessHandler(accesses, team, names, journal, uow, clock),
    mine: new ListMyCompaniesHandler(new ScopesOf(accesses), names, inService),
  };
}

describe("l'accès aux sociétés de Folie Events", () => {
  it("ouvre une société et le journalise, une seule fois pour deux envois", async () => {
    const { accesses, journal, grant } = scene();

    await grant.execute(new GrantCompanyAccessCommand(MARIE, ARCS));
    await grant.execute(new GrantCompanyAccessCommand(MARIE, ARCS));

    expect(accesses.rows.get(MARIE)).toEqual([ARCS]);
    expect(accesses.saves).toBe(1);
    expect(journal.facts).toEqual([
      expect.objectContaining({
        type: "folie_event_company_access.granted",
        subjectId: MARIE,
        payload: {
          subjectLabel: "Marie Blanc",
          legalEntityId: ARCS,
          legalEntity: "La Folie Douce Les Arcs",
        },
      }),
    ]);
  });

  it("refuse une personne inconnue, une personne suspendue, une société inconnue ou archivée", async () => {
    const { accesses, journal, grant } = scene();

    await expect(grant.execute(new GrantCompanyAccessCommand("personne", ARCS))).rejects.toThrow(
      ManagerNotFoundError,
    );
    await expect(grant.execute(new GrantCompanyAccessCommand(LEO, ARCS))).rejects.toThrow(
      SuspendedManagerError,
    );
    await expect(grant.execute(new GrantCompanyAccessCommand(MARIE, "inconnue"))).rejects.toThrow(
      CompanyNotFoundError,
    );
    await expect(grant.execute(new GrantCompanyAccessCommand(MARIE, OLD))).rejects.toThrow(
      ArchivedCompanyNotGrantableError,
    );
    expect(accesses.saves).toBe(0);
    expect(journal.facts).toEqual([]);
  });

  it("retire toujours : personne disparue, société disparue ; rien à retirer n'écrit rien", async () => {
    const { accesses, journal, revoke } = scene();
    accesses.rows.set("disparue", ["partie"]);

    await revoke.execute(new RevokeCompanyAccessCommand("disparue", "partie"));
    await revoke.execute(new RevokeCompanyAccessCommand("disparue", "partie"));

    expect(accesses.rows.get("disparue")).toEqual([]);
    expect(journal.facts).toEqual([
      expect.objectContaining({
        type: "folie_event_company_access.revoked",
        payload: { subjectLabel: "disparue", legalEntityId: "partie", legalEntity: null },
      }),
    ]);
  });

  it("ne liste que ses sociétés, archivées comprises et dites telles", async () => {
    const { accesses, mine } = scene();
    accesses.rows.set(MARIE, [OLD, ARCS]);

    expect(await mine.execute(new ListMyCompaniesQuery(MARIE))).toEqual([
      { id: OLD, name: "Ancienne société", archived: true },
      { id: ARCS, name: "La Folie Douce Les Arcs", archived: false },
    ]);
    expect(await mine.execute(new ListMyCompaniesQuery(LEO))).toEqual([]);
  });
});
