import type { CreateSubAccountPayload } from "@lfd/contracts";

import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { Company } from "../../../domain/entities/company.js";
import { SubAccountFollows } from "../../../domain/entities/sub-account-follows.js";
import {
  chaletCompany,
  principalCompany,
} from "../../../domain/entities/__tests__/company-hierarchy-fixtures.js";
import { InvalidEmailError } from "../../../domain/errors/account-errors.js";
import { ContactDetails } from "../../../domain/value-objects/contact-details.js";
import { CompanyContactBook } from "../../services/company-contact-book.service.js";
import { CarriedSitesCascade } from "../../services/carried-sites-cascade.js";
import { AddContactByStaffCommand } from "../add-contact-by-staff.command.js";
import { AddContactByStaffHandler } from "../add-contact-by-staff.handler.js";
import { ChangeCompanyStatusCommand } from "../change-company-status.command.js";
import { ChangeCompanyStatusHandler } from "../change-company-status.handler.js";
import { CreateSubAccountCommand } from "../create-sub-account.command.js";
import { CreateSubAccountHandler } from "../create-sub-account.handler.js";
import { FollowParentCommand } from "../follow-parent.command.js";
import { FollowParentHandler } from "../follow-parent.handler.js";
import { UpdateContactByStaffCommand } from "../update-contact-by-staff.command.js";
import { UpdateContactByStaffHandler } from "../update-contact-by-staff.handler.js";
import { UpdatePrimaryContactByStaffCommand } from "../update-primary-contact-by-staff.command.js";
import { UpdatePrimaryContactByStaffHandler } from "../update-primary-contact-by-staff.handler.js";
import {
  carriedActivation,
  FixedPendingSites,
  FixedReachability,
} from "./carried-activation-doubles.js";
import {
  CallLog,
  FollowsReaderOver,
  InMemoryAddresses,
  InMemoryCompanies,
  InMemoryFollows,
  KnownStaff,
  RecordingHierarchyLock,
  RecordingPricingJournal,
} from "./hierarchy-doubles.js";
import { FixedHolderAccountEmail } from "./holder-account-email-doubles.js";
import { KnownInHousePayers } from "./in-house-doubles.js";
import {
  InMemoryCompanies as SampleCompanies,
  InMemoryContacts,
  journalNames,
  NoKnownMembers,
} from "./member-acts-doubles.js";
import { silentGestures } from "./site-gesture-doubles.js";

const clock = new FixedClock(new Date("2030-03-01T08:00:00.000Z"));
const STAFF = new KnownStaff(new Map([["staff_1", { name: "Lou Martin", role: "Commerciale" }]]));
const AGENT = { staffUserId: "staff_1", name: "Lou Martin", role: "Commerciale" };
const PHONE_CONTACT = {
  firstName: "Paul",
  lastName: "Gardien",
  fonction: "Gardien",
  email: "paul@chalet.fr",
  phone: "06 00 00 00 00",
};

/** Le site `sub_new` créé par le handler, gardé pour être relu comme en base. */
class DeclaringCompanies extends InMemoryCompanies {
  private readonly declaredById = new Map<string, Company>();
  override declareUnowned(company: Company): Promise<string> {
    this.declaredById.set("sub_new", company);
    return super.declareUnowned(company);
  }
  override load(companyId: string): Promise<Company | null> {
    const declared = this.declaredById.get(companyId);
    return declared === undefined ? super.load(companyId) : Promise.resolve(declared);
  }
}

function chaletFollowingBilling(): SubAccountFollows {
  const follows = SubAccountFollows.none("chalet");
  follows.follow(
    "billing",
    chaletCompany(),
    principalCompany(),
    new Date(clock.now().getTime() - 1),
  );
  return follows;
}

function world(input: {
  readonly principal?: Company;
  readonly follows?: readonly SubAccountFollows[];
  readonly reachable?: readonly string[];
}) {
  const log = new CallLog();
  const companies = new DeclaringCompanies(
    log,
    new Map([
      ["groupe", input.principal ?? principalCompany()],
      ["chalet", chaletCompany()],
    ]),
  );
  const follows = new InMemoryFollows(
    log,
    new Map((input.follows ?? []).map((f) => [f.companyId, f])),
  );
  const events = new RecordingPublisher();
  const reachability = new FixedReachability(new Set(input.reachable ?? ["chalet", "sub_new"]));
  const activation = carriedActivation({
    companies,
    follows: new FollowsReaderOver(follows),
    reachability,
    clock,
    events,
  });
  const lock = new RecordingHierarchyLock(log);
  return { log, companies, follows, events, reachability, activation, lock };
}
type World = ReturnType<typeof world>;

