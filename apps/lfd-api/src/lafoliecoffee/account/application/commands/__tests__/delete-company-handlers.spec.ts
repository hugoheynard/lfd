import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CompanyHasOrdersReader } from "../../../../orders/domain/ports/company-has-orders.reader.js";
import { Company } from "../../../domain/entities/company.js";
import { CompanyNotFoundError } from "../../../domain/errors/account-errors.js";
import {
  CompanyHasOrdersError,
  CompanyNotDeletedError,
  DeletedCompanySiretTakenError,
  PrincipalWithSitesCannotBeDeletedError,
} from "../../../domain/errors/deletion-errors.js";
import { AccountHierarchyLock } from "../../../domain/ports/account-hierarchy.lock.js";
import { CompanyRepository } from "../../../domain/ports/company.repository.js";
import { CompanyRowLock } from "../../../domain/ports/company-row.lock.js";
import { SiretHolderReader, type SiretHolder } from "../../../domain/ports/siret-holder.reader.js";
import { StaffDirectory, type StaffIdentity } from "../../../domain/ports/staff-directory.js";
import { CompanyDeletion } from "../../../domain/value-objects/company-deletion.js";
import { HierarchyPlace } from "../../../domain/value-objects/hierarchy-place.js";
import { DeleteCompanyCommand } from "../delete-company.command.js";
import { DeleteCompanyHandler } from "../delete-company.handler.js";
import { RestoreCompanyCommand } from "../restore-company.command.js";
import { RestoreCompanyHandler } from "../restore-company.handler.js";

// L'instant de la suppression est relu tel quel, jamais comparé à l'horloge.
const NOW = new Date("2026-11-22T09:00:00.000Z");
const ENSEIGNE = "Ferme du Col";

function company(deletion: CompanyDeletion | null = null, hasSubAccounts = false): Company {
  return Company.reconstitute({
    id: "c1",
    raisonSociale: "Ferme du Col SAS",
    enseigne: ENSEIGNE,
    formeJuridique: "SAS",
    siret: "81245678900021",
    vatNumber: "",
    contact: null,
    grantedTerms: [],
    requestedTerm: null,
    status: "pending",
    activatedAt: null,
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
    deletion,
    hierarchy: HierarchyPlace.reconstitute({
      parentCompanyId: null,
      hasSubAccounts,
      groupWithoutDelivery: false,
    }),
  });
}

/** Le journal commun des doubles : l'ordre des appels est ce qu'on éprouve. */
type Calls = string[];

class RecordingCompanies extends CompanyRepository {
  saved: Company | null = null;
  constructor(
    private readonly stored: Company | null,
    private readonly calls: Calls,
  ) {
    super();
  }
  existsBySiret(): Promise<boolean> {
    return Promise.resolve(false);
  }
  load(): Promise<Company | null> {
    this.calls.push("load");
    return Promise.resolve(this.stored);
  }
  save(aggregate: Company): Promise<void> {
    this.calls.push("save");
    this.saved = aggregate;
    return Promise.resolve();
  }
  declareOwnedBy(): Promise<string> {
    return Promise.resolve("");
  }
  declareUnowned(): Promise<string> {
    return Promise.resolve("");
  }
  kbisLocation(): Promise<null> {
    return Promise.resolve(null);
  }
}

class RecordingLock extends CompanyRowLock {
  constructor(
    private readonly exists: boolean,
    private readonly calls: Calls,
  ) {
    super();
  }
  lock(): Promise<boolean> {
    this.calls.push("lock");
    return Promise.resolve(this.exists);
  }
}

class RecordingHierarchy extends AccountHierarchyLock {
  constructor(private readonly calls: Calls) {
    super();
  }
  acquire(): Promise<void> {
    this.calls.push("hierarchy");
    return Promise.resolve();
  }
}

class FixedOrders extends CompanyHasOrdersReader {
  constructor(
    private readonly answer: boolean,
    private readonly calls: Calls,
  ) {
    super();
  }
  hasOrders(): Promise<boolean> {
    this.calls.push("hasOrders");
    return Promise.resolve(this.answer);
  }
}

class KnownStaff extends StaffDirectory {
  identify(): Promise<StaffIdentity | null> {
    return Promise.resolve({ name: "Camille Durand", role: "commercial" });
  }
}

function deleteHandler(input: {
  readonly stored: Company | null;
  readonly exists?: boolean;
  readonly hasOrders?: boolean;
}) {
  const calls: Calls = [];
  const companies = new RecordingCompanies(input.stored, calls);
  const events = new RecordingPublisher();
  const handler = new DeleteCompanyHandler(
    companies,
    new RecordingHierarchy(calls),
    new RecordingLock(input.exists ?? true, calls),
    new FixedOrders(input.hasOrders ?? false, calls),
    new KnownStaff(),
    new FixedClock(NOW),
    events,
    new DirectUnitOfWork(),
  );
  return { handler, companies, events, calls };
}

