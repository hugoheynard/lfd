import { settlesWithin, TicketingKeysOnBoot } from "../ticketing-keys.on-boot.js";
import { keyScene } from "./key-scene.js";

describe("les clés au démarrage", () => {
  it("prêtes avant que l'API serve", async () => {
    const { keyring, signer } = keyScene();
    await new TicketingKeysOnBoot(keyring).onApplicationBootstrap();
    expect(signer.sign("tk1")).toContain("tk1");
  });

  it("une base en panne n'empêche pas de démarrer", async () => {
    const { keyring, source } = keyScene();
    source.down = true;
    await expect(
      new TicketingKeysOnBoot(keyring).onApplicationBootstrap(),
    ).resolves.toBeUndefined();
  });

  it("une base muette ne retient pas le démarrage au-delà de l'attente", async () => {
    const { keyring, source, signer } = keyScene();
    let answer = () => {};
    source.held = new Promise((resolve) => {
      answer = resolve;
    });
    const loading = keyring.retryIfMissing();
    expect(await settlesWithin(loading, 20)).toBe(false);
    // Le chargement continue seul : arrivé plus tard, il sert.
    answer();
    await loading;
    expect(signer.sign("tk1")).toContain("tk1");
  });
});
