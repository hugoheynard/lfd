import {
  CardLinkWithoutAccountTermsError,
  CounterPayerDirectDebitRefusedError,
  PublicPayerCardLinkRefusedError,
  PublicPayerDirectDebitRefusedError,
} from "../../errors/collection-means-errors.js";
import type { PayerStanding } from "../../ports/payer-standing.reader.js";
import { allowedMeansFor, ensureMeansAllowedFor } from "../collection-means-payer.js";

/**
 * L'ordre sur la fiche (décidé par Hugo le 2026-12-18) : la carte par lien ne
 * se choisit qu'au compte accordé, jamais pour un organisme public.
 */
const PRIVATE_ON_ACCOUNT: PayerStanding = {
  companyId: "cmp_a",
  name: "Café des Arts",
  active: true,
  public: false,
  onAccount: true,
  follows: [],
};

describe("ensureMeansAllowedFor — la carte par lien", () => {
  it("se choisit pour un payeur privé au compte", () => {
    expect(() => ensureMeansAllowedFor(PRIVATE_ON_ACCOUNT, "card_link")).not.toThrow();
  });

  it("est refusée avant que le compte soit accordé, en disant de l'accorder d'abord", () => {
    const attempt = (): void =>
      ensureMeansAllowedFor({ ...PRIVATE_ON_ACCOUNT, onAccount: false }, "card_link");
    expect(attempt).toThrow(CardLinkWithoutAccountTermsError);
    expect(attempt).toThrow(/Accordez d'abord le paiement au compte/u);
  });

  it("est refusée quand la lecture ne dit rien du compte", () => {
    const { onAccount: _ignored, ...unknown } = PRIVATE_ON_ACCOUNT;
    expect(() => ensureMeansAllowedFor(unknown, "card_link")).toThrow(
      CardLinkWithoutAccountTermsError,
    );
  });

  it("est refusée à un organisme public, même au compte", () => {
    expect(() =>
      ensureMeansAllowedFor({ ...PRIVATE_ON_ACCOUNT, public: true }, "card_link"),
    ).toThrow(PublicPayerCardLinkRefusedError);
  });

  it("ne change rien aux refus du prélèvement", () => {
    expect(() =>
      ensureMeansAllowedFor({ ...PRIVATE_ON_ACCOUNT, public: true }, "sepa_debit"),
    ).toThrow(PublicPayerDirectDebitRefusedError);
    expect(() =>
      ensureMeansAllowedFor({ ...PRIVATE_ON_ACCOUNT, counterOpened: true }, "sepa_debit"),
    ).toThrow(CounterPayerDirectDebitRefusedError);
  });
});

describe("allowedMeansFor — ce que l'écran propose", () => {
  it("un payeur privé au compte : les trois moyens", () => {
    expect(allowedMeansFor(PRIVATE_ON_ACCOUNT)).toEqual([
      "sepa_debit",
      "bank_transfer",
      "card_link",
    ]);
  });

  it("pas encore au compte : ni la carte par lien", () => {
    expect(allowedMeansFor({ ...PRIVATE_ON_ACCOUNT, onAccount: false })).toEqual([
      "sepa_debit",
      "bank_transfer",
    ]);
  });

  it("un organisme public : le virement seul", () => {
    expect(allowedMeansFor({ ...PRIVATE_ON_ACCOUNT, public: true })).toEqual(["bank_transfer"]);
  });
});
