import type { OrderSubstitution } from "../../../domain/ports/order-substitutions.reader.js";
import {
  adjustmentsReading,
  approvedProposal,
  correctionRecord,
  FixedSubstitutions,
  supplementLink,
} from "../../__tests__/adjustment-reading-doubles.js";

const SUBSTITUTION: OrderSubstitution = {
  originOrderId: "origin",
  originOrderNumber: "ORD-48",
  supplementOrderId: "supp",
  supplementOrderNumber: "ORD-101",
  supplementNoteNumber: "BL-101-1",
  pairs: [
    {
      replaced: { sku: "CRO", productName: "Croissant", quantity: 2, saleUnit: "piece" },
      replacement: { sku: "PAC", productName: "Pain au chocolat", quantity: 2, saleUnit: "piece" },
    },
  ],
  ceilingCents: 40,
};

describe("OrderAdjustmentsReading", () => {
  it("une commande sans lien ni correction n'a pas de rattrapage", async () => {
    expect(await adjustmentsReading().of("origin")).toBeNull();
  });

  it("un article en plus : son lien et sa proposition validée, sans lire les remplacements", async () => {
    const substitutions = new FixedSubstitutions([SUBSTITUTION]);
    const reading = adjustmentsReading({
      links: [supplementLink()],
      substitutions,
      approvals: [approvedProposal()],
    });

    expect(await reading.of("supp")).toEqual({
      role: "supplement",
      link: supplementLink(),
      substitution: null,
      approval: approvedProposal(),
    });
    expect(substitutions.asked).toEqual([]);
  });

  it("un remplacement : ses paires et sa remise, lues sur SON complément", async () => {
    const link = supplementLink({ gesture: "substitution" });
    const reading = adjustmentsReading({
      links: [link],
      substitutions: new FixedSubstitutions([SUBSTITUTION]),
      approvals: [approvedProposal({ pricing: "as_ordered" })],
    });

    expect(await reading.of("supp")).toMatchObject({
      role: "supplement",
      substitution: SUBSTITUTION,
      approval: { pricing: "as_ordered" },
    });
  });

  it("une proposition introuvable ne s'invente pas : l'approbation reste nulle", async () => {
    const reading = adjustmentsReading({ links: [supplementLink()] });

    expect(await reading.of("supp")).toMatchObject({ role: "supplement", approval: null });
  });

  it("l'origine : ses compléments, et chaque correction avec le complément écrit avec elle", async () => {
    const substituted = supplementLink({ gesture: "substitution", proposalId: "prop_2" });
    const reading = adjustmentsReading({
      links: [supplementLink({ supplementOrderId: "supp_0", proposalId: "prop_0" }), substituted],
      corrections: [
        correctionRecord({ proposalId: "prop_1", current: false, reason: "Autre — pesée" }),
        correctionRecord({ proposalId: "prop_2" }),
      ],
      approvals: [approvedProposal({ proposalId: "prop_2" })],
    });

    const read = await reading.of("origin");

    expect(read).toMatchObject({
      role: "origin",
      supplements: [{ supplementOrderId: "supp_0" }, { supplementOrderId: "supp" }],
      corrections: [
        {
          correction: { proposalId: "prop_1", current: false },
          supplementOrderId: null,
          approval: null,
        },
        {
          correction: { proposalId: "prop_2", current: true },
          supplementOrderId: "supp",
          approval: { proposalId: "prop_2" },
        },
      ],
    });
  });

  it("une correction seule (« Corriger le livré ») suffit à faire une origine", async () => {
    const reading = adjustmentsReading({ corrections: [correctionRecord()] });

    expect(await reading.of("origin")).toMatchObject({
      role: "origin",
      supplements: [],
      corrections: [{ supplementOrderId: null }],
    });
  });
});
