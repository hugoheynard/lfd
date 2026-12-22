import { InHousePayerReader } from "../../../../account/domain/ports/in-house-payer.reader.js";
import {
  ParticularStandingReader,
  type ParticularStanding,
} from "../../../../account/domain/ports/particular-standing.reader.js";
import {
  SubAccountMenuReader,
  type SiteMenus,
} from "../../../../account/domain/ports/sub-account-menu.reader.js";
import type { MenuBodyState } from "../../../../account/domain/entities/menu-body.js";
import {
  MENU_MODES,
  OFF_MENU_DISPLAYS,
} from "../../../../account/domain/value-objects/sub-account-menu-terms.js";
import { OrderCompanyNotFoundError } from "../../../domain/errors/order-errors.js";
import { CounterParticularNotFoundError } from "../../../domain/errors/shop-till-order-errors.js";
import {
  OrderGuardReader,
  type AccountSettlementStanding,
  type OrderCompanyStatus,
  type OrderRole,
} from "../../../domain/ports/order-guard.reader.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { OrderPayerReader } from "../../../domain/ports/order-payer.reader.js";
import { intakeAt } from "../../commands/__tests__/intake-doubles.js";
import { FixedOrderPayers, ownPayers } from "../../commands/__tests__/payer-doubles.js";
import type { OrderIntake } from "../../services/order-intake.service.js";
import { GetClientOrderingFactsHandler } from "../get-client-ordering-facts.handler.js";
import { GetClientOrderingFactsQuery } from "../get-client-ordering-facts.query.js";

/**
 * « Voir pour un client » (`documentation/commandes/passation/qui-commande.md`, § 6) :
 * chaque fait vient de la garde qui le juge à la passation.
 */

class FixedGuard extends OrderGuardReader {
  constructor(
    private readonly status: OrderCompanyStatus | null,
    private readonly settlement: AccountSettlementStanding = "granted",
    private readonly publicPayer = false,
  ) {
    super();
  }

  companyStatusOf(companyId: string): Promise<OrderCompanyStatus | null> {
    return Promise.resolve(this.statusOf(companyId));
  }

  settlesOnAccount(companyId: string): Promise<AccountSettlementStanding> {
    return Promise.resolve(this.creditOf(companyId));
  }

  /** Le même statut pour toute société ; une sous-classe le fait varier. */
  protected statusOf(_companyId: string): OrderCompanyStatus | null {
    return this.status;
  }

  /** Le même crédit pour toute société ; une sous-classe le fait varier. */
  protected creditOf(_companyId: string): AccountSettlementStanding {
    return this.settlement;
  }

  isPublicPayer(): Promise<boolean> {
    return Promise.resolve(this.publicPayer);
  }

  roleOf(): Promise<OrderRole | null> {
    return Promise.reject(new Error("non utilisé"));
  }

  staffEntryRoleOf(): Promise<OrderRole | null> {
    return Promise.reject(new Error("non utilisé"));
  }
}

class FixedInHouse extends InHousePayerReader {
  constructor(private readonly payers: readonly string[] = []) {
    super();
  }

  isInHousePayer(payerId: string): Promise<boolean> {
    return Promise.resolve(this.payers.includes(payerId));
  }
}

class FixedMenus extends SubAccountMenuReader {
  constructor(private readonly menus: SiteMenus = { own: null, common: null }) {
    super();
  }

  read(): Promise<SiteMenus> {
    return Promise.resolve(this.menus);
  }
}

class FixedParticular extends ParticularStandingReader {
  constructor(private readonly standing: ParticularStanding = "particular") {
    super();
  }

  standingOf(): Promise<ParticularStanding> {
    return Promise.resolve(this.standing);
  }
}

const BODY: MenuBodyState = {
  companyId: "c1",
  mode: MENU_MODES[0],
  offMenu: OFF_MENU_DISPLAYS[0],
  entries: [],
  stamp: { author: { kind: "staff", staffId: "s1" }, at: new Date(0) },
};

function handler(
  parts: {
    readonly intake?: OrderIntake;
    readonly guard?: OrderGuardReader;
    readonly inHouse?: InHousePayerReader;
    readonly menus?: SubAccountMenuReader;
    readonly particular?: ParticularStandingReader;
    readonly payers?: OrderPayerReader;
  } = {},
): GetClientOrderingFactsHandler {
  return new GetClientOrderingFactsHandler(
    parts.intake ?? intakeAt(),
    parts.guard ?? new FixedGuard("active"),
    parts.inHouse ?? new FixedInHouse(),
    parts.menus ?? new FixedMenus(),
    parts.particular ?? new FixedParticular(),
    parts.payers ?? ownPayers(),
    new FixedClock(new Date(0)),
  );
}

const company = (companyId = "c1") =>
  new GetClientOrderingFactsQuery({ kind: "company", companyId });

/** Le crédit tel que la garde le lit, société par société : seul le principal en a. */
class CreditOfPrincipal extends FixedGuard {
  constructor(private readonly principalStatus: OrderCompanyStatus = "active") {
    super("active", "none");
  }

  protected override statusOf(companyId: string): OrderCompanyStatus | null {
    return companyId === "principal" ? this.principalStatus : "active";
  }

