import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { Company } from "../../../domain/entities/company.js";
import { CompanyNotFoundError } from "../../../domain/errors/account-errors.js";
import { NotedContactNotFoundError } from "../../../domain/errors/noted-contact-errors.js";
import { CompanyRepository } from "../../../domain/ports/company.repository.js";
import {
  NotedContactReader,
  type StoredNotedContact,
} from "../../../domain/ports/noted-contact.reader.js";
import { WithdrawCompanyContactCommand } from "../withdraw-company-contact.command.js";
import { WithdrawCompanyContactHandler } from "../withdraw-company-contact.handler.js";

const ENSEIGNE = "Marais Café";
const CONTACT: StoredNotedContact = {
  id: "fact_1",
  mode: "phone",
  date: "2030-01-15",
  withdrawn: false,
};

function company(): Company {
  return Company.reconstitute({
    id: "c1",
    raisonSociale: "PQ Marais",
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
    directDebitBlock: null,
  });
}

/** Port d'écriture doublé : rend la société donnée. */
class StoredCompanies extends CompanyRepository {
  constructor(private readonly stored: Company | null) {
    super();
  }
  existsBySiret(): Promise<boolean> {
    return Promise.resolve(false);
  }
  load(): Promise<Company | null> {
    return Promise.resolve(this.stored);
  }
  save(): Promise<void> {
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

class StoredContacts extends NotedContactReader {
  constructor(private readonly stored: StoredNotedContact | null) {
    super();
  }
  find(): Promise<StoredNotedContact | null> {
    return Promise.resolve(this.stored);
  }
}

function setup(contact: StoredNotedContact | null, stored: Company | null = company()) {
  const events = new RecordingPublisher();
  const handler = new WithdrawCompanyContactHandler(
    new StoredCompanies(stored),
    new StoredContacts(contact),
    events,
    new DirectUnitOfWork(),
  );
  return { events, run: () => handler.execute(new WithdrawCompanyContactCommand("c1", "fact_1")) };
}

describe("annuler un contact noté", () => {
  it("écrit l'annulation au journal, en désignant le contact", async () => {
    const { events, run } = setup(CONTACT);
    await run();
    expect(events.traced[0]?.journalFact()).toEqual({
      type: "company.contact_withdrawn",
      subjectType: "company",
      subjectId: "c1",
      payload: {
        subjectLabel: ENSEIGNE,
        notedContactId: "fact_1",
        mode: "phone",
        date: "2030-01-15",
      },
    });
  });

  it("n'écrit rien quand il est déjà annulé", async () => {
    const { events, run } = setup({ ...CONTACT, withdrawn: true });
    await run();
    expect(events.traced).toEqual([]);
  });

  it("refuse un contact qui n'est pas noté sur ce client, et une société inconnue", async () => {
    await expect(setup(null).run()).rejects.toBeInstanceOf(NotedContactNotFoundError);
    await expect(setup(CONTACT, null).run()).rejects.toBeInstanceOf(CompanyNotFoundError);
  });
});
