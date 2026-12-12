import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { InMemoryGestureIntentLedger } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { SequentialIds } from "../../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import { EntityNames } from "../../../../../../legal-entities/channels/readings/index.js";
import {
  AccountingActivity,
  BTOB_SALES_ACTIVITY_ID,
  type AccountingActivityState,
} from "../../../domain/entities/accounting-activity.js";
import { ManualInvoiceArticle } from "../../../domain/entities/manual-invoice-article.js";
import {
  AccountingActivitiesReader,
  AccountingActivityRepository,
} from "../../../domain/ports/accounting-activity.repository.js";
import { ManualInvoiceArticleRepository } from "../../../domain/ports/manual-invoice-article.repository.js";
import {
  ManualInvoiceSettingsReader,
  ManualInvoiceSettingsRepository,
} from "../../../domain/ports/manual-invoice-settings.repository.js";
import {
  defaultManualInvoiceSettings,
  type ManualInvoiceSettings,
} from "../../../domain/value-objects/manual-invoice-settings.js";

/**
 * Les doubles du référentiel de la facture libre : des mémoires qui
 * héritent des ports, une horloge figée (les jours ne sont comparés qu'à
 * elle), le publieur qui confronte chaque fait au catalogue.
 */

export const REF_NOW = new Date("2026-12-12T09:00:00.000Z");
/** Le jour de Paris de `REF_NOW`. */
export const REF_TODAY = "2026-12-12";
export const REF_YESTERDAY = "2026-12-11";
export const REF_ENTITY = "le_lfd";

/** Les activités, gardées comme le dépôt les garde : un état relu à chaque chargement. */
export class MemoryActivities extends AccountingActivityRepository {
  readonly states = new Map<string, AccountingActivityState>([
    [
      BTOB_SALES_ACTIVITY_ID,
      {
        id: BTOB_SALES_ACTIVITY_ID,
        name: "BTOB - ventes PF",
        accounts: [{ ratePercent: 5.5, effectiveFrom: "2000-01-01", account: "701400" }],
      },
    ],
  ]);

  load(id: string): Promise<AccountingActivity | null> {
    const state = this.states.get(id);
    return Promise.resolve(state === undefined ? null : AccountingActivity.restore(state));
  }

  save(activity: AccountingActivity): Promise<void> {
    this.states.set(activity.id, {
      id: activity.id,
      name: activity.name,
      accounts: activity.accounts,
    });
    return Promise.resolve();
  }
}

export class ActivitiesReading extends AccountingActivitiesReader {
  constructor(private readonly memory: MemoryActivities) {
    super();
  }
  all(): Promise<readonly AccountingActivity[]> {
    return Promise.resolve(
      [...this.memory.states.values()].map((state) => AccountingActivity.restore(state)),
    );
  }
  byIds(ids: readonly string[]): Promise<readonly AccountingActivity[]> {
    return this.all().then((all) => all.filter((activity) => ids.includes(activity.id)));
  }
}

export class MemoryArticles extends ManualInvoiceArticleRepository {
  readonly saved = new Map<string, ManualInvoiceArticle>();
  load(id: string): Promise<ManualInvoiceArticle | null> {
    const article = this.saved.get(id);
    return Promise.resolve(
      article === undefined ? null : ManualInvoiceArticle.restore(article.toState()),
    );
  }
  save(article: ManualInvoiceArticle): Promise<void> {
    this.saved.set(article.id, article);
    return Promise.resolve();
  }
}

export class MemorySettings extends ManualInvoiceSettingsReader {
  readonly stored = new Map<string, ManualInvoiceSettings>();
  of(legalEntityId: string): Promise<ManualInvoiceSettings> {
    return Promise.resolve(
      this.stored.get(legalEntityId) ?? defaultManualInvoiceSettings(legalEntityId),
    );
  }
}

export class SettingsWriting extends ManualInvoiceSettingsRepository {
  constructor(private readonly memory: MemorySettings) {
    super();
  }
  save(settings: ManualInvoiceSettings): Promise<void> {
    this.memory.stored.set(settings.legalEntityId, settings);
    return Promise.resolve();
  }
}

export class KnownEntities extends EntityNames {
  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(ids.filter((id) => id === REF_ENTITY).map((id) => [id, "La Folie Douce SAS"])),
    );
  }
}

/** Tout ce qu'un geste du référentiel lit et écrit, sur les mêmes mémoires. */
export function referenceWorld() {
  const clock = new FixedClock(REF_NOW);
  const activities = new MemoryActivities();
  const settings = new MemorySettings();
  return {
    clock,
    activities,
    activitiesReading: new ActivitiesReading(activities),
    articles: new MemoryArticles(),
    settings,
    settingsWriting: new SettingsWriting(settings),
    entities: new KnownEntities(),
    events: new RecordingPublisher(),
    uow: new DirectUnitOfWork(),
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    ids: new SequentialIds(),
  };
}