  protected override creditOf(companyId: string): AccountSettlementStanding {
    return companyId === "principal" ? "granted" : "none";
  }
}

/** Le site `site` suit `principal` en facturation. */
function siteFollowingPrincipal(payerStatus: "active" | "suspended" = "active") {
  return new FixedOrderPayers(
    new Map([
      [
        "site",
        {
          companyId: "site",
          companyName: "Le site",
          groupWithoutDelivery: false,
          billingFollow: {
            payerId: "principal",
            payerName: "Le principal",
            payerStatus,
            payerInHouse: false,
          },
          principalId: "principal",
          followsPricing: false,
          inHouse: false,
        },
      ],
    ]),
  );
}

describe("GetClientOrderingFactsHandler — le règlement au compte d'un site", () => {
  /**
   * Régression : la lecture jugeait le crédit du site lui-même et disait
   * « Jamais accordé » pour un site qui commande au compte de son principal.
   */
  it("lit le crédit du principal qu'un site suit en facturation", async () => {
    const view = await handler({
      guard: new CreditOfPrincipal(),
      payers: siteFollowingPrincipal(),
    }).execute(company("site"));

    expect(view.accountSettlement).toBe("granted");
  });

  it("un principal suspendu ne fait plus régler ses sites au compte", async () => {
    const view = await handler({
      guard: new CreditOfPrincipal("suspended"),
      payers: siteFollowingPrincipal("suspended"),
    }).execute(company("site"));

    expect(view.accountSettlement).toBe("none");
  });

  it("une société qui paie seule garde son propre crédit", async () => {
    const view = await handler({ guard: new CreditOfPrincipal() }).execute(company("site"));

    expect(view.accountSettlement).toBe("none");
  });
});

describe("GetClientOrderingFactsHandler — une société", () => {
  it("rend sa clientèle, son ouverture et ses faits, la boutique ouverte", async () => {
    const view = await handler().execute(company());

    expect(view).toEqual({
      client: {
        kind: "company",
        audience: "b2b",
        ordersOpen: true,
        canOrder: true,
        firstServiceDay: null,
        publicPayer: false,
      },
      companyStatus: "active",
      accountSettlement: "granted",
      inHouse: false,
      siteMenu: "none",
    });
  });

  it("dit la boutique fermée aux pros, sans exemption", async () => {
    const view = await handler({
      intake: intakeAt({ ordersOpenToB2b: false, ordersOpenToB2c: true }),
    }).execute(company());

    expect(view.client).toMatchObject({ ordersOpen: false, canOrder: false });
  });

  it("sert en particulier une société close, comme la passation", async () => {
    const view = await handler({
      intake: intakeAt(undefined, "terminated"),
      guard: new FixedGuard("terminated", "none"),
    }).execute(company());

    expect(view.client.audience).toBe("b2c");
    expect(view.companyStatus).toBe("terminated");
  });

  it("nomme le payeur public, le crédit bloqué et la nature maison", async () => {
    const view = await handler({
      guard: new FixedGuard("active", "blocked", true),
      inHouse: new FixedInHouse(["c1"]),
    }).execute(company());

    expect(view.client.publicPayer).toBe(true);
    expect(view.accountSettlement).toBe("blocked");
    expect(view.inHouse).toBe(true);
  });

  it("dit la carte qui compte : la sienne, puis celle du principal, sinon aucune", async () => {
    const own = await handler({
      menus: new FixedMenus({ own: { ...BODY, state: "own" }, common: BODY }),
    }).execute(company());
    const sleeping = await handler({
      menus: new FixedMenus({ own: { ...BODY, state: "follows_common" }, common: BODY }),
    }).execute(company());
    const none = await handler({
      menus: new FixedMenus({ own: { ...BODY, state: "follows_common" }, common: null }),
    }).execute(company());

    expect([own.siteMenu, sleeping.siteMenu, none.siteMenu]).toEqual(["own", "common", "none"]);
  });

  it("refuse une société inconnue en 404", async () => {
    await expect(
      handler({ guard: new FixedGuard(null) }).execute(company("x")),
    ).rejects.toBeInstanceOf(OrderCompanyNotFoundError);
  });
});

describe("GetClientOrderingFactsHandler — un particulier", () => {
  const particular = new GetClientOrderingFactsQuery({ kind: "particular", userId: "u1" });

  it("rend sa clientèle et son ouverture, sans fait de société", async () => {
    const view = await handler({
      intake: intakeAt({ ordersOpenToB2b: true, ordersOpenToB2c: false }),
    }).execute(particular);

    expect(view).toEqual({
      client: {
        kind: "particular",
        audience: "b2c",
        ordersOpen: false,
        canOrder: false,
        firstServiceDay: null,
        publicPayer: false,
      },
      companyStatus: null,
      accountSettlement: null,
      inHouse: false,
      siteMenu: null,
    });
  });

  it("refuse une fiche inconnue par le mur du comptoir", async () => {
    await expect(
      handler({ particular: new FixedParticular("unknown") }).execute(particular),
    ).rejects.toBeInstanceOf(CounterParticularNotFoundError);
  });
});
