import { EntitiesInService } from "../../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/printable-identity.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  CardAccountEntities,
  type CardAccountEntityLink,
} from "../../../domain/entities/card-account-entities.js";
import {
  ArchivedEntityNotLinkableError,
  CardAccountNotDeclaredError,
  LinkedEntityNotFoundError,
} from "../../../domain/errors/card-account-entity-errors.js";
import { CardAccountEntitiesRepository } from "../../../domain/ports/card-account-entities.repository.js";
import type { PaymentAccount } from "../../../domain/value-objects/payment-account.js";
import { LinkCardAccountEntityCommand } from "../link-card-account-entity.command.js";
import { LinkCardAccountEntityHandler } from "../link-card-account-entity.handler.js";

/** Comparée à rien d'autre qu'à elle-même. */
const NOW = new Date("2030-01-11T09:00:00.000Z");
const ACCOUNT = "lfc-stripe";
const ARCS = "le-arcs";
const OLD = "le-old";
const STAFF = "fiche-marie";

class InMemoryLinks extends CardAccountEntitiesRepository {
  readonly rows = new Map<string, CardAccountEntityLink[]>();
  saves = 0;

  load(account: PaymentAccount): Promise<CardAccountEntities> {
    return Promise.resolve(CardAccountEntities.restore(account, this.rows.get(account.name) ?? []));
  }

  save(links: CardAccountEntities): Promise<void> {
    this.saves += 1;
    const rows = this.rows.get(links.account.name) ?? [];
    this.rows.set(links.account.name, [...rows, ...links.added]);
    return Promise.resolve();
  }
}

class Names extends EntityNames {
  private readonly all = new Map([
    [ARCS, "La Folie Douce Les Arcs"],
    [OLD, "Ancienne société"],
  ]);

  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map([...this.all].filter(([id]) => ids.includes(id))));
  }
}

class OnlyArcsInService extends EntitiesInService {
  list(): Promise<readonly PrintableIdentityView[]> {
    return Promise.resolve([
      {
        id: ARCS,
        name: "La Folie Douce Les Arcs",
        legalForm: "SAS",
        siren: "552100554",
        vatNumber: "",
        rcs: "",
        shareCapitalCents: 0,
        addressLines: [],
        archived: false,
      },
    ]);
  }
}

function setup() {
  const links = new InMemoryLinks();
  const journal = new RecordingJournal();
  const handler = new LinkCardAccountEntityHandler(
    links,
    new Names(),
    new OnlyArcsInService(),
    journal,
    new DirectUnitOfWork(),
    new FixedClock(NOW),
  );
  return { links, journal, handler };
}

describe("LinkCardAccountEntityHandler — rattacher un compte à une société", () => {
  it("écrit le lien et le journalise, sous le compte, la société nommée", async () => {
    const { links, journal, handler } = setup();

    await handler.execute(new LinkCardAccountEntityCommand(ACCOUNT, ARCS, STAFF));

    expect(links.rows.get(ACCOUNT)).toEqual([
      { legalEntityId: ARCS, linkedBy: STAFF, linkedAt: NOW },
    ]);
    expect(journal.facts).toEqual([
      {
        type: "card_account.entity_linked",
        subjectType: "card_account",
        subjectId: ACCOUNT,
        payload: {
          subjectLabel: ACCOUNT,
          legalEntity: { id: ARCS, name: "La Folie Douce Les Arcs" },
        },
      },
    ]);
  });

  it("rejoué, n'écrit ni ne journalise rien de plus", async () => {
    const { links, journal, handler } = setup();

    await handler.execute(new LinkCardAccountEntityCommand(ACCOUNT, ARCS, STAFF));
    await handler.execute(new LinkCardAccountEntityCommand(ACCOUNT, ARCS, STAFF));

    expect(links.saves).toBe(1);
    expect(journal.facts).toHaveLength(1);
  });

  it("refuse un compte hors du registre, avant toute lecture", async () => {
    const { links, journal, handler } = setup();

    await expect(
      handler.execute(new LinkCardAccountEntityCommand("lfc-inconnu", ARCS, STAFF)),
    ).rejects.toThrow(CardAccountNotDeclaredError);
    expect(links.saves).toBe(0);
    expect(journal.facts).toEqual([]);
  });

  it("refuse une société inconnue", async () => {
    const { links, handler } = setup();

    await expect(
      handler.execute(new LinkCardAccountEntityCommand(ACCOUNT, "le-nulle-part", STAFF)),
    ).rejects.toThrow(LinkedEntityNotFoundError);
    expect(links.saves).toBe(0);
  });

  it("refuse une société archivée, sans rien journaliser", async () => {
    const { links, journal, handler } = setup();

    await expect(
      handler.execute(new LinkCardAccountEntityCommand(ACCOUNT, OLD, STAFF)),
    ).rejects.toThrow(ArchivedEntityNotLinkableError);
    expect(links.saves).toBe(0);
    expect(journal.facts).toEqual([]);
  });
});
