import { RegistrationClosedError } from "../../../registration/domain/registration-errors.js";
import {
  SelectionAlreadyOpenError,
  SelectionSecretSpentError,
  TooManySelectionsError,
} from "../../domain/selection-errors.js";
import { HoldSeatsCommand } from "../hold-seats.js";
import { OpenSelectionCommand } from "../open-selection.js";
import { newSecret } from "./selection-doubles.js";
import { MINUTE, selectionScene } from "./selection-scene.js";

const open = (email: string, ip = "1.1.1.1", secret = newSecret(), name = "Ana") =>
  new OpenSelectionCommand("annees-80", { email, name, language: "fr" }, ip, secret);

describe("OpenSelectionHandler", () => {
  it("fige l'échéance et la politique de l'événement, et ne garde que des empreintes", async () => {
    const scene = selectionScene({
      payment: { vatRate: null, holdMinutes: 15, latePaymentPolicy: "overbook" },
    });
    const opened = await scene.opener.execute(open("Ana@Example.fr"));
    const row = scene.selections.rows.get(opened.id);
    expect(opened.expiresAt).toBe(
      new Date(scene.clock.now().getTime() + 15 * MINUTE).toISOString(),
    );
    expect(row?.latePaymentPolicy).toBe("overbook");
    expect(row?.email).toBe("ana@example.fr");
    expect(row?.secretHash).toBe(`#${opened.secret}`);
    expect(row?.clientIpHash).toBe("#1.1.1.1");
  });

  it("refuse une seconde sélection non close de la même adresse pour la soirée", async () => {
    const scene = selectionScene();
    await scene.opener.execute(open("ana@example.fr"));
    await expect(scene.opener.execute(open("ANA@example.fr", "9.9.9.9"))).rejects.toThrow(
      SelectionAlreadyOpenError,
    );
  });

  it("rend d'abord l'échue du même acheteur, puis en ouvre une autre", async () => {
    const scene = selectionScene();
    const first = await scene.opener.execute(open("ana@example.fr"));
    await scene.holder.execute(
      new HoldSeatsCommand(first.id, first.secret, "s1", [{ ticketTypeId: "t1", count: 2 }]),
    );
    scene.advance(10);
    await scene.opener.execute(open("ana@example.fr"));
    expect(scene.selections.rows.get(first.id)?.state).toBe("expired");
    expect(scene.stock.taken).toBe(0);
  });

  it("refuse la quatrième sélection d'une même connexion sur une demi-heure", async () => {
    const scene = selectionScene();
    for (const email of ["a@example.fr", "b@example.fr", "c@example.fr"]) {
      await scene.opener.execute(open(email));
    }
    await expect(scene.opener.execute(open("d@example.fr"))).rejects.toThrow(
      TooManySelectionsError,
    );
    await scene.opener.execute(open("d@example.fr", "2.2.2.2"));
    scene.advance(31);
    await scene.opener.execute(open("e@example.fr"));
  });

  it("refuse une soirée suspendue", async () => {
    const scene = selectionScene({ status: "paused" });
    await expect(scene.opener.execute(open("ana@example.fr"))).rejects.toThrow(
      RegistrationClosedError,
    );
  });

  describe("la même demande renvoyée, sa réponse perdue", () => {
    it("rend la même sélection, à la même échéance, même au bout de la limite", async () => {
      const scene = selectionScene();
      await scene.opener.execute(open("a@example.fr"));
      await scene.opener.execute(open("b@example.fr"));
      const first = await scene.opener.execute(open("ana@example.fr", "1.1.1.1", "mien"));
      scene.advance(2);
      // Repartie d'une autre connexion : le Wi-Fi est tombé.
      expect(await scene.opener.execute(open("Ana@example.fr", "1.1.1.1", "mien"))).toEqual(first);
      expect(await scene.opener.execute(open("ana@example.fr", "8.8.8.8", "mien"))).toEqual(first);
      expect(scene.selections.rows.size).toBe(3);
    });

    it("reprend un nom corrigé : la facture portera le dernier donné", async () => {
      const scene = selectionScene();
      const { id } = await scene.opener.execute(open("ana@example.fr", "ip", "mien"));
      await scene.opener.execute(open("ana@example.fr", "ip", "mien", "Ana Lopez"));
      expect(scene.selections.rows.get(id)?.name).toBe("Ana Lopez");
    });

    it("partie deux fois en même temps, n'en ouvre qu'une", async () => {
      const scene = selectionScene();
      const [a, b] = await Promise.all([
        scene.opener.execute(open("ana@example.fr", "ip", "mien")),
        scene.opener.execute(open("ana@example.fr", "ip", "mien")),
      ]);
      expect(b).toEqual(a);
      expect(scene.selections.rows.size).toBe(1);
    });

    it("refuse un secret échu, ou envoyé pour une autre adresse", async () => {
      const scene = selectionScene();
      await scene.opener.execute(open("ana@example.fr", "ip", "mien"));
      await expect(scene.opener.execute(open("bob@example.fr", "ip", "mien"))).rejects.toThrow(
        SelectionSecretSpentError,
      );
      scene.advance(10);
      await expect(scene.opener.execute(open("ana@example.fr", "ip", "mien"))).rejects.toThrow(
        SelectionSecretSpentError,
      );
    });
  });
});
