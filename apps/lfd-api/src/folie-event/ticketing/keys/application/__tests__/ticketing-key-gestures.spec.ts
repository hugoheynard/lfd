import { Logger, type LoggerService } from "@nestjs/common";

import {
  StaffAuthorDirectory,
  StaffAuthors,
} from "../../../../../staff/directory/domain/staff-author-directory.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import {
  TicketingKeyAlreadyWaitingError,
  TicketingKeyNotFoundError,
  TicketingKeysNotAppliedError,
} from "../../domain/key-errors.js";
import type { TicketingKeyPurpose } from "../../domain/ticketing-key.js";
import { HOUR_MS, readyKeyScene } from "../../infrastructure/__tests__/key-scene.js";
import { StoredTicketingKeyRings } from "../../infrastructure/prisma-ticketing-keys.js";
import { ListTicketingKeysHandler } from "../list-ticketing-keys.js";
import { RotateTicketingKeyCommand, RotateTicketingKeyHandler } from "../rotate-ticketing-key.js";
import { TicketingKeysApplied } from "../ticketing-keys-applied.js";
import {
  WithdrawTicketingKeyCommand,
  WithdrawTicketingKeyHandler,
} from "../withdraw-ticketing-key.js";

const HOLDER = { kind: "registration", id: "r1" } as const;

class Directory extends StaffAuthorDirectory {
  identify(): Promise<StaffAuthors> {
    const marie = {
      staffUserId: "marie",
      firstName: "Marie",
      lastName: "Blanc",
      role: "admin",
      roleLabel: "Administrateur",
      jobTitle: "",
    };
    return Promise.resolve(new StaffAuthors(new Map([["marie", marie]])));
  }
}

/** Les gestes et la lecture de l'équipe, sur le vrai trousseau et une table en mémoire. */
async function gestureScene() {
  const keys = await readyKeyScene();
  const journal = new RecordingJournal();
  const intents = inMemoryIntents();
  const applied = new TicketingKeysApplied(keys.keyring);
  const deps = [
    keys.table,
    keys.maker,
    journal,
    new DirectUnitOfWork(),
    intents,
    applied,
    keys.clock,
  ] as const;
  const rotation = new RotateTicketingKeyHandler(...deps);
  const withdrawal = new WithdrawTicketingKeyHandler(...deps);
  const list = new ListTicketingKeysHandler(
    new StoredTicketingKeyRings(keys.source),
    new Directory(),
    keys.clock,
  );
  return {
    ...keys,
    journal,
    list: () => list.execute(),
    rotate: (purpose: TicketingKeyPurpose, intent = "i1", by = "marie") =>
      rotation.execute(new RotateTicketingKeyCommand(purpose, by, intent)),
    withdraw: (id: string, intent = "i1") =>
      withdrawal.execute(new WithdrawTicketingKeyCommand(id, "marie", intent)),
  };
}

/** Ce que l'application écrit dans son journal technique, le temps d'un test. */
async function logged(work: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  const keep = (...parts: readonly unknown[]): void => {
    lines.push(
      ...parts.map((part) =>
        part instanceof Error ? `${part.message}${part.stack ?? ""}` : JSON.stringify(part),
      ),
    );
  };
  const sink: LoggerService = { log: keep, error: keep, warn: keep };
  Logger.overrideLogger(sink);
  try {
    await work();
  } finally {
    Logger.overrideLogger(false);
  }
  return lines.join("\n");
}

