import {
  CounterParticularConnectableError,
  CounterParticularEmailTakenError,
  CounterParticularHasEmailError,
  CounterParticularIsMemberError,
} from "../../errors/particular-errors.js";
import { EmailAddress } from "../../value-objects/email-address.js";
import { CounterParticularFile } from "../counter-particular-file.js";

const ADDRESS = EmailAddress.create("Jean@Gmail.com");

function file(overrides: Partial<Parameters<typeof CounterParticularFile.rehydrate>[0]> = {}) {
  return CounterParticularFile.rehydrate({
    id: "u1",
    email: null,
    connectable: false,
    member: false,
    ...overrides,
  });
}

describe("ajouter l'adresse d'une fiche particulier", () => {
  it("pose l'adresse sur une fiche sans adresse, sans connexion, hors société", () => {
    const sheet = file();
    sheet.addEmail(ADDRESS, null);
    expect(sheet.email?.value).toBe("jean@gmail.com");
  });

  it("refuse une adresse déjà portée par une autre fiche, en la nommant", () => {
    const sheet = file();
    expect(() => sheet.addEmail(ADDRESS, { id: "u2", firstName: "Paul" })).toThrow(
      CounterParticularEmailTakenError,
    );
    expect(sheet.email).toBeNull();
  });

  it("refuse de remplacer une adresse déjà posée", () => {
    expect(() => file({ email: EmailAddress.create("a@b.fr") }).addEmail(ADDRESS, null)).toThrow(
      CounterParticularHasEmailError,
    );
  });

  it("refuse une personne qui se connecte", () => {
    expect(() => file({ connectable: true }).addEmail(ADDRESS, null)).toThrow(
      CounterParticularConnectableError,
    );
  });

  it("refuse une personne rattachée à une société", () => {
    expect(() => file({ member: true }).addEmail(ADDRESS, null)).toThrow(
      CounterParticularIsMemberError,
    );
  });
});
