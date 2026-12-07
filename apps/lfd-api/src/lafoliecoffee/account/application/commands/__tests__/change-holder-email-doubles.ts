import {
  OpenableUnitOfWork,
  RecordingMail,
} from "../../../../../mail/channels/requests/__tests__/recording-mail.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { Company } from "../../../domain/entities/company.js";
import {
  CompanyMemberRepository,
  type CompanyMemberRecord,
  type KnownAccount,
} from "../../../domain/ports/company-member.repository.js";
import {
  CompanyOwnershipTransfer,
  type OwnershipTransferOutcome,
} from "../../../domain/ports/company-ownership-transfer.js";
import { CompanyRepository, type KbisLocation } from "../../../domain/ports/company.repository.js";
import { UserMailboxReader } from "../../../domain/ports/user-mailbox.reader.js";
import type { UserProfileRecord } from "../../../domain/ports/user-profile.repository.js";
import { ContactDetails } from "../../../domain/value-objects/contact-details.js";
import { AccountAccessOpener, type AccessOpening } from "../../services/account-access-opener.js";
import { FormerHolderNotice } from "../../services/former-holder-notice.js";
import type { AccessToGrant } from "../../services/grant-account-access.service.js";
import { ChangeHolderEmailHandler } from "../change-holder-email.handler.js";

/**
 * Les doubles du changement d'adresse du détenteur — des classes qui héritent
 * du port, et qui écrivent toutes dans le même journal d'appels : l'ORDRE
 * (accès, transaction, e-mail) est le sujet des tests.
 */

export const FORMER = {
  firstName: "Christophe",
  lastName: "Dumont",
  fonction: "Chef",
  email: "dumont.c@ccas.fr",
  phone: "06 11 22 33 44",
};

export const NEXT = { ...FORMER, email: "cuisine@ccas.fr" };

export const OWNER: KnownAccount = {
  userId: "user_former",
  subject: "auth0|former",
  firstName: "Christophe",
  status: "active",
  emailVerified: true,
};

/** Une société détenue, à la révision 3. */
export function heldCompany(
  contact: ContactDetails | null = ContactDetails.create(FORMER),
): Company {
  return Company.reconstitute({
    id: "cmp_1",
    raisonSociale: "CCAS",
    enseigne: "CCAS de Val",
    formeJuridique: "",
    siret: "",
    vatNumber: "",
    contact,
    grantedTerms: [],
    requestedTerm: null,
    status: "active",
    activatedAt: null,
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
    revision: 3,
  });
}

export class Companies extends CompanyRepository {
  readonly saved: Company[] = [];
  constructor(
    private readonly calls: string[],
    private readonly make: () => Company | null,
    private readonly saveFails: Error | null = null,
  ) {
    super();
  }
  load(): Promise<Company | null> {
    return Promise.resolve(this.make());
  }
  save(company: Company): Promise<void> {
    this.calls.push("save");
    if (this.saveFails !== null) {
      return Promise.reject(this.saveFails);
    }
    this.saved.push(company);
    return Promise.resolve();
  }
  existsBySiret(): Promise<boolean> {
    return Promise.resolve(false);
  }
  declareOwnedBy(): Promise<string> {
    return Promise.resolve("cmp_owned");
  }
  declareUnowned(): Promise<string> {
    return Promise.resolve("cmp_unowned");
  }
  kbisLocation(): Promise<KbisLocation | null> {
    return Promise.resolve(null);
  }
}

/** Le détenteur en place, et le compte qui porte (ou non) la nouvelle adresse. */
export class Members extends CompanyMemberRepository {
  constructor(
    private readonly owner: KnownAccount | null,
    private readonly target: KnownAccount | null,
  ) {
    super();
  }
  findAccountByEmail(): Promise<KnownAccount | null> {
    return Promise.resolve(this.target);
  }
  findOwner(): Promise<KnownAccount | null> {
    return Promise.resolve(this.owner);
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
}

export class Transfer extends CompanyOwnershipTransfer {
  readonly transfers: { from: string; to: string }[] = [];
  constructor(
    private readonly calls: string[],
    private readonly result: OwnershipTransferOutcome | Error = "done",
  ) {
    super();
  }
  transferOwnership(
    _companyId: string,
    from: string,
    to: string,
  ): Promise<OwnershipTransferOutcome> {
    this.calls.push("transfer");
    if (this.result instanceof Error) {
      return Promise.reject(this.result);
    }
    this.transfers.push({ from, to });
    return Promise.resolve(this.result);
  }
}

/** L'ouverture d'accès : rend la cible, ou le refus que le vrai service lèverait. */
export class Access extends AccountAccessOpener {
  readonly opened: AccessToGrant[] = [];
  constructor(
    private readonly calls: string[],
    private readonly result: string | Error = "user_target",
  ) {
    super();
  }
  open(input: AccessToGrant): Promise<AccessOpening> {
    this.calls.push("access");
    this.opened.push(input);
    const result = this.result;
    if (result instanceof Error) {
      return Promise.reject(result);
    }
    return Promise.resolve({
      userId: result,
      outcome: "attached",
      announce: () => {
        this.calls.push("announce");
        return Promise.resolve(true);
      },
    });
  }
}

/** Une unité de travail directe qui marque ses bornes. */
export class MarkedUnitOfWork extends UnitOfWork {
  constructor(private readonly calls: string[]) {
    super();
  }
  async run<T>(work: () => Promise<T>): Promise<T> {
    this.calls.push("tx:begin");
    const result = await work();
    this.calls.push("tx:commit");
    return result;
  }
}

/** Le compte de l'ancien détenteur, tel que son profil le rend. */
export const FORMER_MAILBOX: UserProfileRecord = {
  userId: "user_former",
  firstName: "Christophe",
  lastName: "Dumont",
  email: "dumont.c@ccas.fr",
  phone: "",
};

export class Mailboxes extends UserMailboxReader {
  constructor(private readonly record: UserProfileRecord | null) {
    super();
  }
  findById(userId: string): Promise<UserProfileRecord | null> {
    return Promise.resolve(this.record?.userId === userId ? this.record : null);
  }
}

export interface Setup {
  readonly owner?: KnownAccount | null;
  readonly target?: KnownAccount | null;
  readonly company?: () => Company | null;
  readonly access?: string | Error;
  readonly transfer?: OwnershipTransferOutcome | Error;
  readonly saveFails?: Error;
  readonly formerMailbox?: UserProfileRecord | null;
  readonly noticeFails?: Error;
}

export function build(setup: Setup = {}) {
  const calls: string[] = [];
  const companies = new Companies(
    calls,
    setup.company ?? (() => heldCompany()),
    setup.saveFails ?? null,
  );
  const access = new Access(calls, setup.access ?? "user_target");
  const transfer = new Transfer(calls, setup.transfer ?? "done");
  const events = new RecordingPublisher();
  // Une unité de travail à part : l'avis ne s'écrit pas dans celle du transfert.
  const noticeWork = new OpenableUnitOfWork();
  const mail = new RecordingMail(noticeWork);
  mail.failWith = setup.noticeFails ?? null;
  const handler = new ChangeHolderEmailHandler(
    companies,
    new Members(setup.owner === undefined ? OWNER : setup.owner, setup.target ?? null),
    transfer,
    access,
    events,
    new MarkedUnitOfWork(calls),
    inMemoryIntents(),
    new FormerHolderNotice(
      new Mailboxes(setup.formerMailbox === undefined ? FORMER_MAILBOX : setup.formerMailbox),
      mail,
      noticeWork,
    ),
  );
  return { handler, calls, companies, access, transfer, events, mail };
}
