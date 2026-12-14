import { RecordingJournal } from "../../../../platform/journal/__tests__/recording-journal.js";
import type { JournalFact } from "../../../../platform/journal/journal-fact.js";
import { CATALOGUE_DURABLE_FACTS } from "../catalogue-facts.js";
import { recordingAnnouncer } from "./recording-durable.js";

const published: JournalFact = {
  type: "folie_shop_product.published",
  subjectType: "folie_shop_product",
  subjectId: "prod-1",
  payload: {
    subjectLabel: "T-shirt Folie",
    categoryId: "cat-tees",
    slug: "t-shirt-folie",
    category: "T-shirts",
    count: 1,
    skus: ["FS-ABCDEF-M-01"],
  },
};

const renamed: JournalFact = {
  type: "folie_shop_product.renamed",
  subjectType: "folie_shop_product",
  subjectId: "prod-1",
  payload: {
    subjectLabel: "T-shirt Folie",
    categoryId: "cat-tees",
    from: "T-shirt",
    to: "T-shirt Folie",
  },
};

describe("CatalogueAnnouncer — les faits durables du catalogue", () => {
  it("écrit au journal TOUS les faits, et dans la boîte d'envoi les seuls faits durables", async () => {
    const { durable, announcer } = recordingAnnouncer();
    const journal = new RecordingJournal();

    await announcer.alongside(journal).appendAll([renamed, published]);

    expect(journal.types()).toEqual([renamed.type, published.type]);
    expect(durable.facts).toEqual([
      {
        type: CATALOGUE_DURABLE_FACTS.productPublished,
        key: "folie_shop_product.published:prod-1:fact_000001",
        payload: { subjectId: "prod-1", ...published.payload },
      },
    ]);
  });

  it("donne à deux faits semblables deux clés : ce sont deux faits, pas un rejeu", async () => {
    const { durable, announcer } = recordingAnnouncer();
    const journal = announcer.alongside(new RecordingJournal());

    await journal.append(published);
    await journal.append(published);

    expect(new Set(durable.facts.map((fact) => fact.key)).size).toBe(2);
  });

  it("n'annonce rien quand le journal refuse : le geste s'annule avec lui", async () => {
    const { durable, announcer } = recordingAnnouncer();
    const journal = announcer.alongside(new RecordingJournal(new Error("journal en panne")));

    await expect(journal.append(published)).rejects.toThrow("journal en panne");

    expect(durable.facts).toEqual([]);
  });
});
