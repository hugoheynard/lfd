import {
  InsideUnitOfWork,
  SealingIntentLedger,
} from "../../../../../platform/intent/__tests__/sealing-intent-ledger.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import {
  CounterParticularFile,
  type EmailHolder,
} from "../../../domain/entities/counter-particular-file.js";
import { InvalidEmailError } from "../../../domain/errors/account-errors.js";
import {
  CounterParticularEmailTakenError,
  CounterParticularNotFoundError,
} from "../../../domain/errors/particular-errors.js";
import { CounterParticularFileRepository } from "../../../domain/ports/counter-particular-file.repository.js";
import { EmailAddressHolders } from "../../../domain/ports/email-address-holders.js";
import type { EmailAddress } from "../../../domain/value-objects/email-address.js";
import { AddCounterParticularEmailCommand } from "../add-counter-particular-email.command.js";
import { AddCounterParticularEmailHandler } from "../add-counter-particular-email.handler.js";

/** Les fiches en mémoire, et l'ordre des appels sous la transaction. */
class InMemoryFiles extends CounterParticularFileRepository {
  readonly saved: { readonly id: string; readonly email: string | null }[] = [];

  constructor(
    private readonly calls: string[],
    private readonly known: ReadonlyMap<string, CounterParticularFile>,
  ) {
    super();
  }

  load(userId: string): Promise<CounterParticularFile | null> {
    this.calls.push("load");
    return Promise.resolve(this.known.get(userId) ?? null);
  }

  save(file: CounterParticularFile): Promise<void> {
    this.calls.push("save");
    this.saved.push({ id: file.id, email: file.email?.value ?? null });
    return Promise.resolve();
  }
}

/** Les porteurs d'adresse, fixés par le test ; note l'adresse demandée. */
class FixedHolders extends EmailAddressHolders {
  readonly asked: string[] = [];

  constructor(
    private readonly calls: string[],
    private readonly holders: ReadonlyMap<string, EmailHolder> = new Map(),
  ) {
    super();
  }

  holderUnderLock(email: EmailAddress): Promise<EmailHolder | null> {
    this.calls.push("lock");
    this.asked.push(email.value);
    return Promise.resolve(this.holders.get(email.value) ?? null);
  }
}

/** Une fiche neuve à chaque scène : la méthode métier la mute. */
function withoutEmail(): CounterParticularFile {
  return CounterParticularFile.rehydrate({
    id: "u1",
    email: null,
    connectable: false,
    member: false,
  });
}

function scene(holders: ReadonlyMap<string, EmailHolder> = new Map()) {
  const calls: string[] = [];
  const files = new InMemoryFiles(calls, new Map([["u1", withoutEmail()]]));
  const lookup = new FixedHolders(calls, holders);
  const uow = new InsideUnitOfWork();
  const ledger = new SealingIntentLedger(() => uow.inside);
  const handler = new AddCounterParticularEmailHandler(files, lookup, uow, inMemoryIntents(ledger));
  return { calls, files, lookup, ledger, handler };
}

describe("ajouter l'adresse d'une fiche particulier au comptoir", () => {
  it("verrouille l'adresse normalisée, puis charge, pose et garde la fiche", async () => {
    const { calls, files, lookup, ledger, handler } = scene();

    await handler.execute(
      new AddCounterParticularEmailCommand("staff_1", "u1", " Jean@Gmail.com ", "k1"),
    );

    expect(calls).toEqual(["lock", "load", "save"]);
    expect(lookup.asked).toEqual(["jean@gmail.com"]);
    expect(files.saved).toEqual([{ id: "u1", email: "jean@gmail.com" }]);
    expect(ledger.resolutions).toEqual(["in tx"]);
  });

  it("refuse l'adresse d'une autre fiche, sans rien garder", async () => {
    const { files, handler } = scene(
      new Map([["jean@gmail.com", { id: "u2", firstName: "Paul" }]]),
    );

    await expect(
      handler.execute(
        new AddCounterParticularEmailCommand("staff_1", "u1", "jean@gmail.com", "k1"),
      ),
    ).rejects.toBeInstanceOf(CounterParticularEmailTakenError);
    expect(files.saved).toEqual([]);
  });

  it("refuse une fiche inconnue", async () => {
    const { handler } = scene();

    await expect(
      handler.execute(new AddCounterParticularEmailCommand("staff_1", "u9", "a@b.fr", "k1")),
    ).rejects.toBeInstanceOf(CounterParticularNotFoundError);
  });

  it("refuse une adresse vide avant toute lecture", async () => {
    const { calls, handler } = scene();

    await expect(
      handler.execute(new AddCounterParticularEmailCommand("staff_1", "u1", "  ", "k1")),
    ).rejects.toBeInstanceOf(InvalidEmailError);
    expect(calls).toEqual([]);
  });
});
