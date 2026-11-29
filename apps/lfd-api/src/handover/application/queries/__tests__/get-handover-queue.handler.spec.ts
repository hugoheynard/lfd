import { HandoverQueueReader, type HandoverQueueEntry } from "../../../channels/commerce/index.js";
import { FixedResupplyTransfers } from "../../__tests__/fixed-resupply-transfers.js";
import { FixedTransferStatus } from "../../__tests__/fixed-transfer-status.js";
import {
  HandoverAttestationsReader,
  type AttestedHandover,
} from "../../../domain/ports/handover-attestations.reader.js";
import { FixedQualityHolds } from "../../__tests__/fixed-quality-holds.js";
import { FixedRoundPlacements } from "./run-sheet-doubles.js";
import { dayContentsOver } from "../../../../platform/day-versions/__tests__/day-contents-doubles.js";
import { versionRegistryOf } from "../../../../platform/day-versions/__tests__/day-versions-doubles.js";
import { HandoverQueueReading } from "../../services/handover-queue-reading.service.js";
import { GetHandoverQueueHandler } from "../get-handover-queue.handler.js";
import { GetHandoverQueueQuery } from "../get-handover-queue.query.js";

/**
 * La file du comptoir, neuve et jamais éprouvée : la fusion des deux lectures
 * (`stateOf`) et la promesse « deux requêtes, jamais N + 1 ».
 *
 * Les deux doublés HÉRITENT du port abstrait et ENREGISTRENT leurs appels —
 * c'est ce qui permet d'assert le NOMBRE et les ARGUMENTS d'une lecture, pas
 * seulement son résultat.
 */

// « Passée il y a deux jours » — une intention relative, jamais un jour du
// calendrier : rien ici ne compare cette date à l'horloge, elle ne fait que
// s'afficher, mais §5 ne fait pas d'exception à la commodité.
const PLACED_AT = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

function entry(overrides: Partial<HandoverQueueEntry> = {}): HandoverQueueEntry {
  return {
    orderId: "ord_1",
    reference: "ORD-ABCD-1234",
    customerLabel: "Les Halles",
    tradeName: null,
    clientele: "pro",
    pickupLabel: "Le labo",
    siteId: "site_labo",
    fulfillmentMethod: "pickup",
    window: null,
    totalUnits: 3,
    abandoned: [],
    status: "ready",
    settled: true,
    awaitingShortfallDecision: false,
    readyAt: null,
    placedAt: PLACED_AT,
    fromShelf: false,
    ...overrides,
  };
}

function attestation(overrides: Partial<AttestedHandover> = {}): AttestedHandover {
  return {
    handedOverAt: new Date(Date.now() - 60 * 60 * 1000),
    handedOverBy: "staff-1",
    via: "scan",
    ...overrides,
  };
}

/** Rend une file fixe, et note chaque jour demandé. */
class RecordingHandoverQueueReader extends HandoverQueueReader {
  readonly calls: string[] = [];

  constructor(private readonly entries: readonly HandoverQueueEntry[]) {
    super();
  }

  expectedOn(day: string): Promise<readonly HandoverQueueEntry[]> {
    this.calls.push(day);
    return Promise.resolve(this.entries);
  }
}

/** Rend une table fixe d'attestations, et note chaque lot demandé. */
class RecordingHandoverAttestationsReader extends HandoverAttestationsReader {
  readonly calls: (readonly string[])[] = [];

  constructor(private readonly attested: ReadonlyMap<string, AttestedHandover>) {
    super();
  }

  forOrders(orderIds: readonly string[]): Promise<ReadonlyMap<string, AttestedHandover>> {
    this.calls.push(orderIds);
    return Promise.resolve(this.attested);
  }
}

function handlerOf(
  entries: readonly HandoverQueueEntry[],
  attested: ReadonlyMap<string, AttestedHandover>,
  holds: FixedQualityHolds = new FixedQualityHolds(),
  transfers: FixedTransferStatus = new FixedTransferStatus(),
  resupplyTransfers: FixedResupplyTransfers = new FixedResupplyTransfers(),
  rounds: FixedRoundPlacements = new FixedRoundPlacements(),
) {
  const queue = new RecordingHandoverQueueReader(entries);
  const attestations = new RecordingHandoverAttestationsReader(attested);
  const handler = new GetHandoverQueueHandler(
    versionRegistryOf(),
    dayContentsOver(),
    new HandoverQueueReading(queue, attestations, holds, transfers, resupplyTransfers, rounds),
  );
  return { handler, queue, attestations, holds, rounds };
}

