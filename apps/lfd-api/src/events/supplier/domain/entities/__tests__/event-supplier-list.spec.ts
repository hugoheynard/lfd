import {
  EventSupplierAccountNotAllowedError,
  EventSupplierArchivedError,
  EventSupplierNameTakenError,
  EventSupplierNotFoundError,
  EventWorkshopTakenError,
  InvalidEventSupplierNameError,
} from "../../errors/event-supplier-errors.js";
import { EventSupplierAccount } from "../../value-objects/event-supplier-account.js";
import type { EventSupplierState } from "../event-supplier.js";
import { EventSupplierList } from "../event-supplier-list.js";

/** Comparés à eux-mêmes seulement, jamais à l'horloge. */
const AT = new Date(Date.UTC(2026, 11, 28, 9));
const LATER = new Date(AT.getTime() + 60_000);
const GESTURE = { by: "staff_2", at: LATER };

const ACCOUNT = EventSupplierAccount.rehydrate({
  companyId: "c_1",
  companyName: "Maison événements",
  buyerUserId: "u_1",
  buyerName: "Camille Durand",
});

function supplier(id: string, name: string, over: Partial<EventSupplierState> = {}) {
  const state: EventSupplierState = {
    id,
    name,
    kind: "external",
    account: null,
    createdBy: "staff_1",
    createdAt: AT,
    updatedBy: "staff_1",
    updatedAt: AT,
    archivedAt: null,
    ...over,
  };
  return state;
}

const list = (...states: readonly EventSupplierState[]) => EventSupplierList.rehydrate(states);
const WORKSHOP = supplier("w1", "LFC", { kind: "workshop" });
const OLD_WORKSHOP = supplier("w0", "Ancien labo", { kind: "workshop", archivedAt: AT });

describe("EventSupplierList", () => {
  it("ajoute un fournisseur rogné, et n'écrit que lui", () => {
    const suppliers = list(WORKSHOP);
    suppliers.add("s1", "external", { name: " Cuisine ", account: null }, GESTURE);
    expect(suppliers.touched.map(({ snapshot }) => snapshot)).toEqual([
      supplier("s1", "Cuisine", {
        createdBy: "staff_2",
        createdAt: LATER,
        updatedBy: "staff_2",
        updatedAt: LATER,
      }),
    ]);
  });

  it("🔴 refuse un nom déjà pris, archivés compris, en disant de le rétablir", () => {
    const suppliers = list(
      supplier("s1", "Cuisine"),
      supplier("s2", "Traiteur", { archivedAt: AT }),
    );
    const add = (name: string) => () =>
      suppliers.add("s3", "external", { name, account: null }, GESTURE);
    expect(add(" CUISINE")).toThrow(EventSupplierNameTakenError);
    expect(add("traiteur")).toThrow(/rétablissez-le/u);
    expect(add("  ")).toThrow(InvalidEventSupplierNameError);
    expect(add("a".repeat(121))).toThrow(InvalidEventSupplierNameError);
    expect(suppliers.touched).toEqual([]);
  });

  it("🔴 un seul atelier en vigueur, à la création comme au rétablissement", () => {
    const suppliers = list(WORKSHOP, OLD_WORKSHOP);
    expect(() =>
      suppliers.add("w2", "workshop", { name: "Labo 2", account: null }, GESTURE),
    ).toThrow(EventWorkshopTakenError);
    expect(() => suppliers.restore("w0", GESTURE)).toThrow(EventWorkshopTakenError);

    suppliers.archive("w1", GESTURE);
    suppliers.restore("w0", GESTURE);
    expect(suppliers.touched.map(({ id, isArchived }) => [id, isArchived])).toEqual([
      ["w1", true],
      ["w0", false],
    ]);
  });

  it("modifie le nom et le compte de l'atelier ; changer sa seule casse passe", () => {
    const suppliers = list(WORKSHOP);
    suppliers.revise("w1", { name: "lfc", account: ACCOUNT }, GESTURE);
    expect(suppliers.touched[0]?.snapshot).toMatchObject({
      name: "lfc",
      kind: "workshop",
      account: { companyName: "Maison événements", buyerName: "Camille Durand" },
      updatedBy: "staff_2",
    });
  });

  it("refuse un compte hors de l'atelier, et de modifier un archivé", () => {
    const suppliers = list(supplier("s1", "Cuisine"), OLD_WORKSHOP);
    expect(() => suppliers.revise("s1", { name: "Cuisine", account: ACCOUNT }, GESTURE)).toThrow(
      EventSupplierAccountNotAllowedError,
    );
    expect(() =>
      suppliers.add("s2", "external", { name: "Traiteur", account: ACCOUNT }, GESTURE),
    ).toThrow(EventSupplierAccountNotAllowedError);
    expect(() => suppliers.revise("w0", { name: "Labo", account: null }, GESTURE)).toThrow(
      EventSupplierArchivedError,
    );
    expect(suppliers.touched).toEqual([]);
  });

  it("archiver un archivé ou rétablir un en vigueur n'écrit rien", () => {
    const suppliers = list(WORKSHOP, OLD_WORKSHOP);
    suppliers.archive("w0", GESTURE);
    suppliers.restore("w1", GESTURE);
    expect(suppliers.touched).toEqual([]);
    expect(() => suppliers.archive("absent", GESTURE)).toThrow(EventSupplierNotFoundError);
  });
});
