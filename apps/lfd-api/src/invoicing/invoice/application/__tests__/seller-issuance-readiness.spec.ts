import { FixedSellerSource } from "../../../channels/__tests__/invoices-doubles.js";
import { issueInput } from "../../domain/entities/__tests__/invoice-fixtures.js";
import { SellerIssuanceReadiness } from "../seller-issuance-readiness.js";

const { buyer } = issueInput();

function query(overrides: Partial<Parameters<SellerIssuanceReadiness["refusalsOf"]>[0]> = {}) {
  return {
    legalEntityId: "le_1",
    buyer,
    paymentMeans: null,
    commitmentRequirement: null,
    budgetCommitment: null,
    references: ["ORD-001"],
    ...overrides,
  };
}

describe("SellerIssuanceReadiness", () => {
  it("des parties complètes : aucun manque", async () => {
    expect(await new SellerIssuanceReadiness(new FixedSellerSource()).refusalsOf(query())).toEqual(
      [],
    );
  });

  it("une société introuvable se dit par son code, jamais par une panne", async () => {
    const refusals = await new SellerIssuanceReadiness(new FixedSellerSource(null)).refusalsOf(
      query(),
    );
    expect(refusals.map((refusal) => refusal.code)).toContain("no_issuer");
  });

  it("dit le manque de l'acheteur avec celui du vendeur", async () => {
    const incomplete = buyer === null ? null : { ...buyer, siren: "" };
    const refusals = await new SellerIssuanceReadiness(new FixedSellerSource(null)).refusalsOf(
      query({ buyer: incomplete }),
    );
    const codes = refusals.map((refusal) => refusal.code);
    expect(codes[0]).toBe("no_issuer");
    expect(codes.length).toBeGreaterThan(1);
  });
});
