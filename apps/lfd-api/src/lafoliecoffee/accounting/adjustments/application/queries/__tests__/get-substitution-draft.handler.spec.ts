import {
  ListedEngagements,
  ListedNoteVersions,
  MemoryDrafts,
} from "../../__tests__/draft-doubles.js";
import { LiveDrafts } from "../../services/live-drafts.js";
import { GetSubstitutionDraftHandler } from "../get-substitution-draft.handler.js";
import { GetSubstitutionDraftQuery } from "../get-substitution-draft.query.js";

/**
 * Le brouillon vivant (`plan-prix-du-remplacement.md`, § 6.9, point 6) :
 * ouvert ET commande non engagée, une seule lecture — et le bon changé.
 */

const AT = new Date(1_900_000_000_000);

function harness() {
  const drafts = new MemoryDrafts();
  const engagements = new ListedEngagements();
  const notes = new ListedNoteVersions();
  const live = new LiveDrafts(drafts.reader, engagements);
  const handler = new GetSubstitutionDraftHandler(live, notes);
  const put = (orderId: string, status: "open" | "proposed" | "abandoned" = "open") =>
    drafts.put({
      id: `d_${orderId}_${status}`,
      orderId,
      gesture: "substitution",
      payload: { pricing: "replacement" },
      noteContentVersion: 2,
      revision: 3,
      updatedByStaffId: "fiche-a",
      updatedAt: AT,
      status,
      proposalId: status === "proposed" ? "prop_1" : null,
    });
  return {
    drafts,
    engagements,
    notes,
    live,
    put,
    read: (orderId = "ord_1") => handler.execute(new GetSubstitutionDraftQuery(orderId)),
  };
}

describe("GetSubstitutionDraftHandler", () => {
  it("🔴 le brouillon ouvert, sa saisie relue, le bon inchangé", async () => {
    const h = harness();
    h.put("ord_1");
    h.notes.versions.set("ord_1", 2);

    expect(await h.read()).toEqual({
      draft: {
        id: "d_ord_1_open",
        revision: 3,
        payload: { pricing: "replacement" },
        noteChanged: false,
        updatedAt: AT.toISOString(),
        updatedByStaffId: "fiche-a",
      },
    });
  });

  it("🔴 le bon a changé depuis la saisie : `noteChanged`", async () => {
    const h = harness();
    h.put("ord_1");
    h.notes.versions.set("ord_1", 3);

    expect((await h.read()).draft?.noteChanged).toBe(true);
  });

  it("🔴 un brouillon ouvert sur une commande engagée n'est pas vivant", async () => {
    const h = harness();
    h.put("ord_1");
    h.engagements.engaged.add("ord_1");

    expect(await h.read()).toEqual({ draft: null });
  });

  it("un brouillon proposé ou abandonné n'est pas vivant", async () => {
    const h = harness();
    h.put("ord_1", "proposed");
    h.put("ord_1", "abandoned");

    expect(await h.read()).toEqual({ draft: null });
  });
});

describe("LiveDrafts.ordersAmong — le badge, par la même lecture", () => {
  it("🔴 parmi des bons, ceux qui portent un brouillon ouvert et ne sont pas engagés", async () => {
    const h = harness();
    h.put("ord_1");
    h.put("ord_2");
    h.put("ord_3", "proposed");
    h.engagements.engaged.add("ord_2");

    expect(await h.live.ordersAmong(["ord_1", "ord_2", "ord_3", "ord_4"], "substitution")).toEqual(
      new Set(["ord_1"]),
    );
  });
});
