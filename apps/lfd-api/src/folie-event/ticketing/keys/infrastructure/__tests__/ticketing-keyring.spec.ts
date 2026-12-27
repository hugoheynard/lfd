import { TicketingKeysMissingError } from "../../domain/key-errors.js";
import { keyScene, readyKeyScene } from "./key-scene.js";

const HOLDER = { kind: "registration", id: "r1" } as const;

describe("le trousseau : créer et relire", () => {
  it("crée une clé par usage au premier chargement, et plus jamais ensuite", async () => {
    const { table, keyring, source } = await readyKeyScene();
    expect(table.rows.map(({ purpose, createdBy }) => [purpose, createdBy])).toEqual([
      ["ticket_qr", null],
      ["access_link", null],
    ]);
    const { reads } = source;
    await keyring.retryIfMissing();
    expect(source.reads).toBe(reads);
    await keyring.refresh();
    expect(table.rows).toHaveLength(2);
  });

  it("base en panne : rien ne lève, l'usage le dit ; revenue, tout sert", async () => {
    const { keyring, source, signer } = keyScene();
    source.down = true;
    await keyring.retryIfMissing();
    expect(() => {
      signer.assertReady();
    }).toThrow(TicketingKeysMissingError);
    await expect(keyring.refresh()).rejects.toThrow();
    source.down = false;
    await keyring.retryIfMissing();
    expect(signer.sign("tk1")).toContain("tk1");
  });

  it("une relecture en échec garde les clés déjà en mémoire", async () => {
    const { keyring, source, signer } = await readyKeyScene();
    source.down = true;
    await expect(keyring.refresh()).rejects.toThrow();
    expect(signer.sign("tk1")).toContain("tk1");
  });

  it("plusieurs requêtes en attente ne font qu'une lecture", async () => {
    const seeded = await readyKeyScene();
    const { keyring, source, table } = keyScene();
    // Des lignes que ce coffre n'ouvre pas : rien ne se crée, chaque essai est une seule lecture.
    table.rows = seeded.table.rows;
    await Promise.all([keyring.retryIfMissing(), keyring.retryIfMissing()]);
    expect(source.reads).toBe(1);
  });

  it("une lecture partie plus tôt n'écrase pas une plus récente", async () => {
    const { keyring, source, signer, withdraw, kidOf } = await readyKeyScene();
    let release = () => {};
    source.held = new Promise((resolve) => {
      release = resolve;
    });
    const stale = keyring.refresh();
    source.held = null;
    await withdraw("ticket_qr", kidOf("ticket_qr"));
    const fresh = signer.sign("tk1");
    release();
    await stale;
    expect(signer.sign("tk1")).toBe(fresh);
  });
});

describe("le trousseau : la clé du coffre", () => {
  it("changée : le QR se vérifie toujours, rien ne signe, rien ne se crée ; remise, tout resert", async () => {
    const { keyring, vault, table, signer, access, published } = await readyKeyScene();
    const qr = signer.sign("tk1");
    const link = access.issue(HOLDER);
    vault.replaceKey();
    await keyring.refresh();
    await keyring.retryIfMissing();
    expect(signer.verify(qr)).toBe("tk1");
    expect(published.publicKeys()).toHaveLength(1);
    expect(() => signer.sign("tk1")).toThrow(TicketingKeysMissingError);
    expect(() => access.open(link)).toThrow(TicketingKeysMissingError);
    expect(table.rows).toHaveLength(2);

    vault.restoreKey();
    await keyring.retryIfMissing();
    expect(signer.sign("tk1")).toBe(qr);
    expect(access.open(link)).toEqual(HOLDER);
  });

  it("un scellé recopié d'une ligne à l'autre ne sert à rien, vérification comprise", async () => {
    const { keyring, table, signer, rotate } = await readyKeyScene();
    const qr = signer.sign("tk1");
    await rotate("ticket_qr");
    const [old, , waiting] = table.rows;
    if (old === undefined || waiting === undefined) throw new RangeError("trois clés attendues");
    table.rows = table.rows.map((row) =>
      row.id === old.id ? { ...row, secretSealed: waiting.secretSealed } : row,
    );
    await keyring.refresh();
    expect(signer.verify(qr)).toBeNull();
    expect(signer.sign("tk1").startsWith(`${waiting.id}.`)).toBe(true);
  });

  it("une clé publique remplacée dans la base ne vérifie rien", async () => {
    const { keyring, table, published } = await readyKeyScene();
    const other = await readyKeyScene();
    const spki = other.table.rows[0]?.publicSpki ?? null;
    table.rows = table.rows.map((row) =>
      row.purpose === "ticket_qr" ? { ...row, publicSpki: spki } : row,
    );
    await keyring.refresh();
    expect(() => published.publicKeys()).toThrow(TicketingKeysMissingError);
  });
});

describe("le trousseau : un kid inconnu à la porte", () => {
  it("relit une fois, au plus toutes les dix secondes", async () => {
    const { deposited, source, clock } = await readyKeyScene();
    const { reads } = source;
    const fake = "inconnue.tk1.AAAA";
    await deposited.designatedBy([fake]);
    expect(source.reads).toBe(reads);
    clock.advanceMs(10_000);
    await deposited.designatedBy([fake]);
    await deposited.designatedBy([fake]);
    expect(source.reads).toBe(reads + 1);
  });

  it("reconnaît une clé créée depuis par une autre instance", async () => {
    const { deposited, clock, table, signer, keyring } = await readyKeyScene();
    const qr = signer.sign("tk1");
    const rows = table.rows;
    // La mémoire d'une instance qui n'a pas encore vu la ligne du QR.
    table.rows = rows.filter(({ purpose }) => purpose !== "ticket_qr");
    await keyring.refresh();
    table.rows = rows;
    clock.advanceMs(10_000);
    expect((await deposited.designatedBy([qr])).get(qr)).toBe("tk1");
  });

  it("base en panne : le dépôt échoue, plutôt que de classer le passage « inconnu » pour toujours", async () => {
    const { deposited, source, clock } = await readyKeyScene();
    clock.advanceMs(10_000);
    source.down = true;
    await expect(deposited.designatedBy(["inconnue.tk1.AAAA"])).rejects.toThrow();
    source.down = false;
    const { reads } = source;
    expect(
      (await deposited.designatedBy(["inconnue.tk1.AAAA"])).get("inconnue.tk1.AAAA"),
    ).toBeNull();
    expect(source.reads).toBe(reads + 1);
  });
});

describe("le trousseau : un paiement confirmé pendant une panne", () => {
  it("relit les clés, sans jamais en créer", async () => {
    const { keyring, table, signer } = keyScene();
    await expect(keyring.assertReady()).rejects.toBeInstanceOf(TicketingKeysMissingError);
    expect(table.rows).toEqual([]);

    const { keyring: other, source, ...ready } = await readyKeyScene();
    source.down = true;
    await other.assertReady();
    expect(ready.signer.sign("tk1")).toContain("tk1");
    expect(() => signer.sign("tk1")).toThrow(TicketingKeysMissingError);
  });
});
