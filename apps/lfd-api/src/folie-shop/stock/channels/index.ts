/**
 * La porte du stock de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 11) : ce qu'il sait répondre aux autres sous-contextes du bloc. Aucun
 * d'eux ne lit les tables du stock : ils demandent une lecture ici.
 *
 * Ce fichier ne fait que réexporter. Ce que le stock demande aux achats pour
 * une réception a sa porte à part (`channels/purchasing/`).
 */

/**
 * ## Ce que le stock sait répondre
 */
/** Par lot d'identifiants : les entrepôts en service, par nom (les achats). */
export { ActiveWarehousesReader } from "./active-warehouses.reader.js";
