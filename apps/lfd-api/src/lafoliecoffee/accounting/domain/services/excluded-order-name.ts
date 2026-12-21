/**
 * Le nom sous lequel la comptabilité reconnaît un bon écarté : la raison
 * sociale du site qui a commandé, sinon celle de son payeur. Un site suivi n'a
 * souvent pas de raison sociale à lui, et un bon sans nom ne se règle pas.
 * L'enseigne ne sert qu'en dernier : ce n'est pas elle qu'on facture.
 */
export function excludedOrderName(names: {
  readonly legalName: string | undefined;
  readonly payerLegalName: string | undefined;
  readonly tradeName?: string | undefined;
}): string {
  const candidates = [names.legalName, names.payerLegalName, names.tradeName];
  return candidates.find((name) => name !== undefined && name.trim() !== "") ?? "";
}
