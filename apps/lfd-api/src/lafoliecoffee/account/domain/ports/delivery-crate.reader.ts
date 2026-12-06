import type { AddressCrateDeliveryView } from "@lfd/backoffice-contracts";

/**
 * Port de **lecture** de la récupération de contenant d'une adresse, pour l'écran
 * du commercial.
 *
 * 🔴 Le mur est dans la requête : l'adresse n'est lue que si elle est une
 * livraison NON archivée de CETTE société — sinon `null`.
 */
export abstract class DeliveryCrateReader {
  abstract crateOf(companyId: string, addressId: string): Promise<AddressCrateDeliveryView | null>;
}
