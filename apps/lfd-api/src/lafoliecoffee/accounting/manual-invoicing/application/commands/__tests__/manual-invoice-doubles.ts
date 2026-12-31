import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { InMemoryGestureIntentLedger } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  CountingNumbering,
  MemoryInvoices,
  SequentialIds,
} from "../../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import {
  BUYER,
  SELLER,
} from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { EntityNames } from "../../../../../../legal-entities/channels/readings/index.js";
import type { StatementBuyer } from "../../../../domain/entities/billing-statement.js";
import {
  LedgerCodeRegister,
  type LedgerAccount,
} from "../../../../domain/entities/ledger-code-register.js";
import type { CreditorSnapshot } from "../../../../domain/creditor-snapshot.js";
import { CreditorReader } from "../../../../domain/ports/creditor.reader.js";
import { LedgerCodeRegisterRepository } from "../../../../domain/ports/ledger-code-register.repository.js";
import { PayerCollectionMeansReader } from "../../../../domain/ports/payer-collection-means.reader.js";
import { StatementBuyerReader } from "../../../../domain/ports/statement-buyer.reader.js";
import type { PayerMeansEntry } from "../../../../domain/services/collection-means-timeline.js";
import { CREDITOR } from "../../../../domain/services/__tests__/collection-fixtures.js";
import { memoryRequests } from "../../../../application/services/__tests__/invoice-issuer-doubles.js";
import { RecordingDurable } from "../../../../application/commands/__tests__/notice-doubles.js";
import { MemoryInvoiceNoticeHolds } from "../../../../application/services/__tests__/invoice-notice-hold-doubles.js";
import {
  AccountingActivity,
  BTOB_SALES_ACTIVITY_ID,
} from "../../../domain/entities/accounting-activity.js";
import type { ManualInvoiceArticleState } from "../../../domain/entities/manual-invoice-article.js";
import type { OneOffBuyer, OneOffBuyerState } from "../../../domain/entities/one-off-buyer.js";
import { AccountingActivitiesReader } from "../../../domain/ports/accounting-activity.repository.js";
import {
  ManualInvoiceActivitiesReader,
  ManualInvoiceActivityRecorder,
  type ManualInvoiceActivity,
} from "../../../domain/ports/manual-invoice-activities.js";
import { ManualInvoiceArticlesReader } from "../../../domain/ports/manual-invoice-article.repository.js";
import { ManualInvoiceSettingsReader } from "../../../domain/ports/manual-invoice-settings.repository.js";
import {
  OneOffBuyerRepository,
  OneOffBuyersReader,
} from "../../../domain/ports/one-off-buyer.repository.js";
import {
  defaultManualInvoiceSettings,
  type ManualInvoiceSettings,
  type ManualNoticeSending,
} from "../../../domain/value-objects/manual-invoice-settings.js";
import { ManualInvoiceBuyers } from "../../manual-invoice-buyers.js";
import { ManualInvoiceEmission } from "../../manual-invoice-emission.js";
import { ManualInvoicePreparation } from "../../manual-invoice-preparation.js";
import { ManualInvoiceTerms } from "../../manual-invoice-terms.js";
import { ManualCreditNoteNotice } from "../../manual-credit-note-notice.js";
import { CreditManualInvoiceHandler } from "../credit-manual-invoice.handler.js";
import { IssueManualInvoiceHandler } from "../issue-manual-invoice.handler.js";
import {
  FakeCandidates,
  FakeMandates,
  MemoryInvoiceCollections,
  Steps,
} from "../../../../application/commands/__tests__/collection-doubles.js";
import {
  FixedModeDates,
  FixedPayerModes,
} from "../../../../application/commands/__tests__/monthly-invoice-doubles.js";
import { FixedInHousePayers } from "../../../../../account/application/commands/__tests__/in-house-doubles.js";
import { ManualDirectDebit } from "../../manual-direct-debit.js";
import { recordingPayLinkOpener } from "../../../../application/services/__tests__/invoice-pay-link-doubles.js";

