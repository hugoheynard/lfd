import type { AccountSettlementStanding } from "../../../../shared/account-settlement/account-settlement.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  OrderGuardReader,
  type OrderCompanyStatus,
  type OrderRole,
} from "../../../domain/ports/order-guard.reader.js";
import {
  OrderPayerReader,
  type OrderPayerStanding,
} from "../../../domain/ports/order-payer.reader.js";
import { OrderCompanyNotFoundError } from "../../../domain/errors/order-errors.js";
import type { PayerCommitmentTerms } from "../../../domain/services/budget-commitment-rule.js";
import { FixedCommitmentTerms } from "../../commands/__tests__/commitment-doubles.js";
import {
  OpenChoices,
  publicTerms,
} from "../../services/__tests__/separate-invoice-choice.doubles.js";
import { GetSeparateInvoiceAcceptanceHandler } from "../get-separate-invoice-acceptance.handler.js";
import { GetSeparateInvoiceAcceptanceQuery } from "../get-separate-invoice-acceptance.query.js";

class OneStanding extends OrderPayerReader {
  constructor(private readonly standing: OrderPayerStanding) {
    super();
  }
  standingAt(companyId: string): Promise<OrderPayerStanding | null> {
    return Promise.resolve(companyId === this.standing.companyId ? this.standing : null);
  }
}

/** Le statut et le crédit, les mêmes pour toute société. */
class AccountGuard extends OrderGuardReader {
  constructor(
    private readonly status: OrderCompanyStatus,
    private readonly credit: AccountSettlementStanding,
  ) {
    super();
  }
  companyStatusOf(): Promise<OrderCompanyStatus | null> {
    return Promise.resolve(this.status);
  }
  settlesOnAccount(): Promise<AccountSettlementStanding> {
    return Promise.resolve(this.credit);
  }
  isPublicPayer(): Promise<boolean> {
    return Promise.reject(new Error("non utilisé"));
  }
  roleOf(): Promise<OrderRole | null> {
    return Promise.reject(new Error("non utilisé"));
  }
  staffEntryRoleOf(): Promise<OrderRole | null> {
    return Promise.reject(new Error("non utilisé"));
  }
}

const ALONE: OrderPayerStanding = {
  companyId: "site_a",
  companyName: "Chalet A",
  groupWithoutDelivery: false,
  billingFollow: null,
  principalId: null,
  followsPricing: false,
  inHouse: false,
};
const PAID: OrderPayerStanding = {
  ...ALONE,
  billingFollow: {
    payerId: "co_groupe",
    payerName: "Groupe des Chalets",
    payerStatus: "active",
    payerInHouse: false,
  },
};

interface Scene {
  readonly standing?: OrderPayerStanding;
  readonly open?: string;
  readonly terms?: ReadonlyMap<string, PayerCommitmentTerms>;
  readonly status?: OrderCompanyStatus;
  readonly credit?: AccountSettlementStanding;
}

async function accepted(scene: Scene, companyId: string | null = "site_a"): Promise<boolean> {
  const handler = new GetSeparateInvoiceAcceptanceHandler(
    new OneStanding(scene.standing ?? ALONE),
    new OpenChoices(scene.open ?? "site_a"),
    new FixedCommitmentTerms(scene.terms),
    new AccountGuard(scene.status ?? "active", scene.credit ?? "granted"),
    new FixedClock(new Date(0)),
  );
  return (await handler.execute(new GetSeparateInvoiceAcceptanceQuery(companyId))).accepted;
}

describe("GetSeparateInvoiceAcceptanceHandler", () => {
  it("ouvert sur la société qui paie ses factures : oui", async () => {
    expect(await accepted({})).toBe(true);
  });

  it("ouvert sur le principal qui paie : oui pour son site ; sur le site seul : non", async () => {
    expect(await accepted({ standing: PAID, open: "co_groupe" })).toBe(true);
    expect(await accepted({ standing: PAID, open: "site_a" })).toBe(false);
  });

  it("jamais ouvert, ou sans société active : non", async () => {
    expect(await accepted({ open: "une-autre" })).toBe(false);
    expect(await accepted({}, null)).toBe(false);
  });

  it("payeur suspendu ou compte de groupe : non, sans lever", async () => {
    const follow = PAID.billingFollow;
    const suspended =
      follow === null
        ? PAID
        : { ...PAID, billingFollow: { ...follow, payerStatus: "suspended" as const } };

    expect(await accepted({ standing: suspended, open: "co_groupe" })).toBe(false);
    expect(await accepted({ standing: { ...ALONE, groupWithoutDelivery: true } })).toBe(false);
  });

  it("un de nos restaurants, ou un payeur sur devis de période : non", async () => {
    expect(await accepted({ standing: { ...ALONE, inHouse: true } })).toBe(false);
    expect(await accepted({ terms: new Map([["site_a", publicTerms("on_period_quote")]]) })).toBe(
      false,
    );
    expect(await accepted({ terms: new Map([["site_a", publicTerms("at_order")]]) })).toBe(true);
  });

  it("un compte qui ne règle pas : non, la passation refuserait le règlement", async () => {
    expect(await accepted({ status: "suspended" })).toBe(false);
    expect(await accepted({ credit: "blocked" })).toBe(false);
    expect(await accepted({ credit: "none" })).toBe(false);
  });

  it("une société inconnue ne se lit pas comme un refus", async () => {
    await expect(accepted({}, "co_inconnue")).rejects.toThrow(OrderCompanyNotFoundError);
  });
});
