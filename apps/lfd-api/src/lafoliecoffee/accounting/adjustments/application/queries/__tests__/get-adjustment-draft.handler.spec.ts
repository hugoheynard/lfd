import { ADJUSTMENT_DRAFT_GESTURES } from "@lfd/contracts";

import type {
  AdjustmentDraftGesture,
  AdjustmentDraftStatus,
} from "../../../domain/entities/adjustment-draft.js";
import type { GestureDocument } from "../../../domain/entities/adjustment-proposal.js";
import {
  ListedEngagements,
  ListedNoteVersions,
  MemoryDrafts,
} from "../../__tests__/draft-doubles.js";
import { AdjustmentDraftForms } from "../../drafts/adjustment-draft-forms.js";
import { DeliveredCorrectionDraftForm } from "../../drafts/delivered-correction-draft.form.js";
import { SubstitutionDraftForm } from "../../drafts/substitution-draft.form.js";
import { SupplementDraftForm } from "../../drafts/supplement-draft.form.js";
import { DeliveredReviewDraftForm } from "../../drafts/delivered-review-draft.form.js";
import { GestureDocumentUnreadableError } from "../../gestures/adjustment-gesture-executor.js";
import { LiveDrafts } from "../../services/live-drafts.js";
import { GetAdjustmentDraftHandler } from "../get-adjustment-draft.handler.js";
import { GetAdjustmentDraftQuery } from "../get-adjustment-draft.query.js";
import { AccountedOrderNotFoundError } from "../../../../domain/errors/accounted-order-errors.js";
import { OrderNumbersReader } from "../../../../domain/ports/order-numbers.reader.js";

/**
 * Le brouillon vivant d'un geste : ouvert ET commande non engagée, une seule
 * lecture — et le bon changé —, pour les trois formes. Puis la marque de la
 * liste des bons : les gestes des brouillons vivants, l'engagement lu une
 * fois par commande.
 */

const AT = new Date(1_900_000_000_000);

/** Une saisie rangée de chaque geste, telle que sa forme la relit. */
const STORED: Readonly<Record<AdjustmentDraftGesture, GestureDocument>> = {
  substitution: { pricing: "replacement" },
  delivered_correction: { changes: [{ sku: "CRO", quantity: null }] },
  supplement: { lines: [{ sku: "CHA", quantity: 3 }, {}] },
  delivered_review: { extras: [{ sku: "CHA", quantity: 3 }], replacementPricing: "replacement" },
};

/** Toute commande existe, sauf `inconnue`. */
class KnownOrders extends OrderNumbersReader {
  numberOf(orderId: string): Promise<string | null> {
    return Promise.resolve(orderId === "inconnue" ? null : `ORD-${orderId}`);
  }
}

