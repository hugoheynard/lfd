import { companyDisplayName } from "@lfd/contracts";

/** Une société, réduite à ses noms. */
interface NamedCompany {
  readonly raisonSociale: string;
  readonly enseigne: string;
}

/** Une société et son compte principal ; `null` : elle n'en a pas. */
export interface NamedAccount extends NamedCompany {
  readonly parentCompany: NamedCompany | null;
}

/**
 * **Le nom d'un sous-compte sur les bons** — de commande, de livraison, et la
 * fiche de l'atelier : « principal - sous-compte » (décidé par Hugo le 2026-12-17),
 * chacun sous son nom affiché (`companyDisplayName`). Pur.
 *
 * Le principal n'est pas répété quand le nom du sous-compte commence déjà par
 * le sien. `null` : pas un sous-compte — le papier garde le nom qu'il imprime.
 */
export function subAccountNameOf(company: NamedAccount | null): string | null {
  if (company === null || company.parentCompany === null) {
    return null;
  }
  const site = companyDisplayName(company).trim();
  const principal = companyDisplayName(company.parentCompany).trim();
  if (principal === "" || startsWithName(site, principal)) {
    return site;
  }
  return site === "" ? principal : `${principal} - ${site}`;
}

/** Commence par ce nom, en mots entiers et sans regarder la casse. */
function startsWithName(site: string, principal: string): boolean {
  const name = site.toLocaleLowerCase("fr-FR");
  const start = principal.toLocaleLowerCase("fr-FR");
  return (
    name === start || (name.startsWith(start) && !/[\p{L}\p{N}]/u.test(name[start.length] ?? ""))
  );
}
