import { holderEmailOf } from "../holder-email.projection.js";

describe("holderEmailOf", () => {
  it("rend l'adresse du compte `owner`, pas celle que la fiche garde", () => {
    expect(
      holderEmailOf({
        contactEmail: "cuisine@ccas.fr",
        memberships: [{ user: { email: "dumont@ccas.fr" } }],
      }),
    ).toBe("dumont@ccas.fr");
  });

  it("se replie sur la fiche quand la société n'a pas de détenteur rattaché", () => {
    expect(holderEmailOf({ contactEmail: "cuisine@ccas.fr", memberships: [] })).toBe(
      "cuisine@ccas.fr",
    );
  });
});
