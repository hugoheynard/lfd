import { SessionFullError } from "../../../seats/domain/seat-errors.js";
import { SelectionExpiredError, SelectionNotFoundError } from "../../domain/selection-errors.js";
import { HoldSeatsCommand } from "../hold-seats.js";
import { OpenSelectionCommand } from "../open-selection.js";
import { newSecret } from "./selection-doubles.js";
import { selectionScene } from "./selection-scene.js";

const BUYER = { email: "ana@example.fr", name: "Ana", language: "fr" as const };

async function opened(
  scene: ReturnType<typeof selectionScene>,
  email = BUYER.email,
  ip = "1.1.1.1",
) {
  return scene.opener.execute(
    new OpenSelectionCommand("annees-80", { ...BUYER, email }, ip, newSecret()),
  );
}

function hold(id: string, secret: string | null, count = 2) {
  return new HoldSeatsCommand(id, secret, "s1", [{ ticketTypeId: "t1", count }]);
}

describe("HoldSeatsHandler", () => {
  it("verrouille dans l'ordre unique : événement, sélection, adresse, jauge, puis écrit", async () => {
    const scene = selectionScene();
    const { id, secret } = await opened(scene);
    scene.log.length = 0;
    await scene.holder.execute(hold(id, secret));
    expect(scene.log).toEqual([
      "séance lue",
      "sélection verrouillée",
      "adresse verrouillée",
      "places prises",
      "sélection écrite",
    ]);
    expect(scene.stock.taken).toBe(2);
    expect(scene.selections.rows.get(id)?.holds).toHaveLength(1);
  });

  it("répond 404 sans le bon secret, sans rien prendre", async () => {
    const scene = selectionScene();
    const { id } = await opened(scene);
    await expect(scene.holder.execute(hold(id, "faux"))).rejects.toThrow(SelectionNotFoundError);
    await expect(scene.holder.execute(hold(id, null))).rejects.toThrow(SelectionNotFoundError);
    expect(scene.stock.taken).toBe(0);
  });

  it("se tait au plafond de l'adresse, sans rien garder", async () => {
    const scene = selectionScene();
    const { id, secret } = await opened(scene);
    scene.addresses.elsewhere = new Map([["t1", 3]]);
    await expect(scene.holder.execute(hold(id, secret))).resolves.toBeUndefined();
    expect(scene.selections.rows.get(id)?.holds).toHaveLength(0);
  });

  it("refuse après l'échéance, sans prendre de place", async () => {
    const scene = selectionScene();
    const { id, secret } = await opened(scene);
    scene.advance(10);
    await expect(scene.holder.execute(hold(id, secret))).rejects.toThrow(SelectionExpiredError);
    expect(scene.log).not.toContain("places prises");
  });

  it("« complet » rend d'abord les échues de la séance, puis réessaie une fois", async () => {
    const scene = selectionScene();
    const first = await opened(scene, "bob@example.fr", "2.2.2.2");
    await scene.holder.execute(hold(first.id, first.secret, 4));
    scene.advance(6);
    const second = await opened(scene);
    await scene.holder.execute(hold(second.id, second.secret, 4));
    scene.advance(5);
    // La première est échue, pas encore balayée : la séance (10 places) en tient 8.
    const third = await opened(scene, "cleo@example.fr", "3.3.3.3");
    await scene.holder.execute(hold(third.id, third.secret, 4));
    expect(scene.selections.rows.get(first.id)?.state).toBe("expired");
    expect(scene.stock.taken).toBe(8);
  });

  it("« complet » sans échue à rendre se dit tel quel", async () => {
    const scene = selectionScene();
    const first = await opened(scene, "bob@example.fr", "2.2.2.2");
    await scene.holder.execute(hold(first.id, first.secret, 4));
    const second = await opened(scene);
    await scene.holder.execute(hold(second.id, second.secret, 4));
    const third = await opened(scene, "cleo@example.fr", "3.3.3.3");
    await expect(scene.holder.execute(hold(third.id, third.secret, 4))).rejects.toThrow(
      SessionFullError,
    );
    expect(scene.stock.taken).toBe(8);
  });
});
