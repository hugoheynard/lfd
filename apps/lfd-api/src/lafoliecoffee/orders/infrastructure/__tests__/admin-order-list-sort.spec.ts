import { idsByCustomer } from "../admin-order-list-sort.js";

const person = { email: "x@exemple.fr", firstName: "", lastName: "" };

function row(
  id: string,
  at: number,
  company: { raisonSociale: string; enseigne: string } | null,
  placedBy = person,
) {
  return { id, createdAt: new Date(at), company, placedBy };
}

describe("idsByCustomer", () => {
  const rows = [
    row("a", 1, { raisonSociale: "Zèbre SAS", enseigne: "Atelier" }),
    row("b", 2, null, { email: "e@x.fr", firstName: "Émile", lastName: "Durand" }),
    row("c", 3, { raisonSociale: "boulangerie Nord", enseigne: "" }),
    row("d", 4, { raisonSociale: "Zèbre SAS", enseigne: "Atelier" }),
  ];

  it("range par le nom affiché, sans casse ni accent, la plus récente d'un client d'abord", () => {
    // Atelier (enseigne) < boulangerie Nord (raison sociale) < Émile Durand (la personne).
    expect(idsByCustomer(rows, "customer_asc")).toEqual(["d", "a", "c", "b"]);
  });

  it("à l'envers, les commandes d'un même client restent de la plus récente à la plus ancienne", () => {
    expect(idsByCustomer(rows, "customer_desc")).toEqual(["b", "c", "d", "a"]);
  });
});
