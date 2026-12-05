import type { WithoutMoneyRegime } from "@lfd/contracts";

import { OrderPayerNameReader } from "../../../../../orders/domain/ports/order-payer-name.reader.js";
import {
  AdjustmentProposalsReader,
  type ProposalsFilter,
  type ProposalsPage,
} from "../../../domain/ports/adjustment-proposals.reader.js";
import {
  APPROVER,
  AUTHOR,
  MemoryProposals,
  NOW,
  NoAuthors,
  pendingProposal,
  proposalScene,
} from "../../__tests__/proposal-doubles.js";
import { WithoutMoneyRegimesReader } from "../../../domain/ports/without-money-regimes.reader.js";
import { ListAdjustmentProposalsHandler } from "../list-adjustment-proposals.handler.js";
import { ListAdjustmentProposalsQuery } from "../list-adjustment-proposals.query.js";

/**
 * « À valider » et « Mes propositions » : une page, le payeur de chaque
 * commande nommé en UNE lecture du commerce pour toute la page, le motif
 * nommé par la liste de son geste.
 */

/** La page : toutes les propositions rangées, filtrées comme la base. */
class PagedProposals extends AdjustmentProposalsReader {
  readonly filters: ProposalsFilter[] = [];

  constructor(private readonly memory: MemoryProposals) {
    super();
  }

  page(filter: ProposalsFilter): Promise<ProposalsPage> {
    this.filters.push(filter);
    const proposals = [...this.memory.rows.values()].filter(
      (row) =>
        this.inScope(row, filter) &&
        (filter.orderIds === null || filter.orderIds.includes(row.orderId)),
    );
    return Promise.resolve({ proposals, total: proposals.length });
  }

  orderIdsOf(
    filter: Pick<ProposalsFilter, "status" | "proposedByStaffId">,
  ): Promise<readonly string[]> {
    const rows = [...this.memory.rows.values()].filter((row) => this.inScope(row, filter));
    return Promise.resolve([...new Set(rows.map((row) => row.orderId))]);
  }

  private inScope(
    row: { readonly status: string; readonly proposedByStaffId: string },
    filter: Pick<ProposalsFilter, "status" | "proposedByStaffId">,
  ): boolean {
    return (
      (filter.status === null || row.status === filter.status) &&
      (filter.proposedByStaffId === null || row.proposedByStaffId === filter.proposedByStaffId)
    );
  }
}

/** Le commerce nomme les payeurs qu'il connaît, et retient chaque lecture. */
class RecordingPayerNames extends OrderPayerNameReader {
  readonly calls: (readonly string[])[] = [];

  constructor(
    private readonly known: ReadonlyMap<string, string>,
    private readonly tradeNames: ReadonlyMap<string, string> = new Map(),
  ) {
    super();
  }

  payerTradeNamesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(
        orderIds.flatMap((id) => {
          const name = this.tradeNames.get(id);
          return name === undefined ? [] : [[id, name] as const];
        }),
      ),
    );
  }

  payerNamesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    this.calls.push(orderIds);
    return Promise.resolve(
      new Map(
        orderIds.flatMap((id) => {
          const name = this.known.get(id);
          return name === undefined ? [] : [[id, name] as const];
        }),
      ),
    );
  }
}

/** Les commandes sans argent que la base connaît, rendues parmi celles demandées. */
class KnownWithoutMoney extends WithoutMoneyRegimesReader {
  constructor(private readonly known: ReadonlyMap<string, WithoutMoneyRegime>) {
    super();
  }

  regimesAmong(orderIds: readonly string[]): Promise<ReadonlyMap<string, WithoutMoneyRegime>> {
    return Promise.resolve(
      new Map([...this.known].filter(([orderId]) => orderIds.includes(orderId))),
    );
  }
}

function harness(
  known: ReadonlyMap<string, string> = new Map(),
  tradeNames: ReadonlyMap<string, string> = new Map(),
  withoutMoney: ReadonlyMap<string, WithoutMoneyRegime> = new Map(),
) {
  const scene = proposalScene();
  const payers = new RecordingPayerNames(known, tradeNames);
  const handler = new ListAdjustmentProposalsHandler(
    new PagedProposals(scene.proposals),
    scene.executors,
    new NoAuthors(),
    payers,
    new KnownWithoutMoney(withoutMoney),
  );
  const list = (mine = false, search: string | null = null) =>
    handler.execute(new ListAdjustmentProposalsQuery(APPROVER, null, mine, 1, 50, search));
  return { ...scene, payers, list };
}

