import type { BillingAddressPayload, DeliveryAddressPayload } from "@lfd/contracts";

import { Company } from "../../../domain/entities/company.js";
import { DeliveryAddressBook } from "../../../domain/entities/delivery-address-book.js";
import { CompanyAddressRepository } from "../../../domain/ports/company-address.repository.js";
import { CompanyAddressReader } from "../../../domain/ports/company-address.reader.js";
import {
  CompanyContactRepository,
  type StoredContact,
} from "../../../domain/ports/company-contact.repository.js";
import {
  CompanyMemberRepository,
  type CompanyMemberRecord,
  type KnownAccount,
} from "../../../domain/ports/company-member.repository.js";
import { CompanyRepository } from "../../../domain/ports/company.repository.js";
import {
  UserProfileRepository,
  type UserProfileRecord,
} from "../../../domain/ports/user-profile.repository.js";
import { AccountJournalNames } from "../../services/account-journal-names.service.js";
import { MembershipReader } from "../../../domain/ports/membership.reader.js";
import { InvitationRenewal } from "../../../domain/ports/invitation-renewal.js";
import type { AssignableRole, CompanyRole } from "../../../domain/value-objects/company-role.js";
import {
  ContactDetails,
  contactSnapshotOf,
} from "../../../domain/value-objects/contact-details.js";
import { withSlotList } from "../../../domain/services/delivery-slot-list.js";

/**
 * Les doubles des gestes du client sur son compte — des classes qui héritent
 * du port, pour que le compilateur les tienne alignés sur lui.
 *
 * Les coordonnées semées ici (rue, e-mail, téléphone) sont celles que les
 * specs cherchent ensuite dans les faits, et ne doivent jamais y trouver.
 */
export const STREET = "18 rue des Archives";
export const EMAIL = "achats@pqmarais.fr";
export const PHONE = "06 11 22 33 44";

export const BILLING: BillingAddressPayload = {
  label: "Siège",
  ligne1: STREET,
  ligne2: "",
  codePostal: "75004",
  ville: "Paris",
  pays: "France",
};