type SiteContact = CreateSubAccountPayload["contact"];

function payload(
  follows: CreateSubAccountPayload["follows"],
  contact?: SiteContact,
): CreateSubAccountPayload {
  return {
    ...(contact === undefined ? {} : { contact }),
    raisonSociale: "",
    enseigne: "Chalet Edelweiss",
    formeJuridique: "",
    siret: "",
    siren: "",
    vatNumber: "",
    follows,
  };
}

function createSubAccount(
  w: World,
  follows: CreateSubAccountPayload["follows"],
  contact?: SiteContact,
): Promise<string> {
  return new CreateSubAccountHandler(
    w.companies,
    new InMemoryAddresses(),
    w.follows,
    w.lock,
    w.events,
    new FixedIdGenerator("addr"),
    clock,
    new DirectUnitOfWork(),
    new RecordingPricingJournal(),
    inMemoryIntents(),
    STAFF,
    new KnownInHousePayers(),
    w.activation,
  ).execute(
    new CreateSubAccountCommand("groupe", payload(follows, contact), false, "staff_1", "k-1"),
  );
}

function statusOf(w: World, id: string): Promise<string | undefined> {
  return w.companies.load(id).then((company) => company?.status);
}

describe("Créer un site", () => {
  it("qui suit la facturation d'un principal actif, joignable : il naît actif, au nom de l'agent", async () => {
    const w = world({});

    await createSubAccount(w, ["billing"]);

    const site = await w.companies.load("sub_new");
    expect(site?.status).toBe("active");
    expect(site?.activationMode).toBe("carried");
    expect(site?.toPersistence().activatedBy).toEqual(AGENT);
    expect(w.events.factTypes()).toContain("company.activated");
  });

  it("qui ne suit pas la facturation : il reste en attente, sans que le numéro soit demandé", async () => {
    const w = world({});

    await createSubAccount(w, ["contacts"]);

    expect(await statusOf(w, "sub_new")).toBe("pending");
    expect(w.reachability.asked).toEqual([]);
  });

  it("sans numéro : il reste en attente", async () => {
    const w = world({ reachable: [] });

    await createSubAccount(w, ["billing"]);

    expect(await statusOf(w, "sub_new")).toBe("pending");
    expect(w.events.factTypes()).not.toContain("company.activated");
  });

  it("avec un contact saisi : il devient le contact principal du site", async () => {
    const w = world({});

    await createSubAccount(w, ["billing"], {
      email: "paul@chalet.fr",
      phone: "06 00 00 00 00",
      firstName: "Paul",
      lastName: "",
    });

    const site = await w.companies.load("sub_new");
    expect(site?.toPersistence().contact).toMatchObject({
      firstName: "Paul",
      email: "paul@chalet.fr",
      phone: "06 00 00 00 00",
    });
  });

  it("sans contact saisi : le site n'a pas de contact principal", async () => {
    const w = world({});

    await createSubAccount(w, ["billing"]);

    expect((await w.companies.load("sub_new"))?.contact).toBeNull();
  });

  it("refuse un e-mail de contact invalide, au domaine", async () => {
    const w = world({});

    await expect(
      createSubAccount(w, ["billing"], {
        email: "pas-un-mail",
        phone: "06 00 00 00 00",
        firstName: "",
        lastName: "",
      }),
    ).rejects.toBeInstanceOf(InvalidEmailError);
    expect(w.events.factTypes()).toEqual([]);
  });
});

