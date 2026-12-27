import { TicketingKeysMissingError } from "../../domain/key-errors.js";
import { keyScene, readyKeyScene } from "./key-scene.js";

const LINK = { ticketId: "tk1", rev: 3 };

describe("le lien d'un convive", () => {
  it("rouvre son billet et son numéro ; retouché, il n'ouvre rien", async () => {
    const { guests: links } = await readyKeyScene();
    const token = links.issue(LINK);
    expect(links.open(token)).toEqual(LINK);
    for (const forged of [
      token.replace("tk1", "tk2"),
      token.replace(".3.", ".4."),
      `${token}x`,
      token.slice(0, -1),
      "tk1.3.",
      "",
    ]) {
      expect(links.open(forged)).toBeNull();
    }
    expect((await readyKeyScene()).guests.open(token)).toBeNull();
  });

  it("n'est pas un lien d'accès, et l'inverse, sous la même clé", async () => {
    const { guests: links, access } = await readyKeyScene();
    expect(access.open(links.issue(LINK))).toBeNull();
    for (const kind of ["registration", "purchase", "offer"] as const) {
      expect(links.open(access.issue({ kind, id: "tk1" }))).toBeNull();
      expect(links.open(access.issue({ kind, id: "tk1.3" }))).toBeNull();
    }
  });

  it("s'ouvre encore après un changement de clé, plus après son retrait", async () => {
    const { guests: links, rotate, withdraw, kidOf } = await readyKeyScene();
    const old = kidOf("access_link");
    const sent = links.issue(LINK);
    await rotate("access_link");
    expect(links.open(sent)).toEqual(LINK);
    await withdraw("access_link", old);
    expect(links.open(sent)).toBeNull();
  });

  it("sans clé, refuse de signer et d'ouvrir", () => {
    const { guests: missing } = keyScene();
    expect(() => missing.issue(LINK)).toThrow(TicketingKeysMissingError);
    expect(() => missing.open("x")).toThrow(TicketingKeysMissingError);
  });
});