describe("DeleteCompanyHandler", () => {
  it("verrouille la hiérarchie puis la ligne, lit les commandes, supprime et inscrit le fait avec le motif", async () => {
    const { handler, companies, events, calls } = deleteHandler({ stored: company() });

    await handler.execute(new DeleteCompanyCommand("c1", " Doublon ", "staff_1"));

    expect(calls).toEqual(["hierarchy", "lock", "load", "hasOrders", "save"]);
    expect(companies.saved?.toPersistence().deletion).toMatchObject({
      deletedAt: NOW,
      byStaffId: "staff_1",
      byName: "Camille Durand",
      reason: "Doublon",
    });
    expect(events.factTypes()).toEqual(["company.archived"]);
    expect(events.traced[0]?.journalFact().payload).toEqual({
      subjectLabel: ENSEIGNE,
      reason: "Doublon",
    });
  });

  it("refuse un compte qui a des commandes : rien n'est sauvé, rien n'est inscrit", async () => {
    const { handler, companies, events } = deleteHandler({
      stored: company(),
      hasOrders: true,
    });

    await expect(
      handler.execute(new DeleteCompanyCommand("c1", "Doublon", "staff_1")),
    ).rejects.toBeInstanceOf(CompanyHasOrdersError);
    expect(companies.saved).toBeNull();
    expect(events.factTypes()).toEqual([]);
  });

  it("société inconnue au verrou : 404 avant toute lecture", async () => {
    const { handler, calls } = deleteHandler({ stored: null, exists: false });

    await expect(
      handler.execute(new DeleteCompanyCommand("ghost", "Doublon", "staff_1")),
    ).rejects.toBeInstanceOf(CompanyNotFoundError);
    expect(calls).toEqual(["hierarchy", "lock"]);
  });

  it("refuse un principal qui a des sites rattachés, en disant de les détacher", async () => {
    const { handler, companies, events } = deleteHandler({ stored: company(null, true) });

    const refused = handler.execute(new DeleteCompanyCommand("c1", "Doublon", "staff_1"));
    await expect(refused).rejects.toBeInstanceOf(PrincipalWithSitesCannotBeDeletedError);
    await expect(refused).rejects.toThrow(
      "Ce compte a des sites rattachés : détachez-les d'abord.",
    );
    expect(companies.saved).toBeNull();
    expect(events.factTypes()).toEqual([]);
  });
});

class FixedSiretHolders extends SiretHolderReader {
  asked: { readonly siret: string; readonly except: string } | null = null;
  constructor(
    private readonly holder: SiretHolder | null,
    private readonly calls: Calls,
  ) {
    super();
  }
  activeHolderOtherThan(siret: string, exceptCompanyId: string): Promise<SiretHolder | null> {
    this.calls.push("siretHolder");
    this.asked = { siret, except: exceptCompanyId };
    return Promise.resolve(this.holder);
  }
}

describe("RestoreCompanyHandler", () => {
  function restoreHandler(stored: Company | null, holder: SiretHolder | null = null) {
    const calls: Calls = [];
    const companies = new RecordingCompanies(stored, calls);
    const events = new RecordingPublisher();
    const siretHolders = new FixedSiretHolders(holder, calls);
    const handler = new RestoreCompanyHandler(
      companies,
      new RecordingLock(stored !== null, calls),
      siretHolders,
      events,
      new DirectUnitOfWork(),
    );
    return { handler, companies, events, calls, siretHolders };
  }

  it("restaure le compte sous le verrou et inscrit le fait", async () => {
    const { handler, companies, events, calls, siretHolders } = restoreHandler(
      company(CompanyDeletion.reconstitute(NOW, "staff_1", null, "Doublon")),
    );

    await handler.execute(new RestoreCompanyCommand("c1"));

    expect(calls).toEqual(["lock", "load", "siretHolder", "save"]);
    expect(siretHolders.asked).toEqual({ siret: "81245678900021", except: "c1" });
    expect(companies.saved?.toPersistence().deletion).toBeNull();
    expect(events.factTypes()).toEqual(["company.unarchived"]);
  });

  it("refuse un compte qui n'est pas supprimé", async () => {
    const { handler, events } = restoreHandler(company());

    await expect(handler.execute(new RestoreCompanyCommand("c1"))).rejects.toBeInstanceOf(
      CompanyNotDeletedError,
    );
    expect(events.factTypes()).toEqual([]);
  });

  it("refuse, en nommant l'autre compte, un SIRET repris depuis la suppression", async () => {
    const { handler, companies, events } = restoreHandler(
      company(CompanyDeletion.reconstitute(NOW, "staff_1", null, "Doublon")),
      { reference: "C-7K2Q", name: "Chalet des Cimes" },
    );

    const refusal = handler.execute(new RestoreCompanyCommand("c1"));

    await expect(refusal).rejects.toBeInstanceOf(DeletedCompanySiretTakenError);
    await expect(refusal).rejects.toMatchObject({ code: "account.restore.siret_taken" });
    await expect(refusal).rejects.toThrow(
      "81245678900021 est désormais porté par le compte C-7K2Q (Chalet des Cimes)",
    );
    expect(companies.saved).toBeNull();
    expect(events.factTypes()).toEqual([]);
  });
});
