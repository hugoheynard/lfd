import { requireKnownClient, UnknownClientError } from "../known-client.js";
import { KnownCompanies } from "./known-companies.js";

describe("requireKnownClient", () => {
  it("laisse passer un client qui existe", async () => {
    await expect(requireKnownClient(new KnownCompanies("c1"), "c1")).resolves.toBeUndefined();
  });

  it("refuse un identifiant qu'aucun client ne porte, en le nommant", async () => {
    const refused = requireKnownClient(new KnownCompanies("c1"), "c2");

    await expect(refused).rejects.toThrow(UnknownClientError);
    await expect(refused).rejects.toThrow("Client « c2 » introuvable");
  });
});