describe("GetHandoverQueueHandler — la tournée d'une livraison", () => {
  it("ne demande la place que des livraisons, et la rend sur leur ligne", async () => {
    const planned = new Date(Date.now() + 60 * 60 * 1000);
    const rounds = new FixedRoundPlacements(
      new Map([
        [
          "ord_liv",
          {
            roundId: "rnd_1",
            label: "Kangoo blanc",
            position: 3,
            plannedDepartureAt: planned,
            departedAt: null,
            loaded: true,
          },
        ],
      ]),
    );
    const { handler } = handlerOf(
      [
        entry({ orderId: "ord_liv", fulfillmentMethod: "delivery", pickupLabel: null }),
        entry({ orderId: "ord_ret" }),
      ],
      new Map(),
      undefined,
      undefined,
      undefined,
      rounds,
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(rounds.calls).toEqual([{ day: "2026-09-10", orderIds: ["ord_liv"] }]);
    expect(view.entries.find((line) => line.orderId === "ord_liv")?.round).toEqual({
      label: "Kangoo blanc",
      position: 3,
      plannedDepartureAt: planned.toISOString(),
      departedAt: null,
      loaded: true,
    });
    expect(view.entries.find((line) => line.orderId === "ord_ret")?.round).toBeNull();
  });
});

/**
 * Régression : la file montrait « attendue » une commande carte « À régler »,
 * que le scan refuse désormais (commande-carte-reglee.md, §4.4,
 * 2026-10-09).
 */
describe("GetHandoverQueueHandler — une commande non réglée", () => {
  it("n'apparaît pas tant qu'elle n'est ni retirée ni annulée", async () => {
    const { handler } = handlerOf(
      [entry({ orderId: "ord_due", settled: false }), entry({ orderId: "ord_paid" })],
      new Map(),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries.map((line) => line.orderId)).toEqual(["ord_paid"]);
  });

  it("reste dans la journée une fois retirée, même remboursée après coup", async () => {
    const { handler } = handlerOf(
      [entry({ orderId: "ord_1", settled: false })],
      new Map([["ord_1", attestation()]]),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.state).toBe("handed_over");
  });

  it("reste montrée annulée, comme avant", async () => {
    const { handler } = handlerOf(
      [entry({ orderId: "ord_1", settled: false, status: "cancelled" })],
      new Map(),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.state).toBe("cancelled");
  });
});

describe("GetHandoverQueueHandler — état d'une ligne (stateOf)", () => {
  it("🔴 une commande à la fois ATTESTÉE et ANNULÉE reste `handed_over` — le sac est parti", async () => {
    // C'est la combinaison qui compte : sans cette priorité, une annulation
    // arrivée après le retrait repeindrait la ligne et ferait mentir l'écran
    // sur un fait physique.
    const { handler } = handlerOf(
      [entry({ orderId: "ord_1", status: "cancelled" })],
      new Map([["ord_1", attestation()]]),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.state).toBe("handed_over");
  });

  it("refuse — `cancelled` — une commande annulée et jamais attestée", async () => {
    const { handler } = handlerOf([entry({ orderId: "ord_1", status: "cancelled" })], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.state).toBe("cancelled");
  });

  it("`ready` quand le fournil l'a déclarée prête, sans attestation ni annulation", async () => {
    const { handler } = handlerOf(
      [entry({ orderId: "ord_1", status: "confirmed", readyAt: new Date() })],
      new Map(),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.state).toBe("ready");
  });

  it("`expected` sinon — y compris une commande jamais colisée (`handoverBlocker` est permissif)", async () => {
    const { handler } = handlerOf(
      [entry({ orderId: "ord_1", status: "placed", readyAt: null })],
      new Map(),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.state).toBe("expected");
  });

  it("`ready` dès sa saisie pour une commande prise en vitrine, que le fournil ne voit pas", async () => {
    const { handler } = handlerOf(
      [entry({ orderId: "ord_1", status: "placed", readyAt: null, fromShelf: true })],
      new Map(),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]).toMatchObject({
      state: "ready",
      readyAt: PLACED_AT.toISOString(),
      fromShelf: true,
    });
  });

  it("une commande prise en vitrine reste `cancelled` annulée, et `handed_over` retirée", async () => {
    const { handler } = handlerOf(
      [
        entry({ orderId: "ord_1", status: "cancelled", fromShelf: true }),
        entry({ orderId: "ord_2", status: "fulfilled", fromShelf: true }),
      ],
      new Map([["ord_2", attestation()]]),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries.map((line) => line.state)).toEqual(["cancelled", "handed_over"]);
  });

  it("dit `fromShelf: false` d'une commande fabriquée", async () => {
    const { handler } = handlerOf([entry({ orderId: "ord_1" })], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.fromShelf).toBe(false);
  });

  it("projette l'attestation sur la ligne — heure et via, jamais construits à partir du statut", async () => {
    const attested = attestation({
      via: "manual",
      handedOverAt: new Date("2026-09-10T09:00:00.000Z"),
    });
    const { handler } = handlerOf([entry({ orderId: "ord_1" })], new Map([["ord_1", attested]]));

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.handedOverAt).toBe("2026-09-10T09:00:00.000Z");
    expect(view.entries[0]?.handedOverVia).toBe("manual");
  });

  it("rend `handedOverAt` et `handedOverVia` à `null` sans attestation", async () => {
    const { handler } = handlerOf([entry({ orderId: "ord_1" })], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.handedOverAt).toBeNull();
    expect(view.entries[0]?.handedOverVia).toBeNull();
  });
});

