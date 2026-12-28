import {
  ArchivedCompanyNotGrantableError,
  SuspendedManagerError,
} from "../../errors/company-access-errors.js";
import { CompanyAccess } from "../company-access.js";

const ARCS = { id: "le-arcs", name: "La Folie Douce Les Arcs", inService: true };
const VAL = { id: "le-val", name: "La Folie Douce Val d'Isère", inService: true };
const MARIE = { name: "Marie Blanc", active: true };

describe("CompanyAccess", () => {
  it("sans accès posé, le périmètre est vide", () => {
    const scope = CompanyAccess.restore("marie", []).scope();

    expect(scope.legalEntityIds).toEqual([]);
    expect(scope.includes(ARCS.id)).toBe(false);
  });

  it("ouvre une société, et elle seule", () => {
    const access = CompanyAccess.restore("marie", []);

    expect(access.grant(ARCS, MARIE)).toBe(true);
    expect(access.scope().includes(ARCS.id)).toBe(true);
    expect(access.scope().includes(VAL.id)).toBe(false);
  });

  it("ouvrir une société déjà ouverte ne change rien, même archivée ou fiche suspendue", () => {
    const access = CompanyAccess.restore("marie", [ARCS.id]);

    expect(access.grant({ ...ARCS, inService: false }, { ...MARIE, active: false })).toBe(false);
    expect([...access.companyIds]).toEqual([ARCS.id]);
  });

  it("refuse une société archivée et une personne suspendue, en les nommant", () => {
    const access = CompanyAccess.restore("marie", []);

    expect(() => access.grant({ ...ARCS, inService: false }, MARIE)).toThrow(
      ArchivedCompanyNotGrantableError,
    );
    expect(() => access.grant({ ...ARCS, inService: false }, MARIE)).toThrow(ARCS.name);
    expect(() => access.grant(ARCS, { ...MARIE, active: false })).toThrow(SuspendedManagerError);
    expect([...access.companyIds]).toEqual([]);
  });

  it("retire une société ; retirer ce qu'on n'a pas ne change rien", () => {
    const access = CompanyAccess.restore("marie", [ARCS.id, VAL.id]);

    expect(access.revoke(ARCS.id)).toBe(true);
    expect(access.revoke(ARCS.id)).toBe(false);
    expect([...access.companyIds]).toEqual([VAL.id]);
  });

  it("un périmètre déjà rendu ne suit pas l'accès qui change ensuite", () => {
    const access = CompanyAccess.restore("marie", [ARCS.id]);
    const scope = access.scope();

    access.grant(VAL, MARIE);

    expect(scope.includes(VAL.id)).toBe(false);
  });
});