/**
 * Les doubles de l'émission d'une facture libre : l'émission réelle du bloc
 * (`memoryRequests`), sur des mémoires, au vendeur des fixtures. Les dates
 * ne sont comparées qu'entre elles : l'horloge est figée.
 */

export const ENTITY = SELLER.legalEntityId;
export const EVENTS_ACTIVITY = "events";
export const NOW = new Date("2026-12-11T09:00:00.000Z");
export const TODAY = "2026-12-11";

export const ACTIVITIES = [
  AccountingActivity.restore({
    id: BTOB_SALES_ACTIVITY_ID,
    name: "BTOB - ventes PF",
    accounts: [],
  }),
  AccountingActivity.restore({ id: EVENTS_ACTIVITY, name: "Événements", accounts: [] }),
];

export const ARTICLE: ManualInvoiceArticleState = {
  id: "art_coffret",
  code: "COFFRET",
  label: "Coffret",
  unitCode: "H87",
  defaultUnitPriceMillicents: 2_000_000,
  vatRatePercent: 5.5,
  activityId: BTOB_SALES_ACTIVITY_ID,
  createdAt: NOW,
  createdByStaffId: "staff_1",
  archivedAt: null,
};

class Activities extends AccountingActivitiesReader {
  all(): Promise<readonly AccountingActivity[]> {
    return Promise.resolve(ACTIVITIES);
  }
  byIds(ids: readonly string[]): Promise<readonly AccountingActivity[]> {
    return Promise.resolve(ACTIVITIES.filter((activity) => ids.includes(activity.id)));
  }
}

class Articles extends ManualInvoiceArticlesReader {
  active(): Promise<readonly ManualInvoiceArticleState[]> {
    return Promise.resolve([ARTICLE]);
  }
}

export class Settings extends ManualInvoiceSettingsReader {
  sundryCode: string | null = "CDIVERS";
  noticeSending: ManualNoticeSending = "manual";
  directDebitOpen = false;
  of(legalEntityId: string): Promise<ManualInvoiceSettings> {
    return Promise.resolve({
      ...defaultManualInvoiceSettings(legalEntityId),
      sundryCustomersLedgerCode: this.sundryCode,
      noticeSending: this.noticeSending,
      directDebitOpen: this.directDebitOpen,
    });
  }
}

class Names extends EntityNames {
  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(ids.filter((id) => id === ENTITY).map((id) => [id, SELLER.name])),
    );
  }
}

class Companies extends StatementBuyerReader {
  buyersOf(ids: readonly string[]): Promise<ReadonlyMap<string, StatementBuyer>> {
    return Promise.resolve(
      new Map(ids.filter((id) => id === BUYER.companyId).map((id) => [id, BUYER])),
    );
  }
}

export class MemoryOneOffs extends OneOffBuyerRepository {
  readonly created: OneOffBuyerState[] = [];
  create(buyer: OneOffBuyer): Promise<void> {
    this.created.push(buyer.toState());
    return Promise.resolve();
  }
}

/** Les ponctuels, relus dans ce que la création a écrit. */
export class CreatedOneOffs extends OneOffBuyersReader {
  constructor(private readonly memory: MemoryOneOffs) {
    super();
  }
  byIds(ids: readonly string[]): Promise<readonly OneOffBuyerState[]> {
    return Promise.resolve(this.memory.created.filter((buyer) => ids.includes(buyer.id)));
  }
}

export class MemoryRegister extends LedgerCodeRegisterRepository {
  readonly stored: LedgerAccount[] = [];
  loadForUpdate(): Promise<LedgerCodeRegister> {
    return Promise.resolve(LedgerCodeRegister.of(this.stored));
  }
  save(register: LedgerCodeRegister): Promise<void> {
    this.stored.push(...register.added);
    return Promise.resolve();
  }
}

