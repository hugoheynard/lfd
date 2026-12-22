import { inertCarriedCascade } from "./carried-activation-doubles.js";
import { CallLog, KnownStaff, RecordingHierarchyLock } from "./hierarchy-doubles.js";
import type { BillingAddressPayload, DeliveryAddressPayload } from "@lfd/contracts";

import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { Company } from "../../../domain/entities/company.js";
import { DeliveryAddressBook } from "../../../domain/entities/delivery-address-book.js";
import { CompanyAddressRepository } from "../../../domain/ports/company-address.repository.js";
import { CompanyContactRepository } from "../../../domain/ports/company-contact.repository.js";
import { CompanyRepository } from "../../../domain/ports/company.repository.js";
import { ContactDetails } from "../../../domain/value-objects/contact-details.js";
import { AddDeliveryAddressByStaffCommand } from "../add-delivery-address-by-staff.command.js";
import { GrantTermsCommand } from "../grant-terms.command.js";
import { SaveBillingAddressByStaffCommand } from "../save-billing-address-by-staff.command.js";
import { AddDeliveryAddressByStaffHandler } from "../add-delivery-address-by-staff.handler.js";
import { SaveBillingAddressByStaffHandler } from "../save-billing-address-by-staff.handler.js";
import { GrantTermsHandler } from "../grant-terms.handler.js";
import { RemoveContactByStaffCommand } from "../remove-contact-by-staff.command.js";
import { RemoveContactByStaffHandler } from "../remove-contact-by-staff.handler.js";
import { ChangeCompanyStatusCommand } from "../change-company-status.command.js";
import { ChangeCompanyStatusHandler } from "../change-company-status.handler.js";
import { RecordingAccountPaymentOpening } from "./account-payment-doubles.js";
import { COMPANY_LABEL, journalNames } from "./member-acts-doubles.js";
import { silentGestures } from "./site-gesture-doubles.js";
import { randomUUID } from "node:crypto";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { RecordingDurable } from "./durable-doubles.js";

/**
 * **Ce que le staff inscrit quand il touche au compte d'un client.**
 *
 * Ce qu'on tient ici n'est pas « le handler appelle le journal » — la
 * transaction et le port s'en chargent — mais **ce qu'il affirme**, et surtout
 * ce qu'il n'affirme pas : un acte nommé, une charge utile qui suffit à relire,
 * et aucune donnée personnelle versée dans un flux qu'on garde des années.
 *
 * Lot B du plan des phrases (2026-09-19) : chaque acte nomme la société au
 * moment du geste, en `subjectLabel`.
 */
const BILLING: BillingAddressPayload = {
  label: "Siège",
  ligne1: "18 rue des Archives",
  ligne2: "",
  codePostal: "75004",
  ville: "Paris",
  pays: "France",
};

const DELIVERY: DeliveryAddressPayload = {
  ...BILLING,
  label: "Boutique",
  isDefault: false,
  specs: {
    signatureRequired: false,
    note: "",
    slotList: { mode: "everyday", slots: [] },
    deliveryContact: null,
    gps: null,
  },
};

function sampleCompany(): Company {
  return Company.reconstitute({
    id: "c1",
    raisonSociale: "PQ Marais",
    enseigne: "Le Pain Quotidien",
    formeJuridique: "SAS",
    siret: "81245678900021",
    vatNumber: "",
    contact: ContactDetails.create({
      firstName: "Camille",
      lastName: "Rousseau",
      fonction: "",
      email: "camille@pqmarais.fr",
      phone: "",
    }),
    grantedTerms: [],
    requestedTerm: null,
    status: "active",
    activatedAt: new Date("2026-01-05T09:00:00Z"),
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
  });
}

function companies(): CompanyRepository {
  return {
    declareUnowned: () => Promise.resolve(""),
    existsBySiret: () => Promise.resolve(false),
    declareOwnedBy: () => Promise.resolve("company_new"),
    load: () => Promise.resolve(sampleCompany()),
    save: () => Promise.resolve(),
    kbisLocation: () => Promise.resolve(null),
  };
}

function addresses(): CompanyAddressRepository {
  return {
    findBilling: () => Promise.resolve(null),
    saveBilling: () => Promise.resolve(),
    loadDeliveryBook: () =>
      Promise.resolve(
        DeliveryAddressBook.reconstitute({ companyId: "c1", entries: [], defaultId: null }),
      ),
    saveDeliveryBook: () => Promise.resolve(),
  };
}

function contacts(): CompanyContactRepository {
  return {
    find: () => Promise.resolve(null),
    add: () => Promise.resolve("contact_new"),
    update: () => Promise.resolve(),
    remove: () => Promise.resolve(),
  };
}