describe("GetHandoverQueueHandler — jamais N + 1", () => {
  it("appelle `forOrders` UNE fois, avec exactement les ids de la file", async () => {
    const { handler, queue, attestations } = handlerOf(
      [entry({ orderId: "ord_1" }), entry({ orderId: "ord_2" })],
      new Map(),
    );

    await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(queue.calls).toEqual(["2026-09-10"]);
    expect(attestations.calls).toEqual([["ord_1", "ord_2"]]);
  });

  it("une file vide déclenche quand même UN SEUL lot — jamais une lecture par ligne", async () => {
    // Le court-circuit sur liste vide vit dans l'adaptateur (cf. son JSDoc), pas
    // ici : le handler ne sait pas que le lot est vide, il pose la même unique
    // requête batched qu'avec dix lignes. C'est ce qui garde le contrat simple.
    const { handler, attestations } = handlerOf([], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries).toEqual([]);
    expect(attestations.calls).toEqual([[]]);
  });
});

describe("GetHandoverQueueHandler — la vue", () => {
  it("renvoie le jour demandé tel quel", async () => {
    const { handler } = handlerOf([], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.day).toBe("2026-09-10");
  });

  it.each(["pro", "public"] as const)(
    "porte la clientèle `%s` telle que la file la lit",
    async (clientele) => {
      const { handler } = handlerOf([entry({ clientele })], new Map());

      const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

      expect(view.entries[0]?.clientele).toBe(clientele);
    },
  );

  it("🔴 garde `null` sur une commande d'avant la distinction — jamais redéduite", async () => {
    // Une ligne nulle sans société ressemble à du `public` : la déduire ici
    // écrirait « public » sur la commande d'un pro multi-sociétés (plan, D4/D5).
    const { handler } = handlerOf([entry({ clientele: null })], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.clientele).toBeNull();
  });
});

describe("GetHandoverQueueHandler — la retenue qualité (le-controle-qualite.md, D4)", () => {
  it("pose UNE question pour toute la file, avec le jour et les ids", async () => {
    const holds = new FixedQualityHolds(["ord_2"]);
    const { handler } = handlerOf(
      [entry({ orderId: "ord_1" }), entry({ orderId: "ord_2" })],
      new Map(),
      holds,
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(holds.asked).toEqual([{ serviceDay: "2026-09-10", orderIds: ["ord_1", "ord_2"] }]);
    expect(view.entries.map((line) => line.heldForQuality)).toEqual([false, true]);
  });

  it("retient une commande attendue comme une prête", async () => {
    const holds = new FixedQualityHolds(["ord_1", "ord_2"]);
    const { handler } = handlerOf(
      [
        entry({ orderId: "ord_1", readyAt: null }),
        entry({ orderId: "ord_2", readyAt: new Date() }),
      ],
      new Map(),
      holds,
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries.map((line) => line.heldForQuality)).toEqual([true, true]);
  });

  it("🔴 ne dit jamais « en vérification » d'un sac parti ni d'une commande annulée", async () => {
    // La production peut retenir une commande déjà remise sans le savoir (D6) :
    // la ligne dit `handed_over`, et rien d'autre.
    const holds = new FixedQualityHolds(["ord_1", "ord_2"]);
    const { handler } = handlerOf(
      [entry({ orderId: "ord_1" }), entry({ orderId: "ord_2", status: "cancelled" })],
      new Map([["ord_1", attestation()]]),
      holds,
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries.map((line) => [line.state, line.heldForQuality])).toEqual([
      ["handed_over", false],
      ["cancelled", false],
    ]);
  });
});

describe("GetHandoverQueueHandler — le site qui remet (lot S2)", () => {
  it("rend le site figé, clé des onglets du comptoir", async () => {
    const { handler } = handlerOf([entry({ siteId: "site_village" })], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]?.siteId).toBe("site_village");
  });

  it("rend `null` pour une commande d'avant le lot : le comptoir retombe sur le libellé", async () => {
    const { handler } = handlerOf([entry({ siteId: null })], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]).toMatchObject({ siteId: null, pickupLabel: "Le labo" });
  });
});

