import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject } from './referential-support';

/**
 * **Les achats de la Folie Shop** — fournisseurs, cartons fournisseur,
 * commandes fournisseur, conteneurs, factures et retours au fournisseur
 * (`documentation/folie-shop/plan-stock.md`, § 4.1 à 4.8). La phrase nomme le
 * geste et son sujet (un carton par sa référence, une commande par la nôtre,
 * une facture par le numéro du fournisseur) ; le fournisseur, les pièces et les dates passent
 * au détail. Ni prix ni frais n'ont leur montant au journal.
 */
const SUPPLIER: Noun = { the: 'le fournisseur', a: 'un fournisseur' };
const PACK: Noun = { the: 'le carton fournisseur', a: 'un carton fournisseur' };
const ORDER: Noun = { the: 'la commande fournisseur', a: 'une commande fournisseur' };
const SHIPMENT: Noun = { the: 'le conteneur', a: 'un conteneur' };
const INVOICE: Noun = { the: 'la facture fournisseur', a: 'une facture fournisseur' };
const RETURN: Noun = { the: 'le retour au fournisseur', a: 'un retour au fournisseur' };

export const FOLIE_SHOP_PURCHASING_PHRASES = {
  'folie_shop_supplier.declared': onSubject('a déclaré', SUPPLIER),
  'folie_shop_supplier.details_changed': onSubject('a corrigé', SUPPLIER),
  'folie_shop_supplier.archived': onSubject('a archivé', SUPPLIER),
  'folie_shop_supplier.restored': onSubject('a restauré', SUPPLIER),
  'folie_shop_supplier_pack.declared': onSubject('a déclaré', PACK),
  'folie_shop_supplier_pack.archived': onSubject('a archivé', PACK),
  'folie_shop_purchase_order.drafted': onSubject('a commencé', ORDER),
  'folie_shop_purchase_order.line_added': onSubject('a ajouté une ligne à', ORDER),
  'folie_shop_purchase_order.line_removed': onSubject('a retiré une ligne de', ORDER),
  'folie_shop_purchase_order.line_reduced': onSubject("a réduit la quantité d'une ligne de", ORDER),
  'folie_shop_purchase_order.line_priced': onSubject("a posé le prix d'une ligne de", ORDER),
  'folie_shop_purchase_order.estimated_arrival_changed': onSubject(
    "a changé la date d'arrivée estimée de",
    ORDER,
  ),
  'folie_shop_purchase_order.supplier_reference_changed': onSubject(
    'a changé la référence fournisseur de',
    ORDER,
  ),
  'folie_shop_purchase_order.placed': onSubject('a passé', ORDER),
  'folie_shop_purchase_order.cancelled': onSubject('a annulé', ORDER),
  'folie_shop_purchase_order.closed': onSubject('a soldé', ORDER),
  'folie_shop_shipment.planned': onSubject('a prévu', SHIPMENT),
  'folie_shop_shipment.details_changed': onSubject('a corrigé', SHIPMENT),
  'folie_shop_shipment.line_set': onSubject('a changé une ligne dans', SHIPMENT),
  'folie_shop_shipment.line_removed': onSubject('a retiré une ligne dans', SHIPMENT),
  'folie_shop_shipment.packing_list_imported': onSubject(
    'a importé une liste de colisage dans',
    SHIPMENT,
  ),
  'folie_shop_shipment.destination_changed': onSubject(
    "a changé l'entrepôt de destination pour",
    SHIPMENT,
  ),
  'folie_shop_shipment.departed': onSubject('a constaté le départ, pour', SHIPMENT),
  'folie_shop_shipment.eta_changed': onSubject("a changé l'arrivée prévue, pour", SHIPMENT),
  'folie_shop_shipment.arrived': onSubject("a constaté l'arrivée, pour", SHIPMENT),
  'folie_shop_shipment.received': onSubject('a réceptionné', SHIPMENT),
  'folie_shop_shipment.cancelled': onSubject('a annulé', SHIPMENT),
  'folie_shop_shipment.lost': onSubject('a déclaré perdu', SHIPMENT),
  'folie_shop_shipment.cost_added': onSubject("a ajouté un frais d'approche, pour", SHIPMENT),
  'folie_shop_shipment.cost_withdrawn': onSubject("a retiré un frais d'approche, pour", SHIPMENT),
  'folie_shop_shipment.late_cost_added': onSubject(
    "a ajouté un frais d'approche tardif, pour",
    SHIPMENT,
  ),
  'folie_shop_shipment.late_cost_reversed': onSubject(
    "a contre-passé un frais d'approche tardif, pour",
    SHIPMENT,
  ),
  'folie_shop_supplier_invoice.drafted': onSubject('a commencé', INVOICE),
  'folie_shop_supplier_invoice.details_changed': onSubject('a corrigé', INVOICE),
  'folie_shop_supplier_invoice.line_set': onSubject('a changé une ligne de', INVOICE),
  'folie_shop_supplier_invoice.line_removed': onSubject('a retiré une ligne de', INVOICE),
  'folie_shop_supplier_invoice.gap_accepted': onSubject('a accepté un écart sur', INVOICE),
  'folie_shop_supplier_invoice.validated': onSubject('a validé', INVOICE),
  'folie_shop_supplier_invoice.cancelled': onSubject('a annulé', INVOICE),
  'folie_shop_supplier_invoice.reversed': onSubject('a contre-passé', INVOICE),
  'folie_shop_supplier_return.drafted': onSubject('a commencé', RETURN),
  'folie_shop_supplier_return.line_set': onSubject('a changé une ligne, pour', RETURN),
  'folie_shop_supplier_return.line_removed': onSubject('a retiré une ligne, pour', RETURN),
  'folie_shop_supplier_return.shipped': onSubject('a expédié', RETURN),
  'folie_shop_supplier_return.credited': onSubject('a soldé par un avoir', RETURN),
  'folie_shop_supplier_return.refused': onSubject('a soldé sans avoir', RETURN),
  'folie_shop_supplier_return.cancelled': onSubject('a abandonné', RETURN),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
