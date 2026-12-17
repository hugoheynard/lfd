import { ExternalOrderNumberPolicy } from "../../../domain/ports/external-order-number-policy.js";
import { KnownCompanies } from "../../../../shared/company-snapshot/domain/__tests__/known-companies.js";
import { GetExternalOrderNumberAcceptanceHandler } from "../get-external-order-number-acceptance.handler.js";
import { GetExternalOrderNumberAcceptanceQuery } from "../get-external-order-number-acceptance.query.js";

/** Le réglage effectif, par société ; une société absente n'est pas cochée. */
class Policy extends ExternalOrderNumberPolicy {
  readonly asked: string[] = [];
  constructor(private readonly accepting: ReadonlySet<string>) {
    super();
  }
  acceptsFor(companyId: string): Promise<boolean> {
    this.asked.push(companyId);
    return Promise.resolve(this.accepting.has(companyId));
  }
}

describe("GetExternalOrderNumberAcceptanceHandler", () => {
  it("la société active cochée (en propre ou par son principal) : le champ s'affiche", async () => {
    const policy = new Policy(new Set(["chalet-a"]));

    const view = await new GetExternalOrderNumberAcceptanceHandler(
      policy,
      new KnownCompanies("chalet-a", "chalet-b"),
    ).execute(new GetExternalOrderNumberAcceptanceQuery("chalet-a"));

    expect(view).toEqual({ accepted: true });
    expect(policy.asked).toEqual(["chalet-a"]);
  });

  it("la société active non cochée : pas de champ", async () => {
    const policy = new Policy(new Set(["chalet-a"]));

    const view = await new GetExternalOrderNumberAcceptanceHandler(
      policy,
      new KnownCompanies("chalet-a", "chalet-b"),
    ).execute(new GetExternalOrderNumberAcceptanceQuery("chalet-b"));

    expect(view).toEqual({ accepted: false });
  });

  it("sans société active : pas de champ, et le réglage n'est pas lu", async () => {
    const policy = new Policy(new Set(["chalet-a"]));

    const view = await new GetExternalOrderNumberAcceptanceHandler(
      policy,
      new KnownCompanies("chalet-a", "chalet-b"),
    ).execute(new GetExternalOrderNumberAcceptanceQuery(null));

    expect(view).toEqual({ accepted: false });
    expect(policy.asked).toEqual([]);
  });
});
