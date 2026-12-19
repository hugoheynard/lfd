import type { SheetContact } from "@lfd/contracts";

/**
 * **Le téléphone à imprimer pour une commande**, dans l'ordre : celui du
 * contact convenu sur la commande, puis celui de l'acheteur particulier (une
 * commande sans société n'a pas de détenteur), puis celui du détenteur du
 * compte. `""` quand aucun n'en porte : un numéro manquant ne s'invente pas.
 *
 * `contact` est celui que `contactOf` a déjà résolu — convenu ou détenteur —
 * pour que le bon et le tableau ne disent pas deux numéros.
 */
export function sheetCustomerPhoneOf(
  contact: SheetContact | null,
  buyer: { readonly phone: string } | null,
): string {
  if (contact?.source === "order" && contact.phone !== "") {
    return contact.phone;
  }
  if (buyer !== null && buyer.phone !== "") {
    return buyer.phone;
  }
  return contact?.phone ?? "";
}
