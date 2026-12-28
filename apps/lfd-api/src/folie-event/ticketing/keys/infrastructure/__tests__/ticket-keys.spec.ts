import { TicketingKeysMissingError } from "../../domain/key-errors.js";
import { HOUR_MS, keyScene, readyKeyScene } from "./key-scene.js";

/** Change un caractère de la signature, au milieu : un octet faux. */
function tampered(token: string): string {
  const at = token.length - 10;
  const swapped = token[at] === "A" ? "B" : "A";
  return `${token.slice(0, at)}${swapped}${token.slice(at + 1)}`;
}

describe("le QR d'un billet, signé en Ed25519 (§ 5.4)", () => {
  it("un jeton signé se vérifie, et ne porte que le billet et la clé", async () => {
    const { signer, kidOf } = await readyKeyScene();
    const token = signer.sign("tk_01");
    expect(token.startsWith(`${kidOf("ticket_qr")}.tk_01.`)).toBe(true);
    expect(signer.verify(token)).toBe("tk_01");
  });

  it("un octet changé ne se vérifie plus", async () => {
    const { signer } = await readyKeyScene();
    expect(signer.verify(tampered(signer.sign("tk_01")))).toBeNull();
    expect(signer.verify(signer.sign("tk_01").replace("tk_01", "tk_02"))).toBeNull();
    for (const broken of ["", "k.tk", "a.b.c.d", ".tk_01.x"]) {
      expect(signer.verify(broken)).toBeNull();
    }
  });

  it("une clé inconnue est refusée", async () => {
    const stranger = await readyKeyScene();
    const { signer } = await readyKeyScene();
    expect(signer.verify(stranger.signer.sign("tk_01"))).toBeNull();
    expect(signer.verify(stranger.signer.sign("tk_01").replace(/^[^.]+/u, "k9"))).toBeNull();
  });

  it("changer de clé ne rend pas faux un billet déjà émis", async () => {
    const { signer, rotate, kidOf, clock } = await readyKeyScene();
    const issued = signer.sign("tk_01");
    await rotate("ticket_qr");
    expect(signer.sign("tk_01")).toBe(issued);
    clock.advanceMs(48 * HOUR_MS);
    expect(signer.sign("tk_01").startsWith(`${kidOf("ticket_qr")}.`)).toBe(true);
    expect(signer.sign("tk_01")).not.toBe(issued);
    expect(signer.verify(issued)).toBe("tk_01");
  });

  it("une clé retirée ne vérifie plus, sauf au dépôt d'un passage : la personne est entrée", async () => {
    const { signer, deposited, published, withdraw, kidOf } = await readyKeyScene();
    const issued = signer.sign("tk_01");
    const gone = kidOf("ticket_qr");
    await withdraw("ticket_qr", gone);
    expect(signer.verify(issued)).toBeNull();
    expect(published.publicKeys().map(({ kid }) => kid)).toEqual([kidOf("ticket_qr")]);
    expect(kidOf("ticket_qr")).not.toBe(gone);
    expect(await deposited.designatedBy([issued, tampered(issued)])).toEqual(
      new Map([
        [issued, "tk_01"],
        [tampered(issued), null],
      ]),
    );
  });

  it("sans clés, chaque usage le dit", async () => {
    const { signer, deposited } = keyScene();
    expect(() => {
      signer.assertReady();
    }).toThrow(TicketingKeysMissingError);
    expect(() => signer.sign("tk_01")).toThrow(TicketingKeysMissingError);
    await expect(deposited.designatedBy(["k.tk.x"])).rejects.toBeInstanceOf(
      TicketingKeysMissingError,
    );
    // Un lot sans QR n'a besoin d'aucune clé.
    expect(await deposited.designatedBy([])).toEqual(new Map());
  });
});

describe("le lien d'accès, en HMAC (§ 5.2)", () => {
  const registration = { kind: "registration", id: "reg_01" } as const;

  it("ouvre l'inscription qu'il désigne, et rien d'autre", async () => {
    const { access: tokens } = await readyKeyScene();
    const token = tokens.issue(registration);
    expect(token.startsWith("reg_01.")).toBe(true);
    expect(tokens.open(token)).toEqual(registration);
    expect(tokens.open(token.replace("reg_01", "reg_02"))).toBeNull();
    expect(tokens.open(tampered(token))).toBeNull();
    expect(tokens.open("pas-un-jeton")).toBeNull();
  });

  it("ouvre une commande et un billet offert, chacun pour son genre", async () => {
    const { access: tokens } = await readyKeyScene();
    const purchase = { kind: "purchase", id: "pur_01" } as const;
    const offer = { kind: "offer", id: "off_01" } as const;
    expect(tokens.open(tokens.issue(purchase))).toEqual(purchase);
    expect(tokens.open(tokens.issue(offer))).toEqual(offer);
  });

  it("un jeton de commande ne s'ouvre pas comme une inscription du même identifiant", async () => {
    const { access: tokens } = await readyKeyScene();
    const asPurchase = tokens.issue({ kind: "purchase", id: "reg_01" });
    const mac = asPurchase.slice(asPurchase.lastIndexOf(".") + 1);
    expect(tokens.open(`reg_01.${mac}`)).toBeNull();
    expect(tokens.open(asPurchase.replace("p-", "o-"))).toBeNull();
    expect(tokens.open(`p-.${mac}`)).toBeNull();
  });

  it("un jeton d'une autre clé ne s'ouvre pas", async () => {
    const { access: tokens } = await readyKeyScene();
    const { access: other } = await readyKeyScene();
    expect(tokens.open(other.issue(registration))).toBeNull();
  });

  it("s'ouvre encore après un changement de clé, plus après son retrait", async () => {
    const { access: tokens, rotate, withdraw, kidOf } = await readyKeyScene();
    const old = kidOf("access_link");
    const sent = tokens.issue(registration);
    await rotate("access_link");
    expect(tokens.issue(registration)).not.toBe(sent);
    expect(tokens.open(sent)).toEqual(registration);
    await withdraw("access_link", old);
    expect(tokens.open(sent)).toBeNull();
    expect(tokens.open(tokens.issue(registration))).toEqual(registration);
  });

  it("sans clé, chaque usage le dit", () => {
    expect(() => keyScene().access.open("reg_01.x")).toThrow(TicketingKeysMissingError);
  });
});
