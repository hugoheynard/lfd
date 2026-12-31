import { matchesSearchText, searchBy } from '@lfd/contracts/text-search';

import type { AdminCompany } from './admin-company';

/**
 * La **recherche d'un compte** : société, SIRET, propriétaire de l'espace, ou
 * nom du principal d'un sous-compte.
 *
 * Trois champs parce que le commercial arrive par trois chemins — il a le nom en
 * tête, il lit un SIRET sur un document, ou il a au téléphone la personne qui
 * administre l'espace. Chercher dans un seul de ces champs obligerait à savoir
 * d'avance dans lequel on cherche.
 *
 * Pur et testable : aucune dépendance Angular.
 */
export function searchCompanies(
  companies: readonly AdminCompany[],
  query: string,
): readonly AdminCompany[] {
  return searchBy(companies, query, searchedTexts);
}

/** Le même jugement sur UNE société, pour le filtre d'une liste déroulante. */
export function matchesCompanySearch(company: AdminCompany, query: string): boolean {
  return matchesSearchText(query, searchedTexts(company));
}

function searchedTexts(company: AdminCompany): readonly (string | null)[] {
  const owner = company.owner;
  return [
    company.raisonSociale,
    // L'enseigne est le nom SOUS LEQUEL le client se présente au téléphone ;
    // la raison sociale est celle qui est écrite sur les papiers. Chercher l'un
    // sans l'autre, c'est rater la moitié des appels.
    company.enseigne,
    company.reference,
    // Chiffres collés : un SIRET se dicte par groupes, et chaque groupe s'y trouve.
    company.siret.replace(/\D/g, ''),
    // Un sous-compte se trouve aussi par son principal : « alpe » rend le
    // groupe ET ses chalets, qui n'ont souvent pas de raison sociale propre.
    company.parent?.enseigne ?? null,
    owner === null ? null : `${owner.firstName} ${owner.lastName} ${owner.email}`,
  ];
}
