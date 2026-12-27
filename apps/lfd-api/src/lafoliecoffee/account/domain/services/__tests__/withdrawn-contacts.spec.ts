import { withoutWithdrawnContacts } from "../withdrawn-contacts.js";

const contacted = (id: string) => ({ id, type: "company.contacted", payload: {} });
const withdrawn = (id: string, payload: unknown) => ({
  id,
  type: "company.contact_withdrawn",
  payload,
});

describe("withoutWithdrawnContacts", () => {
  it("écarte le contact annulé et son annulation, garde les autres faits", () => {
    const other = { id: "f3", type: "order.placed", payload: null };
    const rows = [
      contacted("f1"),
      contacted("f2"),
      other,
      withdrawn("f4", { notedContactId: "f1" }),
    ];
    expect(withoutWithdrawnContacts(rows).map((row) => row.id)).toEqual(["f2", "f3"]);
  });

  it("n'écarte aucun contact pour une annulation illisible", () => {
    const rows = [contacted("f1"), withdrawn("f2", null), withdrawn("f3", {})];
    expect(withoutWithdrawnContacts(rows).map((row) => row.id)).toEqual(["f1"]);
  });
});
