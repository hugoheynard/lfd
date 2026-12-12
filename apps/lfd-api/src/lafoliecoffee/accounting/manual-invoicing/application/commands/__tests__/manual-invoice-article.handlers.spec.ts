import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import { ManualInvoiceActivityNotFoundError } from "../../../domain/errors/manual-invoice-issuance-errors.js";
import {
  ManualInvoiceArticleArchivedError,
  ManualInvoiceArticleNotArchivedError,
  ManualInvoiceArticleNotFoundError,
} from "../../../domain/errors/manual-invoicing-reference-errors.js";
import { ArchiveManualInvoiceArticleCommand } from "../archive-manual-invoice-article.command.js";
import { ArchiveManualInvoiceArticleHandler } from "../archive-manual-invoice-article.handler.js";
import { CreateManualInvoiceArticleCommand } from "../create-manual-invoice-article.command.js";
import { CreateManualInvoiceArticleHandler } from "../create-manual-invoice-article.handler.js";
import { RestoreManualInvoiceArticleCommand } from "../restore-manual-invoice-article.command.js";
import { RestoreManualInvoiceArticleHandler } from "../restore-manual-invoice-article.handler.js";
import { ReviseManualInvoiceArticleCommand } from "../revise-manual-invoice-article.command.js";
import { ReviseManualInvoiceArticleHandler } from "../revise-manual-invoice-article.handler.js";
import { referenceWorld } from "./manual-invoicing-reference-doubles.js";

const BODY = {
  label: "Coffret",
  unitCode: "H87" as const,
  defaultUnitPriceMillicents: 2_000_000,
  vatRatePercent: 5.5,
  activityId: BTOB_SALES_ACTIVITY_ID,
};

function handlers() {
  const w = referenceWorld();
  return {
    w,
    create: new CreateManualInvoiceArticleHandler(
      w.articles,
      w.activitiesReading,
      w.events,
      w.uow,
      w.intents,
      w.clock,
      w.ids,
    ),
    revise: new ReviseManualInvoiceArticleHandler(
      w.articles,
      w.activitiesReading,
      w.events,
      w.uow,
      w.intents,
      w.clock,
    ),
    archive: new ArchiveManualInvoiceArticleHandler(
      w.articles,
      w.events,
      w.uow,
      w.intents,
      w.clock,
    ),
    restore: new RestoreManualInvoiceArticleHandler(
      w.articles,
      w.events,
      w.uow,
      w.intents,
      w.clock,
    ),
  };
}

describe("les gestes sur un article de la facture libre", () => {
  it("crée, modifie (le code reste), archive puis restaure, chaque geste au journal", async () => {
    const { w, create, revise, archive, restore } = handlers();

    const id = await create.execute(
      new CreateManualInvoiceArticleCommand({ code: "coffret", ...BODY }, "staff_1", "i-1"),
    );
    await revise.execute(
      new ReviseManualInvoiceArticleCommand(
        id,
        { ...BODY, label: "Coffret garni" },
        "staff_1",
        "i-2",
      ),
    );
    await archive.execute(new ArchiveManualInvoiceArticleCommand(id, "staff_1", "i-3"));
    await restore.execute(new RestoreManualInvoiceArticleCommand(id, "staff_1", "i-4"));

    expect(w.articles.saved.get(id)?.toState()).toMatchObject({
      code: "COFFRET",
      label: "Coffret garni",
      archivedAt: null,
    });
    expect(w.events.factTypes()).toEqual([
      "manual_invoice_article.created",
      "manual_invoice_article.revised",
      "manual_invoice_article.archived",
      "manual_invoice_article.restored",
    ]);
  });

  it("refuse un article dans une activité inconnue, sans rien créer", async () => {
    const { w, create } = handlers();

    await expect(
      create.execute(
        new CreateManualInvoiceArticleCommand(
          { code: "X", ...BODY, activityId: "inconnue" },
          "staff_1",
          "i-1",
        ),
      ),
    ).rejects.toThrow(ManualInvoiceActivityNotFoundError);
    expect(w.articles.saved.size).toBe(0);
  });

  it("refuse de modifier un article archivé, et de restaurer un article proposé", async () => {
    const { create, revise, archive, restore } = handlers();
    const id = await create.execute(
      new CreateManualInvoiceArticleCommand({ code: "X", ...BODY }, "staff_1", "i-1"),
    );

    await expect(
      restore.execute(new RestoreManualInvoiceArticleCommand(id, "staff_1", "i-2")),
    ).rejects.toThrow(ManualInvoiceArticleNotArchivedError);
    await archive.execute(new ArchiveManualInvoiceArticleCommand(id, "staff_1", "i-3"));
    await expect(
      revise.execute(new ReviseManualInvoiceArticleCommand(id, BODY, "staff_1", "i-4")),
    ).rejects.toThrow(ManualInvoiceArticleArchivedError);
  });

  it("refuse un article inconnu", async () => {
    const { archive } = handlers();

    await expect(
      archive.execute(new ArchiveManualInvoiceArticleCommand("inconnu", "staff_1", "i-1")),
    ).rejects.toThrow(ManualInvoiceArticleNotFoundError);
  });
});
