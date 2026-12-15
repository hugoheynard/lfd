/**
 * **Ce que le stock demande aux achats** (`documentation/folie-shop/plan-stock.md`,
 * § 5.6) : il déclare ces ports, les achats les implémentent, et
 * `folie-shop/purchase-receipt-feed.module.ts` les relie. Un port par
 * besoin : aucun des deux ne lit les tables de l'autre.
 *
 * Ce fichier ne fait que réexporter.
 */
/** Les conteneurs à recevoir, et ce que chacun annonce. */
export { ArrivedShipmentsReader } from "./arrived-shipments.reader.js";
export type { AnnouncedShipment, AwaitedShipment } from "./arrived-shipments.reader.js";
/** Le carton qu'un code désigne. */
export { AnnouncedPackagesReader } from "./announced-packages.reader.js";
export type { AnnouncedPackage, PackageContent } from "./announced-packages.reader.js";
/** Les commandes auxquelles rattacher une pièce non annoncée. */
export { AttachableItemsReader } from "./attachable-items.reader.js";
export type { AttachableItem } from "./attachable-items.reader.js";
export type { OrderItemReference } from "./order-item-reference.js";
/** Le reçu rendu aux achats, dans la transaction de la validation. */
export { PurchaseReceiptDesk } from "./purchase-receipt.desk.js";
export type {
  ApproachCost,
  HeldPurchase,
  PurchasePrice,
  ReceivedPieces,
} from "./purchase-receipt.desk.js";
/** Le document des achats d'où vient un écart de coût. */
export { CostDocumentsReader } from "./cost-documents.reader.js";
export type { CostDocument, CostDocumentIds } from "./cost-documents.reader.js";