describe("GetHandoverQueueHandler — le transfert d'une ligne (lots T2, T3)", () => {
  it("expose le nombre de bacs du transfert, et l'attente d'un transfert (F4)", async () => {
    const { handler } = handlerOf(
      [entry({ orderId: "ord_carried" }), entry({ orderId: "ord_waiting" })],
      new Map(),
      new FixedQualityHolds(),
      new FixedTransferStatus(
        new Map([
          ["ord_carried", "departed"],
          ["ord_waiting", "awaiting"],
        ]),
      ),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries.map((line) => line.transfer)).toEqual([
      {
        transferId: "t_1",
        siteLabel: "Val Village",
        state: "departed",
        at: new Date(0).toISOString(),
        binCount: 2,
      },
      { transferId: null, siteLabel: "Val Village", state: "awaiting", at: null, binCount: 0 },
    ]);
  });
});

describe("GetHandoverQueueHandler — un transfert de réassort seul (R3c, R3e)", () => {
  /** Régression : un transfert sans commande n'avait aucune ligne pour le montrer au comptoir. */
  it("le rend à part, avec son site, sans ligne de file", async () => {
    const resupplies = new FixedResupplyTransfers([
      {
        transferId: "t_rs",
        siteId: "site_village",
        siteLabel: "Val Village",
        state: "departed",
        at: new Date(0),
        binCount: 1,
        resupplyCount: 2,
      },
    ]);
    const { handler } = handlerOf(
      [],
      new Map(),
      new FixedQualityHolds(),
      new FixedTransferStatus(),
      resupplies,
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(resupplies.asked).toEqual(["2026-09-10"]);
    expect(view.entries).toEqual([]);
    expect(view.resupplyTransfers).toEqual([
      {
        transferId: "t_rs",
        siteId: "site_village",
        siteLabel: "Val Village",
        state: "departed",
        at: new Date(0).toISOString(),
        binCount: 1,
        resupplyCount: 2,
      },
    ]);
  });
});

describe("GetHandoverQueueHandler — un départ incomplet décidé", () => {
  it("rend le reste abandonné sur la ligne, pour que le comptoir le voie avant de tendre le sac", async () => {
    const abandoned = [
      { sku: "CRO-01", productName: "Croissant", quantity: 2, saleUnit: "piece" as const },
    ];
    const { handler } = handlerOf([entry({ totalUnits: 1, abandoned })], new Map());

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries[0]).toMatchObject({ totalUnits: 1, abandonedRemainder: abandoned });
  });
});

/**
 * Régression : la file du comptoir (`handover_counter`) envoyait les
 * livraisons et leur tournée, matière de `delivery_rounds` (2026-11-13).
 */
describe("GetHandoverQueueHandler — le périmètre du comptoir", () => {
  const placed = new Map([
    [
      "ord_liv",
      {
        roundId: "rnd_1",
        label: "Kangoo blanc",
        position: 1,
        plannedDepartureAt: null,
        departedAt: null,
        loaded: false,
      },
    ],
  ]);
  const day = [
    entry({ orderId: "ord_liv", fulfillmentMethod: "delivery", pickupLabel: null }),
    entry({ orderId: "ord_ret" }),
    entry({ orderId: "ord_sans_point", pickupLabel: null }),
  ];

  it("ne rend aucune livraison, et ne lit aucune tournée", async () => {
    const rounds = new FixedRoundPlacements(placed);
    const { handler, attestations } = handlerOf(
      day,
      new Map(),
      undefined,
      undefined,
      undefined,
      rounds,
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "counter"));

    expect(view.entries.map((line) => line.orderId)).toEqual(["ord_ret", "ord_sans_point"]);
    expect(view.entries.every((line) => line.round === null)).toBe(true);
    expect(rounds.calls).toEqual([]);
    expect(attestations.calls).toEqual([["ord_ret", "ord_sans_point"]]);
  });

  it("la journée entière garde la livraison et sa tournée", async () => {
    const rounds = new FixedRoundPlacements(placed);
    const { handler } = handlerOf(day, new Map(), undefined, undefined, undefined, rounds);

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries.map((line) => line.orderId)).toContain("ord_liv");
    expect(view.entries.find((line) => line.orderId === "ord_liv")?.round?.label).toBe(
      "Kangoo blanc",
    );
  });
});

describe("GetHandoverQueueHandler — décision attendue (D7)", () => {
  it("dit « décision attendue » d'une commande que le scan refuse, jamais d'un sac parti", async () => {
    const { handler } = handlerOf(
      [
        entry({ orderId: "ord_1", awaitingShortfallDecision: true }),
        entry({ orderId: "ord_2", awaitingShortfallDecision: true }),
        entry({ orderId: "ord_3" }),
      ],
      new Map([["ord_2", attestation()]]),
    );

    const view = await handler.execute(new GetHandoverQueueQuery("2026-09-10", "whole_day"));

    expect(view.entries.map((line) => [line.orderId, line.awaitingShortfallDecision])).toEqual([
      ["ord_1", true],
      ["ord_2", false],
      ["ord_3", false],
    ]);
  });
});
