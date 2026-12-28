import { LATER } from "../../../../event/domain/entities/__tests__/event-fixtures.js";
import {
  PurchaseOrderAddressErasedError,
  PurchaseOrderIncompleteLinesError,
  PurchaseOrderNotFoundError,
  PurchaseOrderOrganizerMissingError,
  PurchaseOrderOutdatedError,
  PurchaseOrderReplacedError,
  PurchaseOrderTimeMissingError,
  PurchaseOrderUnchangedError,
  PurchaseOrderWithoutLinesError,
} from "../../errors/purchase-order-errors.js";
import { PurchaseOrderFile, type PurchaseOrderIssue } from "../purchase-order-file.js";
import { GESTURE, heldLine, issuing, source } from "./purchase-order-fixtures.js";

const NEXT = { by: "staff_2", at: LATER };
const MORE = source({ lines: [heldLine({ quantity: 80 })] });

const ERASED = { method: "delivery", address: null, erasedAt: LATER } as const;

const emptyFile = () => PurchaseOrderFile.rehydrate("o1", "cuisine", []);

function issuedFile(): PurchaseOrderFile {
  const file = emptyFile();
  file.issue(issuing(), GESTURE);
  return file;
}

/** Relit le dossier comme la base le rendrait. */
function reloaded(file: PurchaseOrderFile, ...extra: PurchaseOrderFile[]): PurchaseOrderFile {
  const states = new Map(
    [file, ...extra]
      .flatMap((each) => [...each.closed, ...(each.issued === null ? [] : [each.issued])])
      .map(({ snapshot }) => [snapshot.id, snapshot]),
  );
  return PurchaseOrderFile.rehydrate("o1", "cuisine", [...states.values()]);
}

describe("émettre", () => {
  it("fige la première version, sans personne dans le contenu", () => {
    const issued = issuedFile().issued?.snapshot;
    expect(issued).toMatchObject({
      number: "BC-2026-0001",
      version: 1,
      status: "issued",
      issuedBy: "staff_1",
      content: { eventName: "Réveillon", time: "17:30", lines: [{ lineId: "l1", quantity: 4 }] },
      recipient: { kind: "known", name: "Mme Roy" },
    });
    expect(JSON.stringify(issued?.content)).not.toMatch(/Roy|06 01|Pistes/u);
  });

  it("n'emporte que les lignes du fournisseur", () => {
    const file = emptyFile();
    const theirs = heldLine({ id: "l2", label: "Pain", supplierId: "atelier", incomplete: true });
    const nobody = heldLine({ id: "l3", label: "Service", supplierId: null });
    file.issue(issuing({ source: source({ lines: [theirs, heldLine(), nobody] }) }), GESTURE);
    expect(file.issued?.snapshot.content.lines.map(({ label }) => label)).toEqual(["Mini pizzas"]);
  });

  it("une version de plus referme la précédente et garde le numéro", () => {
    const file = reloaded(issuedFile());
    file.issue(issuing({ id: "bon_2", newNumber: "BC-2026-0002", source: MORE }), NEXT);
    expect(file.closed.map(({ snapshot }) => snapshot)).toMatchObject([
      { id: "bon_1", status: "replaced", closedBy: "staff_2", closedAt: LATER },
    ]);
    expect(file.issued?.snapshot).toMatchObject({ number: "BC-2026-0001", version: 2 });
  });

  it("🔴 après une annulation, repart sur le même numéro sans toucher à l'annulé", () => {
    const cancelled = reloaded(issuedFile());
    cancelled.cancel("bon_1", GESTURE);
    const file = reloaded(cancelled);
    file.issue(issuing({ id: "bon_2", newNumber: "BC-2026-0002" }), NEXT);
    expect(file.closed).toEqual([]);
    expect(file.issued?.snapshot).toMatchObject({ number: "BC-2026-0001", version: 2 });
  });

  it.each<[string, Partial<PurchaseOrderIssue>, new (...args: never[]) => Error]>([
    ["des lignes modifiées depuis", { linesRevision: 2 }, PurchaseOrderOutdatedError],
    ["aucune ligne à lui", { source: source({ lines: [] }) }, PurchaseOrderWithoutLinesError],
    [
      "une heure absente",
      { source: source({ order: { ...source().order, time: null } }) },
      PurchaseOrderTimeMissingError,
    ],
    [
      "aucun organisateur",
      { source: source({ organizerName: null }) },
      PurchaseOrderOrganizerMissingError,
    ],
    [
      "une adresse effacée",
      { source: source({ order: { ...source().order, fulfillment: ERASED } }) },
      PurchaseOrderAddressErasedError,
    ],
  ])("refuse %s", (_case, over, refusal) => {
    const file = emptyFile();
    expect(() => {
      file.issue(issuing(over), GESTURE);
    }).toThrow(refusal);
    expect(file.issued).toBeNull();
  });

  it("nomme les lignes à compléter", () => {
    const lines = [heldLine({ incomplete: true }), heldLine({ id: "l2", label: "Boules" })];
    const issue = () => {
      emptyFile().issue(issuing({ source: source({ lines }) }), GESTURE);
    };
    expect(issue).toThrow(PurchaseOrderIncompleteLinesError);
    expect(issue).toThrow(/« Mini pizzas »/u);
    expect(issue).not.toThrow(/Boules/u);
  });

  it("🔴 un bon d'avant l'organisateur demande une version de plus dès qu'il y en a un", () => {
    const state = issuedFile().issued?.snapshot;
    if (state === undefined) {
      throw new Error("un bon attendu");
    }
    const former = { ...state, content: { ...state.content, organizerName: null } };
    const file = PurchaseOrderFile.rehydrate("o1", "cuisine", [former]);
    file.issue(issuing({ id: "bon_2" }), NEXT);
    expect(file.issued?.snapshot).toMatchObject({
      version: 2,
      content: { organizerName: "Restaurant" },
    });
  });

  it("l'organisateur peut être le fournisseur du bon", () => {
    const file = emptyFile();
    file.issue(issuing({ source: source({ organizerName: "Cuisine" }) }), GESTURE);
    expect(file.issued?.snapshot.content).toMatchObject({
      organizerName: "Cuisine",
      supplierName: "Cuisine",
    });
  });

  it("refuse une version identique, sans refermer celle en vigueur", () => {
    const file = reloaded(issuedFile());
    expect(() => {
      file.issue(issuing({ id: "bon_2" }), NEXT);
    }).toThrow(PurchaseOrderUnchangedError);
    expect(file.inForce?.snapshot.id).toBe("bon_1");
  });
});

describe("annuler", () => {
  it("garde le premier instant quand il est rejoué", () => {
    const file = reloaded(issuedFile());
    file.cancel("bon_1", GESTURE);
    const again = reloaded(file);
    again.cancel("bon_1", NEXT);
    expect(again.closed).toEqual([]);
    expect(file.closed[0]?.snapshot).toMatchObject({ status: "cancelled", closedAt: GESTURE.at });
  });

  it("refuse un bon remplacé, et un bon d'ailleurs", () => {
    const file = reloaded(issuedFile());
    file.issue(issuing({ id: "bon_2", source: MORE }), NEXT);
    expect(() => {
      file.cancel("bon_1", NEXT);
    }).toThrow(PurchaseOrderReplacedError);
    expect(() => {
      file.cancel("ailleurs", NEXT);
    }).toThrow(PurchaseOrderNotFoundError);
  });
});