function harness() {
  const drafts = new MemoryDrafts();
  const engagements = new ListedEngagements();
  const notes = new ListedNoteVersions();
  const live = new LiveDrafts(drafts.reader, engagements);
  const forms = new AdjustmentDraftForms([
    new SubstitutionDraftForm(),
    new DeliveredCorrectionDraftForm(),
    new SupplementDraftForm(),
    new DeliveredReviewDraftForm(),
  ]);
  const handler = new GetAdjustmentDraftHandler(live, forms, notes, new KnownOrders());
  const put = (
    orderId: string,
    gesture: AdjustmentDraftGesture,
    status: AdjustmentDraftStatus = "open",
    payload: GestureDocument = STORED[gesture],
  ) =>
    drafts.put({
      id: `d_${orderId}_${gesture}_${status}`,
      orderId,
      gesture,
      payload,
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
    read: (gesture: AdjustmentDraftGesture, orderId = "ord_1") =>
      handler.execute(new GetAdjustmentDraftQuery(gesture, orderId)),
  };
}

describe.each(ADJUSTMENT_DRAFT_GESTURES)("GetAdjustmentDraftHandler — %s", (gesture) => {
  it("🔴 le brouillon ouvert, sa saisie relue par sa forme, le bon inchangé", async () => {
    const h = harness();
    h.put("ord_1", gesture);
    h.notes.versions.set("ord_1", 2);

    expect(await h.read(gesture)).toEqual({
      draft: {
        id: `d_ord_1_${gesture}_open`,
        revision: 3,
        payload: STORED[gesture],
        noteChanged: false,
        updatedAt: AT.toISOString(),
        updatedByStaffId: "fiche-a",
      },
    });
  });

  it("🔴 le bon a changé depuis la saisie : `noteChanged`", async () => {
    const h = harness();
    h.put("ord_1", gesture);
    h.notes.versions.set("ord_1", 3);

    expect((await h.read(gesture)).draft?.noteChanged).toBe(true);
  });

  it("🔴 un brouillon ouvert sur une commande engagée n'est pas vivant", async () => {
    const h = harness();
    h.put("ord_1", gesture);
    h.engagements.engaged.add("ord_1");

    expect(await h.read(gesture)).toEqual({ draft: null });
  });

  it("un brouillon proposé ou abandonné n'est pas vivant", async () => {
    const h = harness();
    h.put("ord_1", gesture, "proposed");
    h.put("ord_1", gesture, "abandoned");

    expect(await h.read(gesture)).toEqual({ draft: null });
  });

  it("🔴 le brouillon d'un autre geste n'est pas le sien", async () => {
    const h = harness();
    for (const other of ADJUSTMENT_DRAFT_GESTURES.filter((entry) => entry !== gesture)) {
      h.put("ord_1", other);
    }

    expect(await h.read(gesture)).toEqual({ draft: null });
  });

  it("une saisie rangée que la forme ne relit plus : une erreur technique, pas un brouillon faux", async () => {
    const h = harness();
    h.put("ord_1", gesture, "open", { unknown: true });

    await expect(h.read(gesture)).rejects.toThrow(GestureDocumentUnreadableError);
  });
});

describe("LiveDrafts.gesturesAmong — la marque de la liste, tous gestes lus", () => {
  it("🔴 les gestes des brouillons vivants de chaque bon, dans l'ordre des gestes ; un bon sans brouillon n'y est pas", async () => {
    const h = harness();
    h.put("ord_1", "supplement");
    h.put("ord_1", "delivered_correction");
    h.put("ord_2", "substitution");
    h.put("ord_3", "substitution", "proposed");
    h.put("ord_4", "supplement");
    h.engagements.engaged.add("ord_4");

    const marks = await h.live.gesturesAmong(["ord_1", "ord_2", "ord_3", "ord_4", "ord_5"]);

    expect(marks).toEqual(
      new Map([
        ["ord_1", ["delivered_correction", "supplement"]],
        ["ord_2", ["substitution"]],
      ]),
    );
  });

  it("🔴 une lecture des brouillons pour les trois gestes, et l'engagement lu une fois par commande", async () => {
    const h = harness();
    for (const gesture of ADJUSTMENT_DRAFT_GESTURES) {
      h.put("ord_1", gesture);
    }
    h.put("ord_2", "supplement");

    await h.live.gesturesAmong(["ord_1", "ord_2", "ord_3"]);

    expect(h.drafts.reader.reads).toEqual([ADJUSTMENT_DRAFT_GESTURES]);
    expect([...h.engagements.asked].sort()).toEqual(["ord_1", "ord_2"]);
  });
});

it("une commande inconnue se refuse : `draft: null` dirait « aucun brouillon »", async () => {
  const handler = new GetAdjustmentDraftHandler(
    new LiveDrafts(new MemoryDrafts().reader, new ListedEngagements()),
    new AdjustmentDraftForms([]),
    new ListedNoteVersions(),
    new KnownOrders(),
  );

  await expect(
    handler.execute(new GetAdjustmentDraftQuery("substitution", "inconnue")),
  ).rejects.toThrow(AccountedOrderNotFoundError);
});
