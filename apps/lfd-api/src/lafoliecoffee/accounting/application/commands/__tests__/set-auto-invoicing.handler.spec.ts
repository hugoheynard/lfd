import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { EntityInvoicingSettings } from "../../../domain/entities/entity-invoicing-settings.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import { EntityInvoicingSettingsRepository } from "../../../domain/ports/entity-invoicing-settings.repository.js";
import { SetAutoInvoicingCommand } from "../set-auto-invoicing.command.js";
import { SetAutoInvoicingHandler } from "../set-auto-invoicing.handler.js";
import {
  declaredEntity,
  SettingSteps,
  StepEntities,
  StepPublisher,
  StepUnitOfWork,
} from "./mandate-setting-doubles.js";

/** Instants du fait : comparés à aucune horloge, seulement recopiés. */
const FIRST = new Date("2026-10-08T09:00:00.000Z");
const LATER = new Date("2026-10-09T09:00:00.000Z");

/** La table `entity_invoicing_settings` en mémoire : une entité sans ligne se lit éteinte. */
class MemoryInvoicingSettings extends EntityInvoicingSettingsRepository {
  readonly rows = new Map<string, { since: Date | null; version: number }>();

  constructor(private readonly steps: SettingSteps) {
    super();
  }

  load(legalEntityId: string): Promise<EntityInvoicingSettings> {
    const row = this.rows.get(legalEntityId);
    return Promise.resolve(
      row === undefined
        ? EntityInvoicingSettings.absent(legalEntityId)
        : EntityInvoicingSettings.reconstitute({
            legalEntityId,
            autoInvoicingSince: row.since,
            version: row.version,
          }),
    );
  }

  save(settings: EntityInvoicingSettings): Promise<void> {
    const { legalEntityId, autoInvoicingSince, version } = settings.toPersistence();
    this.steps.log.push("settings:save");
    this.rows.set(legalEntityId, { since: autoInvoicingSince, version: version + 1 });
    settings.persistedAsNextVersion();
    return Promise.resolve();
  }
}

let keys = 0;

/** Une bascule sous une clé d'intention neuve — un nouveau clic. */
function command(legalEntityId: string, enabled: boolean, key = `k${String(++keys)}`) {
  return new SetAutoInvoicingCommand(legalEntityId, enabled, "staff_1", key);
}

function harness() {
  const steps = new SettingSteps();
  const entities = new StepEntities(steps);
  entities.rows.set("le1", declaredEntity());
  const settings = new MemoryInvoicingSettings(steps);
  const events = new StepPublisher(steps);
  const clock = new FixedClock(FIRST);
  const handler = new SetAutoInvoicingHandler(
    entities,
    settings,
    clock,
    events,
    new StepUnitOfWork(steps),
    inMemoryIntents(),
  );
  return { steps, settings, events, clock, handler };
}

describe("SetAutoInvoicingHandler — l'émission automatique des factures", () => {
  it("allumer sauve l'instant et journalise auto_invoicing_enabled dans la même unité de travail", async () => {
    const h = harness();

    await h.handler.execute(command("le1", true));

    expect(h.steps.log).toEqual([
      "uow:begin",
      "settings:save",
      "journal:legal_entity.auto_invoicing_enabled",
      "uow:end",
    ]);
    expect(h.events.traced[0]?.journalFact()).toEqual({
      type: "legal_entity.auto_invoicing_enabled",
      subjectType: "legal_entity",
      subjectId: "le1",
      occurredAt: FIRST,
      payload: { subjectLabel: "La Folie Douce", since: FIRST.toISOString() },
    });
    expect(h.settings.rows.get("le1")).toEqual({ since: FIRST, version: 1 });
  });

  it("rallumer un réglage allumé n'écrit ni ne journalise rien, et l'instant ne bouge pas", async () => {
    const h = harness();
    await h.handler.execute(command("le1", true));
    h.steps.log.splice(0);
    h.clock.set(LATER);

    await h.handler.execute(command("le1", true));

    expect(h.steps.log).toEqual([]);
    expect(h.settings.rows.get("le1")?.since).toEqual(FIRST);
  });

  it("éteindre efface l'instant et journalise auto_invoicing_disabled", async () => {
    const h = harness();
    await h.handler.execute(command("le1", true));
    h.steps.log.splice(0);

    await h.handler.execute(command("le1", false));

    expect(h.steps.log).toEqual([
      "uow:begin",
      "settings:save",
      "journal:legal_entity.auto_invoicing_disabled",
      "uow:end",
    ]);
    expect(h.events.traced[1]?.journalFact().payload).toEqual({ subjectLabel: "La Folie Douce" });
    expect(h.settings.rows.get("le1")?.since).toBeNull();
  });

  it("éteindre une entité jamais allumée ne crée aucune ligne ni aucun fait", async () => {
    const h = harness();

    await h.handler.execute(command("le1", false));

    expect(h.steps.log).toEqual([]);
    expect(h.settings.rows.size).toBe(0);
  });

  it("refuse en 404 une entité inconnue, sans rien écrire", async () => {
    const h = harness();

    await expect(h.handler.execute(command("absente", true))).rejects.toThrow(
      LegalEntityNotFoundError,
    );
    expect(h.steps.log).toEqual([]);
  });

  it("rejouée sous la même clé après une bascule inverse, elle ne la défait pas", async () => {
    const h = harness();
    await h.handler.execute(command("le1", true, "allumer"));
    await h.handler.execute(command("le1", false, "eteindre"));
    h.steps.log.splice(0);

    await h.handler.execute(command("le1", true, "allumer"));

    expect(h.steps.log).toEqual([]);
    expect(h.settings.rows.get("le1")?.since).toBeNull();
  });
});
