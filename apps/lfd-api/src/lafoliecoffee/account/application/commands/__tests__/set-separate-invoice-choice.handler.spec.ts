import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  SeparateInvoiceChoice,
  type SeparateInvoiceChoiceChange,
} from "../../../domain/entities/separate-invoice-choice.js";
import { CompanyNotFoundError } from "../../../domain/errors/account-errors.js";
import { SeparateInvoiceChoicePaidByPrincipalError } from "../../../domain/errors/separate-invoice-choice-errors.js";
import type { NamedRef } from "../../../domain/events/journal-names.js";
import { SeparateInvoiceChoiceRepository } from "../../../domain/ports/separate-invoice-choice.repository.js";
import { StaffDirectory, type StaffIdentity } from "../../../domain/ports/staff-directory.js";
import { SetSeparateInvoiceChoiceCommand } from "../set-separate-invoice-choice.command.js";
import { SetSeparateInvoiceChoiceHandler } from "../set-separate-invoice-choice.handler.js";

/** L'instant n'est comparé qu'à lui-même. */
const NOW = new Date(0);
const GROUP = { id: "co_groupe", name: "Groupe des Chalets" };
const SITE = { id: "site_a", name: "Chalet A" };

class MemoryChoices extends SeparateInvoiceChoiceRepository {
  readonly written: SeparateInvoiceChoiceChange[] = [];
  private enabled = false;

  constructor(private readonly payers: ReadonlyMap<string, NamedRef | null>) {
    super();
  }

  load(companyId: string): Promise<SeparateInvoiceChoice | null> {
    const payer = this.payers.get(companyId);
    const company = [GROUP, SITE].find((known) => known.id === companyId);
    return Promise.resolve(
      payer === undefined || company === undefined
        ? null
        : SeparateInvoiceChoice.of({ company, enabled: this.enabled, payer, inHouse: false }),
    );
  }

  save(choice: SeparateInvoiceChoice): Promise<void> {
    if (choice.change !== null) {
      this.written.push(choice.change);
      this.enabled = choice.change.enabled;
    }
    return Promise.resolve();
  }
}

class KnownStaff extends StaffDirectory {
  identify(reference: string): Promise<StaffIdentity | null> {
    return Promise.resolve(
      reference === "staff_1" ? { name: "Camille", role: "commercial" } : null,
    );
  }
}

function scene() {
  const events = new RecordingPublisher();
  const choices = new MemoryChoices(
    new Map([
      [GROUP.id, null],
      [SITE.id, GROUP],
    ]),
  );
  const handler = new SetSeparateInvoiceChoiceHandler(
    choices,
    new KnownStaff(),
    new FixedClock(NOW),
    events,
    new DirectUnitOfWork(),
  );
  const set = (companyId: string, enabled: boolean, staff = "staff_1") =>
    handler.execute(new SetSeparateInvoiceChoiceCommand(companyId, staff, enabled));
  return { choices, events, set };
}

describe("SetSeparateInvoiceChoiceHandler", () => {
  it("ouvre, signé par l'agent, et journalise la société sous son nom", async () => {
    const h = scene();

    await h.set(GROUP.id, true);

    expect(h.choices.written).toEqual([
      {
        enabled: true,
        recordedAt: NOW,
        recordedBy: { staffUserId: "staff_1", name: "Camille", role: "commercial" },
      },
    ]);
    expect(h.events.traced.map((event) => event.journalFact())).toEqual([
      {
        type: "company.separate_invoice_choice_set",
        subjectType: "company",
        subjectId: GROUP.id,
        payload: { subjectLabel: GROUP.name, enabled: true },
      },
    ]);
  });

  it("déjà dans cet état : ni ligne ni fait de plus", async () => {
    const h = scene();

    await h.set(GROUP.id, false);
    await h.set(GROUP.id, true);
    await h.set(GROUP.id, true);

    expect(h.choices.written).toHaveLength(1);
    expect(h.events.traced).toHaveLength(1);
  });

  it("un site payé par son principal : refusé, rien n'est écrit ni journalisé", async () => {
    const h = scene();

    await expect(h.set(SITE.id, true)).rejects.toThrow(SeparateInvoiceChoicePaidByPrincipalError);

    expect(h.choices.written).toEqual([]);
    expect(h.events.traced).toEqual([]);
  });

  it("un agent que l'annuaire ne connaît pas : la trace garde son identifiant, sans nom inventé", async () => {
    const h = scene();

    await h.set(GROUP.id, true, "staff_inconnu");

    expect(h.choices.written[0]?.recordedBy).toEqual({
      staffUserId: "staff_inconnu",
      name: "",
      role: "",
    });
  });

  it("une société inconnue : introuvable", async () => {
    await expect(scene().set("co_inconnue", true)).rejects.toThrow(CompanyNotFoundError);
  });
});
