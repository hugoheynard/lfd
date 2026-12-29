import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import { ManualInvoiceActivityNotFoundError } from "../../../domain/errors/manual-invoice-issuance-errors.js";
import {
  ActivityAccountAlreadyDatedError,
  ActivityAccountBackdatedError,
} from "../../../domain/errors/manual-invoicing-reference-errors.js";
import { AddActivityAccountCommand } from "../add-activity-account.command.js";
import { AddActivityAccountHandler } from "../add-activity-account.handler.js";
import { CreateAccountingActivityCommand } from "../create-accounting-activity.command.js";
import { CreateAccountingActivityHandler } from "../create-accounting-activity.handler.js";
import { REF_TODAY, REF_YESTERDAY, referenceWorld } from "./manual-invoicing-reference-doubles.js";

function handlers() {
  const world = referenceWorld();
  return {
    world,
    open: new CreateAccountingActivityHandler(
      world.activities,
      world.events,
      world.uow,
      world.intents,
      world.clock,
      world.ids,
    ),
    add: new AddActivityAccountHandler(
      world.activities,
      world.events,
      world.uow,
      world.intents,
      world.clock,
    ),
  };
}

const VERSION = { ratePercent: 20, account: "706100", effectiveFrom: REF_TODAY };

describe("ouvrir une activité", () => {
  it("ouvre l'activité sans compte et le journalise ; rejouée, la même intention rend la même", async () => {
    const { world, open } = handlers();
    const command = new CreateAccountingActivityCommand("Événements", "staff_1", "intent-1");

    const id = await open.execute(command);
    const replayed = await open.execute(command);

    expect(replayed).toBe(id);
    expect(world.activities.states.get(id)).toMatchObject({ name: "Événements", accounts: [] });
    expect(world.events.factTypes()).toEqual(["accounting_activity.opened"]);
  });
});

describe("ajouter une version de compte", () => {
  it("ajoute la version d'aujourd'hui et la journalise", async () => {
    const { world, add } = handlers();

    await add.execute(
      new AddActivityAccountCommand(BTOB_SALES_ACTIVITY_ID, VERSION, "staff_1", "intent-1"),
    );

    expect(world.activities.states.get(BTOB_SALES_ACTIVITY_ID)?.accounts).toContainEqual(VERSION);
    expect(world.events.factTypes()).toEqual(["accounting_activity.account_added"]);
  });

  it("laisse remonter le premier compte d'un taux : aucune pièce n'est partie sans lui", async () => {
    const { world, add } = handlers();
    const first = { ...VERSION, effectiveFrom: REF_YESTERDAY };
    await add.execute(
      new AddActivityAccountCommand(BTOB_SALES_ACTIVITY_ID, first, "staff_1", "intent-1"),
    );
    expect(world.activities.states.get(BTOB_SALES_ACTIVITY_ID)?.accounts).toContainEqual(first);
  });

  it("refuse d'antidater (hier, à Paris) un taux qui a déjà un compte, sans rien écrire", async () => {
    const { world, add } = handlers();

    await expect(
      add.execute(
        new AddActivityAccountCommand(
          BTOB_SALES_ACTIVITY_ID,
          { ...VERSION, ratePercent: 5.5, effectiveFrom: REF_YESTERDAY },
          "staff_1",
          "intent-1",
        ),
      ),
    ).rejects.toThrow(ActivityAccountBackdatedError);
    expect(world.activities.states.get(BTOB_SALES_ACTIVITY_ID)?.accounts).toHaveLength(1);
    expect(world.events.factTypes()).toEqual([]);
  });

  it("refuse une seconde version du même taux le même jour", async () => {
    const { add } = handlers();
    await add.execute(
      new AddActivityAccountCommand(BTOB_SALES_ACTIVITY_ID, VERSION, "staff_1", "intent-1"),
    );

    await expect(
      add.execute(
        new AddActivityAccountCommand(
          BTOB_SALES_ACTIVITY_ID,
          { ...VERSION, account: "706200" },
          "staff_1",
          "intent-2",
        ),
      ),
    ).rejects.toThrow(ActivityAccountAlreadyDatedError);
  });

  it("refuse une activité inconnue", async () => {
    const { add } = handlers();

    await expect(
      add.execute(new AddActivityAccountCommand("inconnue", VERSION, "staff_1", "intent-1")),
    ).rejects.toThrow(ManualInvoiceActivityNotFoundError);
  });
});
