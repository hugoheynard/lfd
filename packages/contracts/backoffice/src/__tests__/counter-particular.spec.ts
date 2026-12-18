import {
  counterParticularCardSchema,
  counterParticularCreatePayloadSchema,
  counterParticularSearchQuerySchema,
} from "../counter-particular.js";

describe("contrat de la saisie particulier au comptoir", () => {
  it("accepte une recherche et refuse une chaîne démesurée", () => {
    expect(counterParticularSearchQuerySchema.safeParse({ q: "06 12" }).success).toBe(true);
    expect(counterParticularSearchQuerySchema.safeParse({ q: "x".repeat(121) }).success).toBe(
      false,
    );
  });

  it("exige le prénom et le téléphone de la création", () => {
    expect(
      counterParticularCreatePayloadSchema.safeParse({ firstName: "Jean", email: "j@x.fr" })
        .success,
    ).toBe(false);
  });

  it("admet une création sans adresse ni nom de famille", () => {
    expect(
      counterParticularCreatePayloadSchema.safeParse({ firstName: "Jean", phone: "0612345678" })
        .success,
    ).toBe(true);
  });

  it("porte l'indicateur de compte connectable sur la carte", () => {
    const parsed = counterParticularCardSchema.safeParse({
      id: "u1",
      firstName: "Jean",
      lastName: "",
      maskedEmail: "j***@x.fr",
      maskedPhone: "06 •• •• •• 12",
    });
    expect(parsed.success).toBe(false);
  });

  it("porte le compte des commandes non retirées, entier et jamais négatif", () => {
    const card = {
      id: "u1",
      firstName: "Jean",
      lastName: "",
      maskedEmail: "j***@x.fr",
      maskedPhone: "06 •• •• •• 12",
      connectable: false,
    };
    expect(counterParticularCardSchema.safeParse({ ...card, noShowCount: 2 }).success).toBe(true);
    expect(counterParticularCardSchema.safeParse({ ...card, noShowCount: -1 }).success).toBe(false);
    expect(counterParticularCardSchema.safeParse(card).success).toBe(false);
  });
});
