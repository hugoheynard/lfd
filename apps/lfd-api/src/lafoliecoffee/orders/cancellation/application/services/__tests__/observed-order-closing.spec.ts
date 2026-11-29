import {
  ObservedClosureRefusedError,
  ObservedSeenChangedError,
} from "../../../domain/errors/observed-cancellation-errors.js";
import { cancellationSubject } from "../../commands/__tests__/cancellation-doubles.js";
import { cancelledEventOf, NOW, READY, request, scene, STAFF } from "./observed-closing-scene.js";

/**
 * **L'annulation constatée, par son port** (`plan-pointage-avant-facture.md`,
 * § 29 « Tests de V1 », révisés par le § 30) : `seen` jugé avant Stripe puis
 * sous verrou, le doublon sous les deux verrous, l'arrêt vivant, le silence
 * par défaut, la cause écrite, et l'intention scellée dans la transaction.
 */

describe("ObservedOrderClosing.close — le geste", () => {
  it("une commande prête : Stripe hors transaction, verrous, gardes, ateliers, écriture", async () => {
    const { closing, trace, rows } = scene();

    await closing.close(request());

    expect(trace).toEqual([
      "captured:ord_1",
      "stripe:ord_1",
      "rows:ord_1",
      "lock:ord_1",
      "captured:ord_1",
      "withdraw:2026-10-13:ord_1",
      "packing-close:2026-10-13:ord_1",
      "cancel:ord_1",
    ]);
    expect(rows.records).toEqual([
      {
        cancelledBy: STAFF,
        reason: "Le client n'est pas venu, on ne la facture pas",
        cancelledAt: NOW,
        observed: { cause: "customer_absent", keptOrderId: null },
      },
    ]);
  });

  it("le silence par défaut : le fait dit la cause, `notifyCustomer` faux, et l'étape « prête »", async () => {
    const { closing, durable } = scene();

    await closing.close(request());

    const event = cancelledEventOf(durable);
    expect(event).toMatchObject({
      observedCause: "customer_absent",
      notifyCustomer: false,
      stageApplied: "ready",
      afterInscription: true,
      cancelledByKind: "staff",
      cancelledBy: STAFF,
    });
  });

  it("« Prévenir le client » coché : le fait le dit", async () => {
    const { closing, durable } = scene();

    await closing.close(request({ notifyCustomer: true }));

    expect(cancelledEventOf(durable).notifyCustomer).toBe(true);
  });

  /** § 30 B2 : une commande changée ne ferme pas une carte pour rien. */
  it("`seen` diffère HORS verrou : refusé avant Stripe, le double de Stripe n'est jamais appelé", async () => {
    const { closing, trace, gateway, rows } = scene();

    const refusal = await closing
      .close(request({ seen: { regime: "due", totalCents: 1_990, capturedCents: 0 } }))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObservedSeenChangedError);
    expect(refusal).toMatchObject({ code: "orders.observed_cancel.seen_changed" });
    expect(gateway.cancelled).toEqual([]);
    expect(trace).not.toContain("lock:ord_1");
    expect(rows.records).toEqual([]);
  });

  it("`seen` diffère SOUS verrou, après Stripe : refus qui dit la carte close, rien d'écrit", async () => {
    const revised = { ...READY, totalCents: 1_990 };
    const { closing, gateway, rows, packing } = scene({ underLock: revised });

    const refusal = await closing.close(request()).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObservedSeenChangedError);
    expect(refusal).toMatchObject({ code: "orders.observed_cancel.seen_changed_card_closed" });
    expect(gateway.cancelled).toEqual(["ord_1"]);
    expect(packing.closures).toEqual([]);
    expect(rows.records).toEqual([]);
  });

  it("l'encaissé a bougé entre les deux regards : refusé sous verrou", async () => {
    const paid = cancellationSubject({ status: "ready", paymentStatus: "paid" });
    const { closing, rows } = scene({ subject: paid, captured: [2_110, 1_000] });

    const refusal = await closing
      .close(request({ seen: { regime: "paid", totalCents: 2_110, capturedCents: 2_110 } }))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObservedSeenChangedError);
    expect(rows.records).toEqual([]);
  });

  it("un arrêt vivant sur une tournée au dépôt : refus qui dit la sortie, rien d'écrit", async () => {
    const { closing, rows, packing } = scene({
      liveStop: { vehicleName: "Kangoo", serviceDay: "2026-10-13", passage: 1, departed: false },
    });

    const refusal = await closing.close(request()).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObservedClosureRefusedError);
    expect(refusal).toMatchObject({ code: "orders.observed_cancel.live_stop" });
    expect(refusal instanceof Error ? refusal.message : "").toContain(
      "« Retirer de la tournée », dans les Tournées",
    );
    expect(packing.closures).toEqual([]);
    expect(rows.records).toEqual([]);
  });

  it("le colisage refuse un bac chargé : la transaction ne franchit pas", async () => {
    const { closing, rows } = scene({ packing: "delivery_bin_loaded" });

    const refusal = await closing.close(request()).catch((error: unknown) => error);

    expect(refusal).toMatchObject({ code: "orders.observed_cancel.delivery_bin_loaded" });
    expect(rows.records).toEqual([]);
  });

  it("le scellement a lieu DANS la transaction de l'annulation", async () => {
    const { closing, ledger } = scene();

    await closing.close(request());

    expect(ledger.resolutions).toEqual(["in tx"]);
  });

  it("un rejeu de la même intention ne refait rien — ni Stripe, ni écriture", async () => {
    const { closing, gateway, rows } = scene();

    await closing.close(request());
    await closing.close(request());

    expect(gateway.cancelled).toEqual(["ord_1"]);
    expect(rows.records).toHaveLength(1);
  });

  it("l'acteur d'intention est celui de l'appelant, pas la fiche qui constate (§ 30 B1)", async () => {
    const { closing, rows } = scene();
    const proposal = { actorId: "proposal:prop_1", key: "proposal:prop_1" };

    await closing.close(request({ intent: proposal, staffUserId: "fiche-autrice" }));
    await closing.close(request({ intent: proposal, staffUserId: "fiche-autrice" }));

    expect(rows.records).toHaveLength(1);
    expect(rows.records[0]?.cancelledBy).toBe("fiche-autrice");
  });
});