describe("ListAdjustmentProposalsHandler — la page", () => {
  it("nomme le payeur de chaque commande en une seule lecture pour toute la page", async () => {
    const h = harness(
      new Map([
        ["ord_1", "Boulangerie du Port SARL"],
        ["ord_2", "Camille Martin"],
      ]),
    );
    await pendingProposal(h.proposals, { id: "prop_1", orderId: "ord_1" });
    await pendingProposal(h.proposals, { id: "prop_2", orderId: "ord_2" });
    await pendingProposal(h.proposals, { id: "prop_3", orderId: "ord_3" });

    const view = await h.list();

    expect(h.payers.calls).toEqual([["ord_1", "ord_2", "ord_3"]]);
    expect(view.proposals.map((proposal) => [proposal.id, proposal.payerName])).toEqual([
      ["prop_1", "Boulangerie du Port SARL"],
      ["prop_2", "Camille Martin"],
      ["prop_3", null],
    ]);
  });

  it("cherche le client avant de paginer, sans casse ni accent, et le total suit", async () => {
    const h = harness(
      new Map([
        ["ord_1", "Café du Port SARL"],
        ["ord_2", "Camille Martin"],
      ]),
    );
    await pendingProposal(h.proposals, { id: "prop_1", orderId: "ord_1" });
    await pendingProposal(h.proposals, { id: "prop_2", orderId: "ord_2" });

    const view = await h.list(false, "cafe");

    expect(view.proposals.map((proposal) => proposal.id)).toEqual(["prop_1"]);
    expect(view.total).toBe(1);
  });

  it("dit l'enseigne du payeur à côté de sa raison sociale, et la recherche la trouve", async () => {
    const h = harness(
      new Map([
        ["ord_1", "Café du Port SARL"],
        ["ord_2", "Camille Martin"],
      ]),
      new Map([["ord_1", "Le Comptoir"]]),
    );
    await pendingProposal(h.proposals, { id: "prop_1", orderId: "ord_1" });
    await pendingProposal(h.proposals, { id: "prop_2", orderId: "ord_2" });

    const all = await h.list();
    const found = await h.list(false, "comptoir");

    expect(all.proposals.map((p) => [p.id, p.payerTradeName, p.payerName])).toEqual([
      ["prop_1", "Le Comptoir", "Café du Port SARL"],
      ["prop_2", null, "Camille Martin"],
    ]);
    expect(found.proposals.map((p) => p.id)).toEqual(["prop_1"]);
  });

  it("dit « sans argent » pour une offerte ou une interne, et rien pour une commande qui paie", async () => {
    const h = harness(
      new Map(),
      new Map(),
      new Map<string, WithoutMoneyRegime>([
        ["ord_1", "offered"],
        ["ord_2", "in_house"],
      ]),
    );
    await pendingProposal(h.proposals, { id: "prop_1", orderId: "ord_1" });
    await pendingProposal(h.proposals, { id: "prop_2", orderId: "ord_2" });
    await pendingProposal(h.proposals, { id: "prop_3", orderId: "ord_3" });

    const view = await h.list();

    expect(view.proposals.map((p) => [p.id, p.withoutMoney])).toEqual([
      ["prop_1", "offered"],
      ["prop_2", "in_house"],
      ["prop_3", undefined],
    ]);
    expect(view.proposals[2]).not.toHaveProperty("withoutMoney");
  });

  it("une commande citée deux fois n'est demandée qu'une fois", async () => {
    const h = harness(new Map([["ord_1", "Boulangerie du Port SARL"]]));
    await pendingProposal(h.proposals, { id: "prop_1", orderId: "ord_1" });
    const withdrawn = await h.proposals.load("prop_1");
    withdrawn?.withdraw(AUTHOR, NOW);
    if (withdrawn !== null) {
      await h.proposals.save(withdrawn);
    }
    await pendingProposal(h.proposals, { id: "prop_2", orderId: "ord_1" });

    const view = await h.list();

    expect(h.payers.calls).toEqual([["ord_1"]]);
    expect(view.proposals.map((proposal) => proposal.payerName)).toEqual([
      "Boulangerie du Port SARL",
      "Boulangerie du Port SARL",
    ]);
  });

  it("dit le code et le libellé du motif, et l'étape de l'atelier d'une proposition qui ne l'a pas figée", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    const [proposal] = (await h.list()).proposals;

    expect(proposal).toMatchObject({
      reasonCode: "customer_absent",
      reasonLabel: "Client absent",
      reason: "personne au comptoir",
      act: { gesture: "observed_cancellation", workshopStage: null, goods: null },
    });
  });

  it("« Mes propositions » filtre sur l'appelant et le marque `mine`", async () => {
    const h = harness();
    await pendingProposal(h.proposals, { author: APPROVER });

    const view = await h.list(true);

    expect(view.proposals.map((proposal) => proposal.mine)).toEqual([true]);
  });
});
