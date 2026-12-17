/** Le nom qu'une trace et un refus citent : « Prénom Nom », à défaut l'identifiant de la fiche. */
export function holderName(
  person: { readonly firstName: string; readonly lastName: string } | undefined,
  staffUserId: string,
): string {
  const name = person === undefined ? "" : `${person.firstName} ${person.lastName}`.trim();
  return name === "" ? staffUserId : name;
}
