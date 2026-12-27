import {
  TicketingKeyAlreadyWaitingError,
  TicketingKeyAlreadyWithdrawnError,
  TicketingKeyNotFoundError,
} from "../key-errors.js";
import { TicketingKeyMaker } from "../ports/ticketing-key-maker.js";
import { TicketingKeyRing } from "../ticketing-key-ring.js";
import type { MadeTicketingKey, TicketingKey, TicketingKeyPurpose } from "../ticketing-key.js";

const HOUR = 60 * 60 * 1000;
// Les dates ne se comparent qu'entre elles : aucune ne passe par l'horloge.
const NOW = new Date("2026-03-20T10:00:00.000Z");
const after = (hours: number) => new Date(NOW.getTime() + hours * HOUR);
const BY = "staff-1";

class Maker extends TicketingKeyMaker {
  made = 0;
  make(purpose: TicketingKeyPurpose): MadeTicketingKey {
    this.made += 1;
    return {
      id: `new${String(this.made)}`,
      secretSealed: "scellé",
      publicSpki: purpose === "ticket_qr" ? "spki" : null,
    };
  }
}

function key(id: string, over: Partial<TicketingKey> = {}): TicketingKey {
  return {
    id,
    condition: "readable",
    signsFrom: after(-24),
    createdAt: after(-24),
    createdBy: null,
    withdrawal: null,
    ...over,
  };
}

const ring = (keys: readonly TicketingKey[], purpose: TicketingKeyPurpose = "ticket_qr") =>
  TicketingKeyRing.rehydrate(purpose, keys);
const ids = (keys: readonly TicketingKey[]) => keys.map(({ id }) => id);

describe("la clé qui signe", () => {
  it("la dernière entrée en service ; celle qui attend bascule à l'heure dite, sans écriture", () => {
    const keys = ring([
      key("k1", { signsFrom: after(-48) }),
      key("k2"),
      key("k3", { signsFrom: after(48) }),
    ]);
    expect(keys.signingKey(NOW)?.id).toBe("k2");
    expect(keys.signingKey(new Date(after(48).getTime() - 1))?.id).toBe("k2");
    expect(keys.signingKey(after(48))?.id).toBe("k3");
  });

  it("une requête arrivée avant la création de la clé signe quand même", () => {
    expect(ring([key("k1", { signsFrom: after(1) })]).signingKey(NOW)?.id).toBe("k1");
  });

  it("jamais une retirée, une illisible ni une incohérente ; à défaut, la plus ancienne qui attend", () => {
    const keys = ring([
      key("k1", { withdrawal: { at: NOW, by: BY } }),
      key("k2", { condition: "unreadable" }),
      key("k3", { condition: "incoherent" }),
      key("k5", { signsFrom: after(48) }),
      key("k4", { signsFrom: after(24) }),
    ]);
    expect(keys.signingKey(NOW)?.id).toBe("k4");
    expect(ring([key("k2", { condition: "unreadable" })]).signingKey(NOW)).toBeNull();
  });
});

describe("l'état d'une clé", () => {
  it("« elle signe » suit la clé qui signe, repli compris ; le reste se lit sur la clé", () => {
    const keys = [
      key("vieille", { signsFrom: after(-48) }),
      key("sert"),
      key("attend", { signsFrom: after(48) }),
      key("illisible", { condition: "unreadable" }),
      key("incoherente", { condition: "incoherent" }),
      key("retiree", { condition: "unreadable", withdrawal: { at: NOW, by: BY } }),
    ];
    const states = (at: Date) => keys.map((one) => ring(keys).stateOf(one, at));
    const rest = ["unreadable", "incoherent", "withdrawn"];
    expect(states(NOW)).toEqual(["recognized", "signing", "waiting", ...rest]);
    expect(states(after(48))).toEqual(["recognized", "recognized", "signing", ...rest]);
    const alone = key("k1", { signsFrom: after(48) });
    expect(ring([alone]).stateOf(alone, NOW)).toBe("signing");
  });
});

