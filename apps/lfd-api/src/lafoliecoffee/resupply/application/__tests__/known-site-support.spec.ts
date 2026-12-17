import { ResupplySiteUnknownError } from "../../domain/resupply-site-errors.js";
import { requireKnownSite } from "../known-site-support.js";
import { SiteLabels } from "./site-resupply-doubles.js";

describe("requireKnownSite", () => {
  const labels = new SiteLabels(new Map([["village", "Village"]]));

  it("laisse passer un point connu, archivé compris : il garde son nom", async () => {
    await expect(requireKnownSite(labels, "village")).resolves.toBeUndefined();
  });

  it("refuse un identifiant qu'aucun point ne porte", async () => {
    await expect(requireKnownSite(labels, "inconnu")).rejects.toThrow(ResupplySiteUnknownError);
  });
});