export class PayerMeans extends PayerCollectionMeansReader {
  entries: readonly PayerMeansEntry[] = [];
  entriesOf(): Promise<readonly PayerMeansEntry[]> {
    return Promise.resolve(this.entries);
  }
}

class Creditors extends CreditorReader {
  snapshot(): Promise<CreditorSnapshot | null> {
    return Promise.resolve({ ...CREDITOR, legalEntityId: ENTITY });
  }
  soleIssuer(): Promise<CreditorSnapshot | null> {
    return Promise.resolve(null);
  }
}

export class MemoryRecorder extends ManualInvoiceActivityRecorder {
  readonly recorded: ManualInvoiceActivity[] = [];
  record(activity: ManualInvoiceActivity): Promise<void> {
    this.recorded.push(activity);
    return Promise.resolve();
  }

  holdActivityOf(invoiceId: string): Promise<string | null> {
    const found = this.recorded.find((activity) => activity.invoiceId === invoiceId);
    return Promise.resolve(found?.activityId ?? null);
  }
}

/** L'activité des pièces, relue dans ce que l'inscription a écrit. */
export class RecordedActivities extends ManualInvoiceActivitiesReader {
  constructor(private readonly recorder: MemoryRecorder) {
    super();
  }
  activitiesOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(
        this.recorder.recorded
          .filter((entry) => invoiceIds.includes(entry.invoiceId))
          .map((entry) => [entry.invoiceId, entry.activityId]),
      ),
    );
  }
}

/** Tout câblé sur les mêmes mémoires. */
export function manualWorld() {
  const clock = new FixedClock(NOW);
  const uow = new DirectUnitOfWork();
  const events = new RecordingPublisher();
  const invoices = new MemoryInvoices();
  const settings = new Settings();
  const oneOffs = new MemoryOneOffs();
  const register = new MemoryRegister();
  const means = new PayerMeans();
  const recorder = new MemoryRecorder();
  const ids = new SequentialIds();
  const holds = new MemoryInvoiceNoticeHolds();
  const requests = memoryRequests({
    numbering: new CountingNumbering(),
    invoices,
    clock,
    events,
    uow,
    durable: new RecordingDurable(),
  });
  const preparation = new ManualInvoicePreparation(new Activities(), new Articles(), new Names());
  const buyers = new ManualInvoiceBuyers(
    new Companies(),
    oneOffs,
    new CreatedOneOffs(oneOffs),
    register,
    ids,
  );
  const payLinkOpener = recordingPayLinkOpener();
  const collections = new MemoryInvoiceCollections();
  const mandates = new FakeMandates();
  const inHouse = new FixedInHousePayers();
  const candidates = new FakeCandidates(new Steps());
  const payerModes = new FixedPayerModes([]);
  const directDebit = new ManualDirectDebit(
    mandates,
    new Creditors(),
    inHouse,
    candidates,
    new FixedModeDates(),
    payerModes,
  );
  const terms = new ManualInvoiceTerms(means, new Creditors(), directDebit);
  const emission = new ManualInvoiceEmission(
    requests,
    buyers,
    terms,
    recorder,
    holds,
    events,
    payLinkOpener.opener,
    collections,
  );
  const handler = new IssueManualInvoiceHandler(
    preparation,
    emission,
    settings,
    uow,
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    clock,
    ids,
  );
  const creditDurable = new RecordingDurable();
  const credit = new CreditManualInvoiceHandler(
    requests,
    new RecordedActivities(recorder),
    recorder,
    new ManualCreditNoteNotice(settings, holds, holds, creditDurable),
    events,
    uow,
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    clock,
    ids,
    collections,
  );
  return {
    collections,
    mandates,
    candidates,
    terms,
    directDebit,
    handler,
    payLinks: payLinkOpener.links,
    preparation,
    emission,
    buyers,
    clock,
    uow,
    ids,
    requests,
    credit,
    invoices,
    settings,
    oneOffs,
    register,
    means,
    recorder,
    events,
    holds,
    creditDurable,
  };
}