describe("les clés qui vérifient", () => {
  it("la porte reçoit l'illisible et celle qui attend ; le dépôt accepte aussi la retirée", () => {
    const keys = ring([
      key("vieille", { signsFrom: after(-48) }),
      key("illisible", { condition: "unreadable" }),
      key("incoherente", { condition: "incoherent" }),
      key("retiree", { withdrawal: { at: NOW, by: BY } }),
      key("attend", { signsFrom: after(48) }),
    ]);
    expect(ids(keys.verifyingKeys())).toEqual(["vieille", "illisible", "attend"]);
    expect(ids(keys.depositKeys())).toEqual(["vieille", "illisible", "retiree", "attend"]);
    expect(ids(keys.openingKeys())).toEqual(["vieille", "attend"]);
    expect(ids(keys.withdrawnKeys())).toEqual(["retiree"]);
    expect(["retiree", "vieille", "inconnue"].map((id) => keys.hasWithdrawn(id))).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe("la première clé", () => {
  it("se crée sur un anneau vide, sans auteur, et sert aussitôt", () => {
    const keys = ring([]);
    expect(keys.createFirst(new Maker(), NOW)).toBe(true);
    expect(keys.signingKey(NOW)).toMatchObject({ id: "new1", createdBy: null, signsFrom: NOW });
    expect(keys.toInsert()).toHaveLength(1);
  });

  it.each([
    ["illisible", key("k1", { condition: "unreadable" })],
    ["retirée", key("k1", { withdrawal: { at: NOW, by: BY } })],
  ])("ne se crée pas à côté d'une ligne %s", (_case, kept) => {
    const maker = new Maker();
    const keys = ring([kept]);
    expect(keys.createFirst(maker, NOW)).toBe(false);
    expect(maker.made).toBe(0);
    expect(keys.toInsert()).toEqual([]);
  });
});

describe("changer la clé", () => {
  it("celle du QR attend 48 heures ; l'ancienne signe d'ici là, et vérifie après", () => {
    const keys = ring([key("k1")]);
    keys.rotate(new Maker(), { at: NOW, by: BY });
    expect(keys.signingKey(NOW)?.id).toBe("k1");
    expect(keys.signingKey(after(48))).toMatchObject({ id: "new1", createdBy: BY });
    expect(ids(keys.verifyingKeys())).toEqual(["k1", "new1"]);
  });

  it("celle des liens sert aussitôt, et l'ancienne ouvre toujours", () => {
    const keys = ring([key("k1")], "access_link");
    keys.rotate(new Maker(), { at: NOW, by: BY });
    expect(keys.signingKey(NOW)?.id).toBe("new1");
    expect(ids(keys.openingKeys())).toEqual(["k1", "new1"]);
  });

  it("une seule attend à la fois : le refus dit sa date, à l'heure de Paris", () => {
    const keys = ring([key("k1"), key("k2", { signsFrom: after(1) })]);
    const again = () => keys.rotate(new Maker(), { at: NOW, by: BY });
    expect(again).toThrow(TicketingKeyAlreadyWaitingError);
    expect(again).toThrow(/20 mars 2026.*12:00/u);
    expect(keys.toInsert()).toEqual([]);
  });

  it("la précédente retirée, celle qui attendait signe déjà : elle n'empêche pas de changer", () => {
    const keys = ring([
      key("volee", { withdrawal: { at: NOW, by: BY } }),
      key("relais", { signsFrom: after(24) }),
    ]);
    expect(keys.rotate(new Maker(), { at: NOW, by: BY }).id).toBe("new1");
    expect(keys.signingKey(NOW)?.id).toBe("relais");
  });

  it("aucune lisible : la neuve du QR sert aussitôt, même si une illisible attendait", () => {
    const keys = ring([key("k1", { condition: "unreadable", signsFrom: after(24) })]);
    keys.rotate(new Maker(), { at: NOW, by: BY });
    expect(keys.signingKey(NOW)?.id).toBe("new1");
  });
});

describe("retirer une clé", () => {
  it("celle qui signe, une autre lisible restant : rien ne se crée, l'autre signe", () => {
    const maker = new Maker();
    const keys = ring([key("k1"), key("k2", { signsFrom: after(24) })]);
    keys.withdraw("k1", maker, { at: NOW, by: BY });
    expect(maker.made).toBe(0);
    expect(keys.signingKey(NOW)?.id).toBe("k2");
    expect(keys.toWithdraw()).toMatchObject([{ id: "k1", withdrawal: { at: NOW, by: BY } }]);
  });

  it("la dernière lisible : une neuve signe aussitôt, l'illisible ne compte pas", () => {
    const keys = ring([key("k1"), key("k0", { condition: "unreadable" })]);
    keys.withdraw("k1", new Maker(), { at: NOW, by: BY });
    expect(keys.signingKey(NOW)).toMatchObject({ id: "new1", createdBy: BY, signsFrom: NOW });
  });

  it("une clé retirée ne revient pas, et une inconnue se dit", () => {
    const keys = ring([key("k1", { withdrawal: { at: NOW, by: BY } }), key("k2")]);
    const gesture = { at: NOW, by: BY };
    expect(() => keys.withdraw("k1", new Maker(), gesture)).toThrow(
      TicketingKeyAlreadyWithdrawnError,
    );
    expect(() => keys.withdraw("k9", new Maker(), gesture)).toThrow(TicketingKeyNotFoundError);
    expect(keys.toWithdraw()).toEqual([]);
  });
});
