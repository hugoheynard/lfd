import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import type { JournaledEvent } from "../../../../../platform/journal/journal-fact.js";
import { STRICT_JOURNAL_FACTS } from "../../../../../platform/journal/__tests__/strict-journal-facts.js";
import { FixedIdentities } from "../../../../../legal-entities/channels/__tests__/printable-identity-doubles.js";
import { InvoiceIssuerSettings } from "../../../domain/entities/invoice-issuer-settings.js";
import { InvoiceIssuerSettingsRepository } from "../../../domain/ports/invoice-issuer-settings.repository.js";

export { declaredEntity } from "../../../../../legal-entities/channels/__tests__/printable-identity-doubles.js";

/**
 * Doublés des gestes de l'émetteur. Tous écrivent dans UN journal de bord
 * (`log`) : c'est ce qui permet d'affirmer l'ordre de l'écriture et du fait.
 * Chacun hérite du port abstrait.
 */
export class SettingSteps {
  readonly log: string[] = [];
}

/** Les réglages d'émission en mémoire ; `log`, s'il est fourni, reçoit chaque écriture. */
export class InMemoryInvoiceIssuerSettings extends InvoiceIssuerSettingsRepository {
  readonly rows = new Map<string, InvoiceIssuerSettings>();

  constructor(private readonly log?: string[]) {
    super();
  }

  load(legalEntityId: string): Promise<InvoiceIssuerSettings | null> {
    return Promise.resolve(this.rows.get(legalEntityId) ?? null);
  }

  save(issuer: InvoiceIssuerSettings): Promise<void> {
    this.log?.push("issuer:save");
    this.rows.set(issuer.legalEntityId, issuer);
    return Promise.resolve();
  }

  prefixHolder(prefix: string, exceptLegalEntityId: string): Promise<string | null> {
    const holder = [...this.rows.values()].find(
      (row) => row.legalEntityId !== exceptLegalEntityId && row.invoicePrefix?.value === prefix,
    );
    return Promise.resolve(holder?.legalEntityId ?? null);
  }
}

/** Les réglages d'une société qu'on vient de déclarer. */
export function openedIssuersFor(
  legalEntityId: string,
  log?: string[],
): InMemoryInvoiceIssuerSettings {
  const issuers = new InMemoryInvoiceIssuerSettings(log);
  issuers.rows.set(legalEntityId, InvoiceIssuerSettings.openFor(legalEntityId));
  return issuers;
}

/** Le canal de l'identité de la société, garni par le test. */
export class StepEntities extends FixedIdentities {
  constructor(readonly steps: SettingSteps) {
    super();
  }
}

export class StepUnitOfWork extends UnitOfWork {
  constructor(private readonly steps: SettingSteps) {
    super();
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    this.steps.log.push("uow:begin");
    const result = await work();
    this.steps.log.push("uow:end");
    return result;
  }
}

export class StepPublisher extends DomainEventPublisher {
  readonly traced: JournaledEvent[] = [];

  constructor(private readonly steps: SettingSteps) {
    super();
  }

  publish(): void {
    this.steps.log.push("publish");
  }

  publishTraced(event: JournaledEvent): Promise<void> {
    const fact = event.journalFact();
    STRICT_JOURNAL_FACTS.verify(fact.type, fact.payload);
    this.traced.push(event);
    this.steps.log.push(`journal:${fact.type}`);
    return Promise.resolve();
  }
}
