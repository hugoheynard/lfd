import { createPublicKey } from "node:crypto";

import { TicketingKeysMissingError } from "../../domain/key-errors.js";
import { keyScene, readyKeyScene } from "./key-scene.js";

describe("les clés publiques du QR, pour la porte (§ 7.2)", () => {
  it("toutes les clés publiques, celle qui attend comprise, jamais la partie privée", async () => {
    const { published, rotate, table } = await readyKeyScene();
    await rotate("ticket_qr");
    const rows = table.rows.filter(({ purpose }) => purpose === "ticket_qr");
    expect(rows).toHaveLength(2);
    expect(published.publicKeys()).toEqual(
      rows.map(({ id, publicSpki }) => ({ kid: id, spki: publicSpki })),
    );
    for (const { spki } of published.publicKeys()) {
      const key = createPublicKey({
        key: Buffer.from(spki, "base64"),
        format: "der",
        type: "spki",
      });
      expect(key.asymmetricKeyType).toBe("ed25519");
    }
  });

  it("sans clés chargées : le refus nommé, pas une liste vide", () => {
    expect(() => keyScene().published.publicKeys()).toThrow(TicketingKeysMissingError);
  });
});
