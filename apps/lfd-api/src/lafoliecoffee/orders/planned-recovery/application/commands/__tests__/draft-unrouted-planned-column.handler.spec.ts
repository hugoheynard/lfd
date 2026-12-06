import { orderDraftPayloadSchema } from "@lfd/contracts";

import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  authorsKnownAs,
  FixedStaffAuthorDirectory,
} from "../../../../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import {
  OrderDraftAlreadyOpenError,
  UnroutedPlannedColumnNotFoundError,
} from "../../../domain/errors/planned-recovery-errors.js";
import {
  FixedCompanyNames,
  FixedUnroutedColumns,
  InMemoryDraftOpening,
} from "../../__tests__/planned-recovery-doubles.js";
import { DraftUnroutedPlannedColumnCommand } from "../draft-unrouted-planned-column.command.js";
import { DraftUnroutedPlannedColumnHandler } from "../draft-unrouted-planned-column.handler.js";

// Les jours ne sont comparés qu'entre eux, par le double du lecteur.
const NOW = new Date("2026-12-07T09:00:00.000Z");
const COLUMN = {
  columnId: "col_1",
  companyId: "cmp_1",
  buyerUserId: "user_1",
  serviceDay: "2026-12-09",
  lines: [
    { sku: "BAG-1", quantity: 3 },
    { sku: "PAIN-500G", quantity: 500 },
  ],
};

function scene(columns = [COLUMN]) {
  const drafts = new InMemoryDraftOpening();
  const handler = new DraftUnroutedPlannedColumnHandler(
    new FixedUnroutedColumns(columns),
    drafts,
    new FixedCompanyNames(new Map([["cmp_1", "Boulangerie Alpha"]])),
    new FixedStaffAuthorDirectory(
      authorsKnownAs({ firstName: "Léa", lastName: "Martin" }, "staff_lea"),
    ),
    new FixedClock(NOW),
  );
  return { drafts, handler };
}

describe("DraftUnroutedPlannedColumnHandler — reprendre en saisie", () => {
  it("crée le brouillon de la société de la colonne : articles, jour, acheteur et colonne", async () => {
    const { drafts, handler } = scene();

    const drafted = await handler.execute(
      new DraftUnroutedPlannedColumnCommand("col_1", "staff_me"),
    );

    expect(drafted).toEqual({ companyId: "cmp_1" });
    const stored = drafts.drafts.get("cmp_1");
    expect(stored?.savedByStaffId).toBe("staff_me");
    expect(stored?.payload).toEqual(
      orderDraftPayloadSchema.parse({
        buyerUserId: "user_1",
        requestedDeliveryDate: "2026-12-09",
        lines: COLUMN.lines,
        plannedColumnId: "col_1",
      }),
    );
    // Le mode et l'heure restent à choisir avec le client.
    expect(stored?.payload.requestedWindow).toBeNull();
  });

  it("refuse, nommé, quand un collègue a une saisie en cours, et ne l'écrase pas", async () => {
    const { drafts, handler } = scene();
    const colleague = orderDraftPayloadSchema.parse({ note: "appel en cours" });
    drafts.drafts.set("cmp_1", { payload: colleague, savedByStaffId: "staff_lea" });

    const refusal = handler.execute(new DraftUnroutedPlannedColumnCommand("col_1", "staff_me"));

    await expect(refusal).rejects.toBeInstanceOf(OrderDraftAlreadyOpenError);
    await expect(refusal).rejects.toThrow(
      "Une saisie est déjà en cours pour Boulangerie Alpha (enregistrée par Léa Martin). Reprenez-la ou jetez-la avant de reprendre la commande planifiée.",
    );
    expect(drafts.drafts.get("cmp_1")?.payload).toBe(colleague);
  });

  it("un auteur que l'annuaire ne connaît plus n'est pas inventé", async () => {
    const { drafts, handler } = scene();
    drafts.drafts.set("cmp_1", {
      payload: orderDraftPayloadSchema.parse({}),
      savedByStaffId: null,
    });

    await expect(
      handler.execute(new DraftUnroutedPlannedColumnCommand("col_1", "staff_me")),
    ).rejects.toThrow("Une saisie est déjà en cours pour Boulangerie Alpha. Reprenez-la");
  });

  it("une colonne qui n'est plus à reprendre est introuvable, et rien ne s'écrit", async () => {
    const { drafts, handler } = scene([]);

    await expect(
      handler.execute(new DraftUnroutedPlannedColumnCommand("col_1", "staff_me")),
    ).rejects.toBeInstanceOf(UnroutedPlannedColumnNotFoundError);
    expect(drafts.drafts.size).toBe(0);
  });
});
