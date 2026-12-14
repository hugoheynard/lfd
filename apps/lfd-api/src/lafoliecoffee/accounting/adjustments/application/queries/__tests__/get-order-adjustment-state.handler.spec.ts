import type { WithoutMoneyRegime } from "@lfd/contracts";

import { OrderNotFoundError } from "../../../../../orders/domain/errors/order-errors.js";
import { OrderPayerNameReader } from "../../../../../orders/domain/ports/order-payer-name.reader.js";
import {
  AdjustmentProposalsReader,
  type ProposalsFilter,
  type ProposalsPage,
} from "../../../domain/ports/adjustment-proposals.reader.js";
import {
  LivePointagesReader,
  type LivePointage,
} from "../../../domain/ports/live-pointages.reader.js";
import { OrderReceivedOnReader } from "../../../domain/ports/order-received-on.reader.js";
import { WithoutMoneyRegimesReader } from "../../../domain/ports/without-money-regimes.reader.js";
import {
  APPROVER,
  AUTHOR,
  MemoryProposals,
  NOW,
  NoAuthors,
  pendingProposal,
  proposalScene,
} from "../../__tests__/proposal-doubles.js";
import { LiveDrafts } from "../../services/live-drafts.js";
import { ListedEngagements, MemoryDrafts, openDraftState } from "../../__tests__/draft-doubles.js";
import { GetOrderAdjustmentStateHandler } from "../get-order-adjustment-state.handler.js";
import { GetOrderAdjustmentStateQuery } from "../get-order-adjustment-state.query.js";

/**
 * Ce que la fiche d'une commande lit pour offrir ses gestes : sa date de
 * réception, son pointage, la proposition qui vit — et un 404 sur une
 * commande inconnue.
 */

/** Les propositions rangées, filtrées comme la base : statut et commandes. */
class PagedProposals extends AdjustmentProposalsReader {
  readonly filters: ProposalsFilter[] = [];

  constructor(private readonly memory: MemoryProposals) {
    super();
  }

  page(filter: ProposalsFilter): Promise<ProposalsPage> {
    this.filters.push(filter);
    const proposals = [...this.memory.rows.values()].filter(
      (row) =>
        (filter.status === null || row.status === filter.status) &&
        (filter.orderIds === null || filter.orderIds.includes(row.orderId)),
    );
    return Promise.resolve({ proposals, total: proposals.length });
  }

  orderIdsOf(): Promise<readonly string[]> {
    return Promise.resolve([]);
  }
}

class KnownReceivedOn extends OrderReceivedOnReader {
  constructor(private readonly known: ReadonlyMap<string, string | null>) {
    super();
  }

  receivedOn(orderId: string): Promise<string | null | undefined> {
    return Promise.resolve(this.known.has(orderId) ? (this.known.get(orderId) ?? null) : undefined);
  }
}

class KnownPointages extends LivePointagesReader {
  constructor(private readonly pointed: readonly string[]) {
    super();
  }

  liveOf(orderIds: readonly string[]): Promise<readonly LivePointage[]> {
    return Promise.resolve(
      orderIds
        .filter((orderId) => this.pointed.includes(orderId))
        .map((orderId) => ({ orderId, pointedAt: NOW, pointedByStaffId: AUTHOR, note: "" })),
    );
  }
}

class OnePayer extends OrderPayerNameReader {
  payerNamesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, "Boulangerie du Port"] as const)));
  }

  payerTradeNamesOf(): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map());
  }
}

class NoWithoutMoney extends WithoutMoneyRegimesReader {
  regimesAmong(): Promise<ReadonlyMap<string, WithoutMoneyRegime>> {
    return Promise.resolve(new Map());
  }
}

function harness(received: ReadonlyMap<string, string | null>, pointed: readonly string[] = []) {
  const scene = proposalScene();
  const reader = new PagedProposals(scene.proposals);
  const drafts = new MemoryDrafts();
  const handler = new GetOrderAdjustmentStateHandler(
    new KnownReceivedOn(received),
    new KnownPointages(pointed),
    reader,
    scene.executors,
    new NoAuthors(),
    new OnePayer(),
    new NoWithoutMoney(),
    new LiveDrafts(drafts.reader, new ListedEngagements()),
  );
  const state = (orderId: string) =>
    handler.execute(new GetOrderAdjustmentStateQuery(orderId, APPROVER));
  return { ...scene, reader, drafts, state };
}

describe("GetOrderAdjustmentStateHandler — l'état des rattrapages d'une commande", () => {
  it("une commande remise, ni pointée ni proposée : sa date, rien qui ferme", async () => {
    const h = harness(new Map([["ord_1", "2026-03-03"]]));

    await expect(h.state("ord_1")).resolves.toEqual({
      orderId: "ord_1",
      receivedOn: "2026-03-03",
      pointed: false,
      pendingProposal: null,
      draftGestures: [],
    });
  });

  it("nomme les gestes de ses brouillons vivants, dans l'ordre des gestes", async () => {
    const h = harness(new Map([["ord_1", "2026-03-03"]]));
    h.drafts.put({ ...openDraftState("substitution"), id: "d_1" });
    h.drafts.put({ ...openDraftState("delivered_correction"), id: "d_2" });
    h.drafts.put({ ...openDraftState("supplement", 2, "ord_2"), id: "d_3" });

    expect((await h.state("ord_1")).draftGestures).toEqual([
      "delivered_correction",
      "substitution",
    ]);
  });

  it("jamais remise : `receivedOn` nul, les gestes du livré resteront fermés", async () => {
    const h = harness(new Map([["ord_1", null]]));
    expect((await h.state("ord_1")).receivedOn).toBeNull();
  });

  it("un pointage vivant le dit", async () => {
    const h = harness(new Map([["ord_1", "2026-03-03"]]), ["ord_1"]);
    expect((await h.state("ord_1")).pointed).toBe(true);
  });

  it("rend la proposition qui attend, nommée comme dans « À valider »", async () => {
    const h = harness(new Map([["ord_1", "2026-03-03"]]));
    await pendingProposal(h.proposals, { id: "prop_1", orderId: "ord_1" });

    const state = await h.state("ord_1");

    expect(state.pendingProposal).toMatchObject({
      id: "prop_1",
      orderId: "ord_1",
      status: "pending",
    });
  });

  it("ne cherche la proposition que de cette commande, en attente puis en exécution", async () => {
    const h = harness(new Map([["ord_1", "2026-03-03"]]));
    await pendingProposal(h.proposals, { id: "prop_2", orderId: "ord_2" });

    expect((await h.state("ord_1")).pendingProposal).toBeNull();
    expect(h.reader.filters.map((filter) => [filter.status, filter.orderIds])).toEqual([
      ["pending", ["ord_1"]],
      ["executing", ["ord_1"]],
    ]);
  });

  it("une commande inconnue : 404", async () => {
    const h = harness(new Map());
    await expect(h.state("ord_x")).rejects.toBeInstanceOf(OrderNotFoundError);
  });
});