describe("Commencer à suivre", () => {
  function follow(w: World, aspect: "billing" | "contacts"): Promise<void> {
    return new FollowParentHandler(
      w.companies,
      w.follows,
      w.lock,
      w.events,
      clock,
      new DirectUnitOfWork(),
      new RecordingPricingJournal(),
      new KnownInHousePayers(),
      w.activation,
      STAFF,
    ).execute(new FollowParentCommand("chalet", aspect, "staff_1"));
  }

  it("la facturation d'un principal actif active le site joignable, sous le verrou", async () => {
    const w = world({});

    await follow(w, "billing");

    expect(w.log.calls[0]).toBe("lock");
    expect(await statusOf(w, "chalet")).toBe("active");
  });

  it("les contacts n'activent rien", async () => {
    const w = world({});

    await follow(w, "contacts");

    expect(await statusOf(w, "chalet")).toBe("pending");
  });
});

describe("Réactiver un principal", () => {
  function changeStatus(w: World, action: "reactivate" | "suspend", sites: FixedPendingSites) {
    return new ChangeCompanyStatusHandler(
      w.companies,
      w.events,
      new DirectUnitOfWork(),
      w.lock,
      STAFF,
      new CarriedSitesCascade(sites, w.activation, clock),
    ).execute(new ChangeCompanyStatusCommand("groupe", action, "Règlement reçu", "staff_1"));
  }

  it("active ses sites en attente qui le suivent en facturation, verrou pris d'abord", async () => {
    const w = world({
      principal: principalCompany("suspended"),
      follows: [chaletFollowingBilling()],
    });
    const sites = new FixedPendingSites(new Map([["groupe", ["chalet"]]]));

    await changeStatus(w, "reactivate", sites);

    expect(w.log.calls[0]).toBe("lock");
    expect(await statusOf(w, "chalet")).toBe("active");
  });

  it("une suspension ne cherche aucun site", async () => {
    const w = world({ follows: [chaletFollowingBilling()] });
    const sites = new FixedPendingSites(new Map([["groupe", ["chalet"]]]));

    await changeStatus(w, "suspend", sites);

    expect(sites.asked).toEqual([]);
    expect(await statusOf(w, "chalet")).toBe("pending");
  });
});

describe("L'équipe saisit un numéro sur le site", () => {
  function book(): CompanyContactBook {
    return new CompanyContactBook(
      new SampleCompanies(),
      new InMemoryContacts(),
      new NoKnownMembers(),
    );
  }

  it("ajouter un interlocuteur : verrou d'abord, puis le site porté s'active", async () => {
    const w = world({ follows: [chaletFollowingBilling()] });

    await new AddContactByStaffHandler(
      book(),
      w.events,
      new DirectUnitOfWork(),
      journalNames(),
      silentGestures(),
      inMemoryIntents(),
      w.lock,
      STAFF,
      w.activation,
    ).execute(new AddContactByStaffCommand("chalet", PHONE_CONTACT, "orders", "staff_1", "k-2"));

    expect(w.log.calls[0]).toBe("lock");
    expect(await statusOf(w, "chalet")).toBe("active");
  });

  it("modifier un interlocuteur : le site porté s'active", async () => {
    const w = world({ follows: [chaletFollowingBilling()] });
    const contacts = book();
    const contactId = await contacts.add(
      "chalet",
      ContactDetails.create({ ...PHONE_CONTACT, phone: "" }),
      "orders",
    );

    await new UpdateContactByStaffHandler(
      contacts,
      w.events,
      new DirectUnitOfWork(),
      journalNames(),
      silentGestures(),
      w.lock,
      STAFF,
      w.activation,
    ).execute(
      new UpdateContactByStaffCommand("chalet", contactId, PHONE_CONTACT, "orders", "staff_1"),
    );

    expect(await statusOf(w, "chalet")).toBe("active");
  });

  it("modifier le détenteur : verrou d'abord, puis le site porté s'active", async () => {
    const w = world({ follows: [chaletFollowingBilling()] });

    await new UpdatePrimaryContactByStaffHandler(
      new SampleCompanies(),
      w.events,
      new DirectUnitOfWork(),
      silentGestures(),
      new FixedHolderAccountEmail(null),
      w.lock,
      STAFF,
      w.activation,
    ).execute(
      new UpdatePrimaryContactByStaffCommand("chalet", "staff_1", {
        ...PHONE_CONTACT,
        email: "camille@pqmarais.fr",
      }),
    );

    expect(w.log.calls[0]).toBe("lock");
    expect(await statusOf(w, "chalet")).toBe("active");
  });
});
