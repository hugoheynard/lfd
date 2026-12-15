import { ADJUSTMENT_DRAFT_GESTURES } from "@lfd/contracts";

import { GestureDocumentUnreadableError } from "../../gestures/adjustment-gesture-executor.js";
import {
  AdjustmentDraftForms,
  DuplicateAdjustmentDraftFormError,
  UnknownAdjustmentDraftGestureError,
} from "../adjustment-draft-forms.js";
import { DeliveredCorrectionDraftForm } from "../delivered-correction-draft.form.js";
import { SubstitutionDraftForm } from "../substitution-draft.form.js";
import { SupplementDraftForm } from "../supplement-draft.form.js";
import { DeliveredReviewDraftForm } from "../delivered-review-draft.form.js";

/**
 * **Les formes de brouillon** : chacune range ce qui a été tapé, rien de plus,
 * et relit ce qu'elle a rangé ; le registre trouve la forme du geste.
 */

function registry(): AdjustmentDraftForms {
  return new AdjustmentDraftForms([
    new SubstitutionDraftForm(),
    new DeliveredCorrectionDraftForm(),
    new SupplementDraftForm(),
    new DeliveredReviewDraftForm(),
  ]);
}

describe("AdjustmentDraftForms", () => {
  it("🔴 connaît une forme pour chaque geste du CHECK", () => {
    const forms = registry();

    expect(ADJUSTMENT_DRAFT_GESTURES.map((gesture) => forms.of(gesture).gesture)).toEqual([
      ...ADJUSTMENT_DRAFT_GESTURES,
    ]);
  });

  it("un geste sans forme est une erreur technique", () => {
    expect(() => registry().of("observed_cancellation")).toThrow(
      UnknownAdjustmentDraftGestureError,
    );
  });

  it("deux formes pour un geste : la composition est refusée", () => {
    expect(
      () => new AdjustmentDraftForms([new SupplementDraftForm(), new SupplementDraftForm()]),
    ).toThrow(DuplicateAdjustmentDraftFormError);
  });
});

describe("SubstitutionDraftForm", () => {
  it("range les seuls champs présents, et les relit tels quels", () => {
    const form = new SubstitutionDraftForm();
    const payload = { lines: [{ replaced: { sku: "CRO" } }, {}], pricing: "as_ordered" as const };

    const document = form.documentOf(payload);

    expect(document).toEqual({ lines: [{ replaced: { sku: "CRO" } }, {}], pricing: "as_ordered" });
    expect(form.payloadOf(document)).toEqual(payload);
  });
});

describe("DeliveredCorrectionDraftForm", () => {
  it("🔴 un champ vidé reste `null`, distinct d'un article absent", () => {
    const form = new DeliveredCorrectionDraftForm();
    const payload = {
      changes: [
        { sku: "CRO", quantity: null },
        { sku: "PAI", quantity: 0 },
      ],
      reasonCode: "other" as const,
      reason: "un sac oublié",
    };

    const document = form.documentOf(payload);

    expect(document).toEqual(payload);
    expect(form.payloadOf(document)).toEqual(payload);
    expect(form.documentOf({})).toEqual({});
  });

  it("un document qui n'est plus une correction : une erreur technique", () => {
    expect(() =>
      new DeliveredCorrectionDraftForm().payloadOf({ changes: [{ sku: "CRO", quantity: -1 }] }),
    ).toThrow(GestureDocumentUnreadableError);
  });
});

describe("SupplementDraftForm", () => {
  it("range une ligne à moitié saisie sans lui inventer de champ", () => {
    const form = new SupplementDraftForm();
    const payload = {
      lines: [{ sku: "CHA" }, { quantity: 2, saleUnit: "piece" as const }],
      reasonCode: "surplus_not_declared" as const,
    };

    const document = form.documentOf(payload);

    expect(document).toEqual(payload);
    expect(form.payloadOf(document)).toEqual(payload);
  });

  it("un document qui n'est plus un complément : une erreur technique", () => {
    expect(() => new SupplementDraftForm().payloadOf({ lines: [{ quantity: 0 }] })).toThrow(
      GestureDocumentUnreadableError,
    );
  });
});

describe("DeliveredReviewDraftForm", () => {
  it("range un geste commercial à moitié saisi, et le relit tel quel", () => {
    const form = new DeliveredReviewDraftForm();
    const payload = {
      corrections: [{ sku: "CRO", delivered: 40 }],
      gestures: [
        {
          sku: "CRO",
          quantity: 6,
          mode: "percent" as const,
          value: 5000,
          reasonCode: "damaged_goods" as const,
        },
        { sku: "PAI", mode: "offered" as const },
      ],
    };

    const document = form.documentOf(payload);

    expect(document).toEqual(payload);
    expect(form.payloadOf(document)).toEqual(payload);
  });

  it("🔴 « tous les gestes retirés » n'est pas « pas touché » : la liste vide se range", () => {
    const form = new DeliveredReviewDraftForm();
    const payload = { noteGestures: [], movedGestureOrders: ["ord_788"] };

    expect(form.documentOf(payload)).toEqual(payload);
    expect(form.payloadOf(form.documentOf(payload))).toEqual(payload);
    expect(form.documentOf({ corrections: [] })).not.toHaveProperty("noteGestures");
  });

  it("un brouillon écrit avant le geste se relit comme avant", () => {
    const form = new DeliveredReviewDraftForm();
    const document = {
      corrections: [{ sku: "CRO", delivered: 3 }],
      reasonCode: "preparation_error",
      reason: "x",
    };

    expect(form.payloadOf(document)).toEqual(document);
    expect(form.documentOf(form.payloadOf(document))).toEqual(document);
  });

  it("un geste mal formé n'est plus un brouillon de revue : une erreur technique", () => {
    expect(() =>
      new DeliveredReviewDraftForm().payloadOf({ gestures: [{ mode: "free" }] }),
    ).toThrow(GestureDocumentUnreadableError);
  });
});