export const DELIVERY: DeliveryAddressPayload = {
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

/** Le gestionnaire de la société : tous les murs le laissent passer. */
export class OwnerMembership extends MembershipReader {
  roleOf(): Promise<CompanyRole | null> {
    return Promise.resolve("owner");
  }
}

/** Une société témoin, identité légale encore incomplète. */
export function sampleCompany(): Company {
  return Company.reconstitute({
    id: "c1",
    raisonSociale: "PQ Marais",
    enseigne: "Le Pain Quotidien",
    formeJuridique: "",
    siret: "",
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
    status: "pending",
    activatedAt: null,
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
  });
}

/** La société, chargée une fois et gardée : deux gestes successifs voient le même état. */
export class InMemoryCompanies extends CompanyRepository {
  readonly saved: Company[] = [];
  private readonly company = sampleCompany();

  existsBySiret(): Promise<boolean> {
    return Promise.resolve(false);
  }
  load(): Promise<Company | null> {
    return Promise.resolve(this.company);
  }
  save(company: Company): Promise<void> {
    this.saved.push(company);
    return Promise.resolve();
  }
  declareOwnedBy(): Promise<string> {
    return Promise.resolve("company_new");
  }
  declareUnowned(): Promise<string> {
    return Promise.resolve("company_new");
  }
  kbisLocation(): Promise<null> {
    return Promise.resolve(null);
  }
}

/** Un carnet d'adresses qui porte déjà `a1`, et garde son état entre deux gestes. */
export class InMemoryAddresses extends CompanyAddressRepository {
  readonly writes: string[] = [];
  private readonly book = DeliveryAddressBook.reconstitute({
    companyId: "c1",
    entries: [
      {
        id: "a1",
        lines: { ...BILLING },
        specs: withSlotList(DELIVERY.specs, null),
        depositAllowed: false,
        doorstepRule: null,
        crateDelivery: null,
        parking: null,
        createdAt: new Date("2026-01-01T08:00:00Z"),
        archivedAt: null,
      },
    ],
    defaultId: "a1",
  });

  private billing: BillingAddressPayload | null = null;

  findBilling(): Promise<BillingAddressPayload | null> {
    return Promise.resolve(this.billing);
  }
  saveBilling(_companyId: string, payload: BillingAddressPayload): Promise<void> {
    this.writes.push("billing");
    this.billing = payload;
    return Promise.resolve();
  }
  loadDeliveryBook(): Promise<DeliveryAddressBook> {
    return Promise.resolve(this.book);
  }
  saveDeliveryBook(): Promise<void> {
    this.writes.push("book");
    return Promise.resolve();
  }
}

/** La lecture des adresses : `a1` seule, pour la règle de rattachement de la préférence. */
export class AddressReaderWithA1 extends CompanyAddressReader {
  read() {
    return Promise.resolve({
      billing: null,
      deliveries: [
        {
          id: "a1",
          ...BILLING,
          isDefault: true,
          specs: withSlotList(DELIVERY.specs, null),
          procedureStepCount: 0,
          depositAllowed: false,
        },
      ],
    });
  }
}

export class InMemoryContacts extends CompanyContactRepository {
  readonly writes: string[] = [];
  private readonly stored = new Map<string, StoredContact>();

  find(_companyId: string, contactId: string): Promise<StoredContact | null> {
    return Promise.resolve(this.stored.get(contactId) ?? null);
  }
  add(): Promise<string> {
    this.writes.push("add");
    return Promise.resolve("contact_new");
  }
  update(
    _companyId: string,
    contactId: string,
    details: ContactDetails,
    role: AssignableRole,
  ): Promise<void> {
    this.writes.push("update");
    this.stored.set(contactId, { details: contactSnapshotOf(details), role });
    return Promise.resolve();
  }
  remove(): Promise<void> {
    this.writes.push("remove");
    return Promise.resolve();
  }
}

/** Aucun compte connu : le carnet de contacts n'a aucun accès à aligner. */
export class NoKnownMembers extends CompanyMemberRepository {
  findAccountByEmail(): Promise<KnownAccount | null> {
    return Promise.resolve(null);
  }
  createInvited(): Promise<string> {
    return Promise.resolve("user_new");
  }
  rebindSubject(): Promise<void> {
    return Promise.resolve();
  }
  bindGuestSubject(): Promise<void> {
    return Promise.resolve();
  }
  attach(): Promise<void> {
    return Promise.resolve();
  }
  alignRole(): Promise<void> {
    return Promise.resolve();
  }
  findMember(): Promise<CompanyMemberRecord | null> {
    return Promise.resolve(null);
  }
  findOwner(): Promise<KnownAccount | null> {
    return Promise.resolve(null);
  }
}

/** Une seule personne connue : Camille Rousseau, sous l'id `u1`. */
export class OneProfile extends UserProfileRepository {
  findById(userId: string): Promise<UserProfileRecord | null> {
    return Promise.resolve(
      userId === "u1"
        ? {
            userId,
            firstName: "Camille",
            lastName: "Rousseau",
            email: "camille@pqmarais.fr",
            phone: "",
          }
        : null,
    );
  }
  findIdByEmail(): Promise<string | null> {
    return Promise.resolve(null);
  }
  save(): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * Les noms que les faits figent, lus dans les mêmes doubles que les gestes :
 * la société témoin (« Le Pain Quotidien ») et son carnet (`a1`, « Siège »).
 */
export function journalNames(
  companies: CompanyRepository = new InMemoryCompanies(),
  addresses: CompanyAddressRepository = new InMemoryAddresses(),
): AccountJournalNames {
  return new AccountJournalNames(companies, addresses, new OneProfile());
}

/** Le nom de la société témoin, tel que les faits le figent. */
export const COMPANY_LABEL = "Le Pain Quotidien";

/** Le renouvellement doublé : retient ce qu'on lui demande, rend la société choisie. */
export class RecordingRenewal extends InvitationRenewal {
  readonly renewed: { userId: string; companyId: string | null; at: Date }[] = [];

  constructor(private readonly found: string | null = "cmp_shown") {
    super();
  }

  renew(userId: string, companyId: string | null, at: Date): Promise<string | null> {
    this.renewed.push({ userId, companyId, at });
    return Promise.resolve(this.found === null ? null : (companyId ?? this.found));
  }
}
