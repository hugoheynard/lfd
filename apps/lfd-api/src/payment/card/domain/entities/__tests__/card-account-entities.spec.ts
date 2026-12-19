import { ArchivedEntityNotLinkableError } from "../../errors/card-account-entity-errors.js";
import { PaymentAccount } from "../../value-objects/payment-account.js";
import { CardAccountEntities } from "../card-account-entities.js";

/** Comparées entre elles seulement : aucune n'est confrontée à l'horloge. */
const EARLIER = new Date("2030-01-10T09:00:00.000Z");
const NOW = new Date("2030-01-11T09:00:00.000Z");

const ACCOUNT = PaymentAccount.of("lfc-stripe");
const ARCS = { id: "le-arcs", name: "La Folie Douce Les Arcs", inService: true };
const VAL = { id: "le-val", name: "La Folie Douce Val d'Isère", inService: true };

describe("CardAccountEntities — les sociétés d'un compte", () => {
  it("rattache une société en service, et ne garde à écrire que ce lien neuf", () => {
    const links = CardAccountEntities.restore(ACCOUNT, [
      { legalEntityId: VAL.id, linkedBy: "staff-1", linkedAt: EARLIER },
    ]);

    expect(links.link(ARCS, "staff-2", NOW)).toBe(true);

    expect([...links.legalEntityIds]).toEqual([VAL.id, ARCS.id]);
    expect(links.added).toEqual([{ legalEntityId: ARCS.id, linkedBy: "staff-2", linkedAt: NOW }]);
  });

  it("rattacher deux fois la même société ne change rien", () => {
    const links = CardAccountEntities.restore(ACCOUNT, [
      { legalEntityId: ARCS.id, linkedBy: "staff-1", linkedAt: EARLIER },
    ]);

    expect(links.link(ARCS, "staff-2", NOW)).toBe(false);
    expect(links.added).toEqual([]);
  });

  it("un compte sert plusieurs sociétés", () => {
    const links = CardAccountEntities.restore(ACCOUNT, []);

    links.link(ARCS, "staff-1", NOW);
    links.link(VAL, "staff-1", NOW);

    expect(links.legalEntityIds.size).toBe(2);
  });

  it("refuse une société archivée, en la nommant", () => {
    const links = CardAccountEntities.restore(ACCOUNT, []);
    const archived = { ...ARCS, inService: false };

    expect(() => links.link(archived, "staff-1", NOW)).toThrow(ArchivedEntityNotLinkableError);
    expect(() => links.link(archived, "staff-1", NOW)).toThrow(/La Folie Douce Les Arcs/u);
    expect(links.added).toEqual([]);
  });

  it("une société archivée APRÈS le rattachement y reste, sans erreur", () => {
    const links = CardAccountEntities.restore(ACCOUNT, [
      { legalEntityId: ARCS.id, linkedBy: "staff-1", linkedAt: EARLIER },
    ]);

    expect(links.link({ ...ARCS, inService: false }, "staff-2", NOW)).toBe(false);
  });
});
