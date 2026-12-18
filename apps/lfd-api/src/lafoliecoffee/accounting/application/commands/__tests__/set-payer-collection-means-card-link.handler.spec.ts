import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  CardLinkWithoutAccountTermsError,
  PublicPayerCardLinkRefusedError,
} from "../../../domain/errors/collection-means-errors.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { GetPayerCollectionMeansHandler } from "../../queries/get-payer-collection-means.handler.js";
import { GetPayerCollectionMeansQuery } from "../../queries/get-payer-collection-means.query.js";
import { SetPayerCollectionMeansCommand } from "../set-payer-collection-means.command.js";
import { SetPayerCollectionMeansHandler } from "../set-payer-collection-means.handler.js";
import {
  FixedOrderHistory,
  FixedStandings,
  ModeDatesStore,
  PAYER,
  PayerModesStore,
  StoreModeDatesReader,
  StorePayerModesReader,
} from "./billing-mode-doubles.js";
import {
  FixedPendingReturns,
  InMemoryPayerMeans,
  OnlyLe1,
  PayerMeansStore,
  RecordingPayerLock,
  StorePayerMeansReader,
} from "./collection-means-doubles.js";
import { declaredEntity, SettingSteps, StepEntities } from "./mandate-setting-doubles.js";

/**
 * **La carte par lien sur la fiche du payeur** — l'ordre décidé par Hugo le
 * 2026-12-18 : elle ne se choisit qu'au compte accordé, jamais pour un
 * organisme public ; la lecture de la fiche dit ce qui est permis.
 */
const NOW = paris("2026-10-08", "11:00");
const REASON = "Demande écrite du client";

const ON_ACCOUNT = { ...PAYER, companyId: "cmp_on_account", onAccount: true };
const NOT_YET = { ...PAYER, companyId: "cmp_not_yet", onAccount: false };
const PUBLIC = { ...PAYER, companyId: "cmp_public", public: true, onAccount: true };

function world() {
  const entities = new StepEntities(new SettingSteps());
  entities.rows.set("le1", declaredEntity());
  const means = new PayerMeansStore();
  const clock = new FixedClock(NOW);
  const events = new RecordingPublisher();
  const standings = new FixedStandings([ON_ACCOUNT, NOT_YET, PUBLIC]);
  const lock = new RecordingPayerLock(() => undefined);
  return {
    means,
    events,
    set: new SetPayerCollectionMeansHandler(
      entities,
      standings,
      new StoreModeDatesReader(new ModeDatesStore()),
      new StorePayerModesReader(new PayerModesStore()),
      new InMemoryPayerMeans(means),
      new FixedOrderHistory(new Set([ON_ACCOUNT.companyId])),
      new FixedPendingReturns(new Set()),
      lock,
      clock,
      new FixedIdGenerator("seg"),
      events,
      new DirectUnitOfWork(),
    ),
    read: new GetPayerCollectionMeansHandler(
      new OnlyLe1(),
      standings,
      new StorePayerMeansReader(means),
      clock,
    ),
  };
}

const toCardLink = (companyId: string) =>
  new SetPayerCollectionMeansCommand("le1", companyId, "card_link", REASON, "staff_1");

describe("SetPayerCollectionMeansHandler — la carte par lien", () => {
  it("se programme pour un payeur au compte, à sa prochaine clôture", async () => {
    const w = world();

    await w.set.execute(toCardLink(ON_ACCOUNT.companyId));

    expect(w.means.rows).toMatchObject([
      { payerCompanyId: ON_ACCOUNT.companyId, means: "card_link" },
    ]);
    expect(
      (await w.read.execute(new GetPayerCollectionMeansQuery("le1", ON_ACCOUNT.companyId)))
        .scheduled,
    ).toMatchObject({ means: "card_link", effectiveAt: paris("2026-11-01").toISOString() });
  });

  it("choisie trop tôt — pas encore au compte —, est refusée sans rien écrire", async () => {
    const w = world();

    await expect(w.set.execute(toCardLink(NOT_YET.companyId))).rejects.toThrow(
      CardLinkWithoutAccountTermsError,
    );
    expect(w.means.rows).toEqual([]);
    expect(w.events.traced).toEqual([]);
  });

  it("est refusée à un organisme public, sans rien écrire", async () => {
    const w = world();

    await expect(w.set.execute(toCardLink(PUBLIC.companyId))).rejects.toThrow(
      PublicPayerCardLinkRefusedError,
    );
    expect(w.means.rows).toEqual([]);
  });
});

describe("GetPayerCollectionMeansHandler — ce qui guide l'ordre", () => {
  it("au compte : la carte par lien est proposée", async () => {
    const view = await world().read.execute(
      new GetPayerCollectionMeansQuery("le1", ON_ACCOUNT.companyId),
    );
    expect(view).toMatchObject({
      onAccount: true,
      allowedMeans: ["sepa_debit", "bank_transfer", "card_link"],
    });
  });

  it("pas encore au compte : elle ne l'est pas", async () => {
    const view = await world().read.execute(
      new GetPayerCollectionMeansQuery("le1", NOT_YET.companyId),
    );
    expect(view).toMatchObject({ onAccount: false, allowedMeans: ["sepa_debit", "bank_transfer"] });
  });

  it("un organisme public : le virement seul", async () => {
    const view = await world().read.execute(
      new GetPayerCollectionMeansQuery("le1", PUBLIC.companyId),
    );
    expect(view.allowedMeans).toEqual(["bank_transfer"]);
  });
});