describe("Les actes du staff au journal", () => {
  it("nomme le délai de paiement accordé, et porte la liste ENTIÈRE", async () => {
    const events = new RecordingPublisher();

    await new GrantTermsHandler(
      companies(),
      new RecordingAccountPaymentOpening(),
      events,
      new DirectUnitOfWork(),
      new FixedClock(new Date(0)),
    ).execute(new GrantTermsCommand("c1", ["monthly"], "staff_1", "sepa_debit"));

    expect(events.factTypes()).toEqual(["company.payment_terms_granted"]);
    // La liste entière, pas le delta : un retrait est le même geste qu'un ajout,
    // et une liste vide est une décision lisible — « plus aucun délai ».
    expect(events.traced[0]?.journalFact().payload).toEqual({
      subjectLabel: COMPANY_LABEL,
      terms: ["monthly"],
    });
  });

  it("nomme la suspension — c'est le fait dont on demande l'auteur le jour même", async () => {
    const events = new RecordingPublisher();

    await new ChangeCompanyStatusHandler(
      companies(),
      events,
      new DirectUnitOfWork(),
      new RecordingHierarchyLock(new CallLog()),
      new KnownStaff(),
      inertCarriedCascade(),
    ).execute(new ChangeCompanyStatusCommand("c1", "suspend", "impayés répétés", "staff_1"));

    expect(events.factTypes()).toEqual(["company.status_changed"]);
    expect(events.traced[0]?.journalFact().payload).toEqual({
      subjectLabel: COMPANY_LABEL,
      action: "suspend",
      reason: "impayés répétés",
    });
  });

  /**
   * Deux natures dans le même geste : l'acte du staff est TRACÉ (bloquant), la
   * pièce d'activation part par la boîte d'envoi, que son abonné de la
   * croissance écrit ensuite. Les confondre ferait échouer une saisie
   * d'adresse sur une statistique.
   */
  it("sépare l'acte tracé de la pièce d'activation, écrite dans la boîte d'envoi", async () => {
    const events = new RecordingPublisher();
    const durable = new RecordingDurable();

    await new SaveBillingAddressByStaffHandler(
      addresses(),
      events,
      new DirectUnitOfWork(),
      journalNames(companies(), addresses()),
      durable,
    ).execute(new SaveBillingAddressByStaffCommand("c1", BILLING));

    expect(events.factTypes()).toEqual(["company.billing_address_saved"]);
    expect(events.published).toHaveLength(1);
    expect(durable.facts.map((fact) => fact.key)).toEqual(["company.step_reached:c1:billing"]);
  });

  /** Régression : un double clic ajoutait deux adresses de livraison, deux faits. */
  it("rejoué sous la même clé, l'ajout d'adresse rend la même sans rien réécrire", async () => {
    const events = new RecordingPublisher();
    const book = addresses();
    const handler = new AddDeliveryAddressByStaffHandler(
      book,
      events,
      new FixedIdGenerator("addr"),
      new FixedClock(new Date("2026-02-03T10:00:00Z")),
      new DirectUnitOfWork(),
      journalNames(companies(), book),
      silentGestures(),
      inMemoryIntents(),
      new RecordingDurable(),
    );
    const key = randomUUID();

    const first = await handler.execute(
      new AddDeliveryAddressByStaffCommand("c1", DELIVERY, "staff_1", key),
    );
    const replayed = await handler.execute(
      new AddDeliveryAddressByStaffCommand("c1", DELIVERY, "staff_1", key),
    );

    expect(replayed).toBe(first);
    expect(events.traced).toHaveLength(1);
  });

  it("emporte le LIEU d'une adresse et son nom, jamais l'adresse entière", async () => {
    const events = new RecordingPublisher();
    const book = addresses();

    const addressId = await new AddDeliveryAddressByStaffHandler(
      book,
      events,
      new FixedIdGenerator("addr"),
      new FixedClock(new Date("2026-02-03T10:00:00Z")),
      new DirectUnitOfWork(),
      journalNames(companies(), book),
      silentGestures(),
      inMemoryIntents(),
      new RecordingDurable(),
    ).execute(new AddDeliveryAddressByStaffCommand("c1", DELIVERY, "staff_1", randomUUID()));

    // L'identifiant rendu est bien celui qui part au journal : sans lui, on
    // saurait qu'une adresse a été ajoutée sans savoir laquelle.
    expect(addressId).toBe("addr_000001");
    expect(events.traced[0]?.journalFact().payload).toEqual({
      subjectLabel: COMPANY_LABEL,
      address: { id: "addr_000001", ville: "Paris", codePostal: "75004" },
    });
    expect(JSON.stringify(events.traced[0]?.journalFact())).not.toContain("rue des Archives");
  });

  /**
   * Le journal se relit largement et se garde longtemps : y verser les
   * coordonnées d'une personne en ferait un annuaire parallèle, que rien
   * n'effacerait le jour où le contact demande à disparaître.
   */
  it("ne verse aucune coordonnée personnelle dans un fait de contact", async () => {
    const events = new RecordingPublisher();

    await new RemoveContactByStaffHandler(
      contacts(),
      events,
      new DirectUnitOfWork(),
      journalNames(companies(), addresses()),
      silentGestures(),
    ).execute(new RemoveContactByStaffCommand("c1", "contact_9"));

    expect(events.factTypes()).toEqual(["company.contact_removed"]);
    expect(events.traced[0]?.journalFact().payload).toEqual({
      subjectLabel: COMPANY_LABEL,
      contact: { id: "contact_9" },
    });
  });
});