describe("changer la clé", () => {
  it("celle des liens sert dès la réponse, et l'ancien lien s'ouvre toujours", async () => {
    const { rotate, access, kidOf, table, journal, clock } = await gestureScene();
    const old = access.issue(HOLDER);
    await rotate("access_link");
    expect(access.issue(HOLDER)).not.toBe(old);
    expect(access.open(old)).toEqual(HOLDER);
    const id = kidOf("access_link");
    expect(table.rows.find((row) => row.id === id)).toMatchObject({ createdBy: "marie" });
    expect(journal.facts).toEqual([
      {
        type: "folie_event_ticketing_key.rotated",
        subjectType: "folie_event_ticketing_key",
        subjectId: id,
        payload: {
          subjectLabel: id.slice(0, 8),
          purpose: "access_link",
          signsFrom: clock.now().toISOString(),
        },
      },
    ]);
  });

  it("une seule attend : le second changement du QR se refuse, sans rien écrire", async () => {
    const { rotate, table, journal } = await gestureScene();
    await rotate("ticket_qr");
    await expect(rotate("ticket_qr", "i2")).rejects.toThrow(TicketingKeyAlreadyWaitingError);
    expect(table.rows).toHaveLength(3);
    expect(journal.facts).toHaveLength(1);
  });

  it("relecture en panne : enregistré, pas appliqué ; la même demande relit sans créer de clé", async () => {
    const { rotate, access, source, table, journal } = await gestureScene();
    const before = access.issue(HOLDER);
    source.down = true;
    await expect(rotate("access_link")).rejects.toThrow(TicketingKeysNotAppliedError);
    expect(table.rows).toHaveLength(3);
    expect(access.issue(HOLDER)).toBe(before);
    // Toujours en panne : l'intention est scellée, et le rejeu le dit encore.
    await expect(rotate("access_link")).rejects.toThrow(TicketingKeysNotAppliedError);

    source.down = false;
    await rotate("access_link");
    expect(access.issue(HOLDER)).not.toBe(before);
    expect(table.rows).toHaveLength(3);
    expect(journal.facts).toHaveLength(1);
  });
});

describe("retirer une clé", () => {
  it("la dernière lisible : une neuve signe dès la réponse, l'ancien lien ne s'ouvre plus", async () => {
    const { withdraw, access, kidOf, journal } = await gestureScene();
    const old = access.issue(HOLDER);
    const id = kidOf("access_link");
    await withdraw(id);
    expect(access.open(old)).toBeNull();
    expect(access.open(access.issue(HOLDER))).toEqual(HOLDER);
    expect(journal.facts).toEqual([
      {
        type: "folie_event_ticketing_key.withdrawn",
        subjectType: "folie_event_ticketing_key",
        subjectId: id,
        payload: { subjectLabel: id.slice(0, 8), purpose: "access_link", replaced: true },
      },
    ]);
  });

  it("une autre lisible restant : rien ne la remplace, et le fait le dit", async () => {
    const { rotate, withdraw, kidOf, journal, table, signer } = await gestureScene();
    const first = kidOf("ticket_qr");
    await rotate("ticket_qr");
    await withdraw(first, "i2");
    expect(table.rows).toHaveLength(3);
    expect(journal.facts.at(-1)?.payload).toMatchObject({ replaced: false });
    // Celle qui attendait signe sans attendre son heure.
    expect(signer.sign("tk1").startsWith(`${kidOf("ticket_qr")}.`)).toBe(true);
  });

  it.each([
    ["la même demande", "i1"],
    ["une demande neuve, l'écran rechargé", "i2"],
  ])(
    "relecture en panne, puis %s : relit, sans second fait ni seconde clé",
    async (_case, again) => {
      const { withdraw, access, kidOf, source, table, journal } = await gestureScene();
      const old = access.issue(HOLDER);
      const id = kidOf("access_link");
      source.down = true;
      await expect(withdraw(id)).rejects.toThrow(TicketingKeysNotAppliedError);
      expect(access.open(old)).toEqual(HOLDER);
      source.down = false;
      await withdraw(id, again);
      expect(access.open(old)).toBeNull();
      expect(table.rows).toHaveLength(3);
      expect(journal.facts).toHaveLength(1);
    },
  );

  it("une clé inconnue se refuse, et ne relit rien", async () => {
    const { withdraw, source } = await gestureScene();
    const { reads } = source;
    await expect(withdraw("k9")).rejects.toThrow(TicketingKeyNotFoundError);
    expect(source.reads).toBe(reads);
  });
});

