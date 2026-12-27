import {
  SeparateInvoiceChoiceInHouseError,
  SeparateInvoiceChoicePaidByPrincipalError,
} from "../../errors/separate-invoice-choice-errors.js";
import {
  SeparateInvoiceChoice,
  type SeparateInvoiceChoiceState,
} from "../separate-invoice-choice.js";

/** L'instant n'est comparé qu'à lui-même. */
const NOW = new Date(0);
const CAMILLE = { staffUserId: "staff_1", name: "Camille", role: "commercial" };
const PRINCIPAL = { id: "co_groupe", name: "Groupe des Chalets" };

function choice(over: Partial<SeparateInvoiceChoiceState> = {}): SeparateInvoiceChoice {
  return SeparateInvoiceChoice.of({
    company: { id: "co_1", name: "Chalet A" },
    enabled: false,
    payer: null,
    inHouse: false,
    ...over,
  });
}

describe("SeparateInvoiceChoice", () => {
  it("s'ouvre sur une société qui paie ses factures, signé et daté", () => {
    const opened = choice();

    expect(opened.set(true, NOW, CAMILLE)).toBe(true);
    expect(opened.change).toEqual({ enabled: true, recordedAt: NOW, recordedBy: CAMILLE });
  });

  it("refuse de s'ouvrir sur un site payé par son principal, et le nomme", () => {
    const site = choice({ payer: PRINCIPAL });

    expect(() => site.set(true, NOW, CAMILLE)).toThrow(SeparateInvoiceChoicePaidByPrincipalError);
    expect(() => site.set(true, NOW, CAMILLE)).toThrow(/Groupe des Chalets/u);
    expect(site.change).toBeNull();
  });

  it("se ferme toujours, même sur un site rattaché depuis", () => {
    const site = choice({ enabled: true, payer: PRINCIPAL });

    expect(site.set(false, NOW, CAMILLE)).toBe(true);
    expect(site.change?.enabled).toBe(false);
  });

  it("une ligne ouverte avant le rattachement ne se rouvre pas : refus, pas un silence", () => {
    const site = choice({ enabled: true, payer: PRINCIPAL });

    expect(() => site.set(true, NOW, CAMILLE)).toThrow(SeparateInvoiceChoicePaidByPrincipalError);
  });

  it("refuse de s'ouvrir sur un de nos restaurants, et le nomme", () => {
    const ours = choice({ inHouse: true });

    expect(() => ours.set(true, NOW, CAMILLE)).toThrow(SeparateInvoiceChoiceInHouseError);
    expect(() => ours.set(true, NOW, CAMILLE)).toThrow(/Chalet A est un de nos restaurants/u);
    expect(ours.change).toBeNull();
  });

  it("resté ouvert sur un de nos restaurants, il se ferme", () => {
    const ours = choice({ enabled: true, inHouse: true });

    expect(ours.set(false, NOW, CAMILLE)).toBe(true);
  });

  it.each([true, false])("déjà à %s : rien à écrire", (enabled) => {
    const same = choice({ enabled });

    expect(same.set(enabled, NOW, CAMILLE)).toBe(false);
    expect(same.change).toBeNull();
  });
});