describe("les clés, lues par l'équipe", () => {
  it("dit ce que fait chacune, la plus récente d'abord, et qui l'a créée ou retirée", async () => {
    const { list, rotate, withdraw, kidOf, clock } = await gestureScene();
    const [firstQr, firstLink] = [kidOf("ticket_qr"), kidOf("access_link")];
    clock.advanceMs(HOUR_MS);
    await rotate("ticket_qr");
    await withdraw(firstLink, "i2");
    const now = clock.now();
    expect(await list()).toMatchObject({
      rings: [
        {
          purpose: "ticket_qr",
          canSign: true,
          keys: [
            {
              id: kidOf("ticket_qr"),
              state: "waiting",
              signsFrom: new Date(now.getTime() + 48 * HOUR_MS).toISOString(),
              createdBy: { by: "staff", name: "Marie Blanc" },
              withdrawn: null,
            },
            { id: firstQr, state: "signing", createdBy: { by: "server" } },
          ],
        },
        {
          purpose: "access_link",
          canSign: true,
          keys: [
            { id: kidOf("access_link"), state: "signing" },
            {
              id: firstLink,
              state: "withdrawn",
              withdrawn: { at: now.toISOString(), name: "Marie Blanc" },
            },
          ],
        },
      ],
    });

    clock.advanceMs(48 * HOUR_MS);
    const states = (await list()).rings[0]?.keys.map(({ state }) => state);
    expect(states).toEqual(["signing", "recognized"]);
  });

  it("coffre changé : illisibles, et rien ne peut signer ; un auteur sans fiche n'a pas de nom", async () => {
    const { list, rotate, vault } = await gestureScene();
    await rotate("access_link", "i1", "parti");
    vault.replaceKey();
    const { rings } = await list();
    expect(rings.map(({ canSign }) => canSign)).toEqual([false, false]);
    expect(rings.flatMap(({ keys }) => keys.map(({ state }) => state))).toEqual([
      "unreadable",
      "unreadable",
      "unreadable",
    ]);
    expect(rings[1]?.keys.map(({ createdBy }) => createdBy)).toEqual([
      { by: "staff", name: null },
      { by: "server" },
    ]);
  });
});

it("ni secret, ni scellé, ni clé publique dans une réponse, un fait, une erreur ou un log", async () => {
  const { list, rotate, withdraw, kidOf, source, table, vault, journal } = await gestureScene();
  const said: string[] = [];
  const failed = (error: unknown): void => {
    said.push(error instanceof Error ? `${error.message}${error.stack ?? ""}` : String(error));
  };
  said.push(
    await logged(async () => {
      await rotate("ticket_qr");
      await rotate("ticket_qr", "i2").catch(failed);
      source.down = true;
      await withdraw(kidOf("access_link"), "i3").catch(failed);
      source.down = false;
      await withdraw(kidOf("ticket_qr"), "i4");
      vault.replaceKey();
      await rotate("access_link", "i5");
    }),
  );
  vault.restoreKey();
  said.push(JSON.stringify([await list(), journal.facts]));
  const all = said.join("\n");
  // Le test lit bien ce qui se dit : l'illisible et l'échec sont dans le log.
  expect(all).toMatch(/ne s'ouvre pas/u);
  expect(all).toMatch(/n'est pas appliqué/u);
  const secrets = table.rows.flatMap(({ secretSealed, publicSpki }) => {
    let secret: string | null = null;
    try {
      const content: unknown = JSON.parse(vault.open(secretSealed));
      secret =
        typeof content === "object" && content !== null && "secret" in content
          ? String(content.secret)
          : null;
    } catch {
      // Scellée sous l'autre clé du coffre : son scellé suffit.
    }
    return [secretSealed, publicSpki, secret].filter((value) => value !== null);
  });
  expect(secrets.length).toBeGreaterThan(8);
  for (const secret of secrets) {
    expect(all).not.toContain(secret);
  }
});
