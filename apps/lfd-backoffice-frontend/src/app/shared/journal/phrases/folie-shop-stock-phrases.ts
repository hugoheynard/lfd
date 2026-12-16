import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject } from './referential-support';

/**
 * **Le stock de la Folie Shop** — les emplacements, les réceptions, les transferts,
 * l'allocation, le rangement, les inventaires, les pertes et les ventes de
 * boutique (`documentation/folie-shop/plan-stock.md`, § 5, § 8). Le sujet est
 * le conteneur, le transfert, l'inventaire, la perte ou l'assemblage, par son
 * numéro, sinon l'emplacement, l'article ou le kit ; le SKU et les pièces passent au détail. Ni
 * montant ni taux n'est au journal.
 */
const RECEIPT: Noun = { the: 'la réception du conteneur', a: "la réception d'un conteneur" };

const TRANSFER: Noun = { the: 'le transfert', a: 'un transfert' };
const COUNT: Noun = { the: "l'inventaire", a: 'un inventaire' };
const WRITE_OFF: Noun = { the: 'la perte', a: 'une perte' };
const THRESHOLD: Noun = { the: 'le réglage', a: 'un réglage' };
const SHOP: Noun = { the: 'la boutique', a: 'une boutique' };
const ITEM: Noun = { the: "l'article", a: 'un article' };
const LOCATION: Noun = { the: "l'emplacement", a: 'un emplacement' };
const RECIPE: Noun = { the: 'la recette du kit', a: "la recette d'un kit" };
const PREORDER: Noun = {
  the: 'la précommande de l’article',
  a: 'la précommande d’un article',
};
const CUSTOMER_RETURN: Noun = { the: 'le retour client', a: 'un retour client' };
const ORDER_LINE: Noun = {
  the: 'la ligne de commande en ligne',
  a: 'une ligne de commande en ligne',
};
const KIT_ORDER: Noun = { the: 'le numéro', a: 'un numéro' };

export const FOLIE_SHOP_STOCK_PHRASES = {
  'folie_shop_stock_location.renamed': onSubject('a renommé', LOCATION),
  'folie_shop_stock_location.reopened': onSubject('a rouvert', LOCATION),
  'folie_shop_stock_location.bin_reopened': onSubject('a rouvert une adresse dans', LOCATION),
  'folie_shop_stock_receipt.opened': onSubject('a ouvert', RECEIPT),
  'folie_shop_stock_receipt.bin_changed': onSubject("a changé l'adresse de rangement de", RECEIPT),
  'folie_shop_stock_receipt.count_corrected': onSubject('a corrigé un compté dans', RECEIPT),
  'folie_shop_stock_receipt.scan_dismissed': onSubject('a écarté un code inconnu dans', RECEIPT),
  'folie_shop_stock_receipt.item_attached': onSubject(
    'a rattaché une pièce non annoncée à une commande, dans',
    RECEIPT,
  ),
  'folie_shop_stock_receipt.item_off_order': onSubject(
    'a déclaré une pièce hors commande dans',
    RECEIPT,
  ),
  'folie_shop_stock_receipt.rate_set': onSubject('a saisi un taux de change pour', RECEIPT),
  'folie_shop_stock.received': onSubject('a validé', RECEIPT),
  'folie_shop_stock.allocated': onSubject('a alloué des pièces à', LOCATION),
  'folie_shop_stock.deallocated': onSubject('a repris des pièces à', LOCATION),
  'folie_shop_stock.bins_moved': onSubject('a rangé des pièces dans', LOCATION),
  'folie_shop_transfer.drafted': onSubject('a ouvert', TRANSFER),
  'folie_shop_transfer.line_set': onSubject('a changé une ligne dans', TRANSFER),
  'folie_shop_transfer.line_removed': onSubject('a retiré une ligne dans', TRANSFER),
  'folie_shop_transfer.eta_changed': onSubject("a changé l'arrivée prévue, pour", TRANSFER),
  'folie_shop_transfer.prepared': onSubject('a préparé', TRANSFER),
  'folie_shop_transfer.reopened': onSubject('a remis en brouillon', TRANSFER),
  'folie_shop_transfer.cancelled': onSubject('a annulé', TRANSFER),
  'folie_shop_transfer.picks_set': onSubject('a saisi le prélèvement, pour', TRANSFER),
  'folie_shop_transfer.count_corrected': onSubject('a corrigé un compté dans', TRANSFER),
  'folie_shop_transfer.scan_dismissed': onSubject('a écarté un code inconnu dans', TRANSFER),
  'folie_shop_transfer.shipped': onSubject('a expédié', TRANSFER),
  'folie_shop_transfer.received': onSubject('a réceptionné', TRANSFER),
  'folie_shop_stock.replenishment_set': onSubject('a réglé les seuils de réassort de', LOCATION),
  'folie_shop_stock.replenishment_withdrawn': onSubject(
    'a retiré des seuils de réassort à',
    LOCATION,
  ),
  'folie_shop_stock.doubt_raised': onSubject('a signalé une étagère vide dans', LOCATION),
  'folie_shop_stock.doubt_settled': onSubject('a levé le doute sur un article dans', LOCATION),
  'folie_shop_stock.count_cadence_set': onSubject('a changé', THRESHOLD),
  'folie_shop_stock.approval_threshold_set': onSubject('a changé', THRESHOLD),
  'folie_shop_stock_count.opened': onSubject('a ouvert', COUNT),
  'folie_shop_stock_count.line_counted': onSubject('a saisi un compté dans', COUNT),
  'folie_shop_stock_count.line_restarted': onSubject('a remis une ligne à compter dans', COUNT),
  'folie_shop_stock_count.scan_dismissed': onSubject('a écarté un code inconnu dans', COUNT),
  'folie_shop_stock_count.submitted': onSubject('a terminé, et fait approuver,', COUNT),
  'folie_shop_stock_count.validated': onSubject('a terminé', COUNT),
  'folie_shop_stock_count.approved': onSubject('a approuvé', COUNT),
  'folie_shop_stock_count.sent_back': onSubject('a renvoyé au comptage', COUNT),
  'folie_shop_stock_count.cancelled': onSubject('a abandonné', COUNT),
  'folie_shop_write_off.declared': onSubject('a déclaré', WRITE_OFF),
  'folie_shop_write_off.approved': onSubject('a approuvé', WRITE_OFF),
  'folie_shop_write_off.rejected': onSubject('a refusé', WRITE_OFF),
  'folie_shop_shop_sales.recorded': onSubject('a saisi les ventes de', SHOP),
  'folie_shop_stock_discrepancy.opened': onSubject('a ouvert un écart sur', ITEM),
  'folie_shop_stock_discrepancy.increased': onSubject("a augmenté l'écart sur", ITEM),
  'folie_shop_stock_discrepancy.closed': onSubject("a fermé l'écart sur", ITEM),
  'folie_shop_kit_recipe.declared': onSubject('a déclaré', RECIPE),
  'folie_shop_kit_recipe.archived': onSubject('a archivé', RECIPE),
  'folie_shop_stock.kit_assembled': onSubject('a assemblé des kits, sous', KIT_ORDER),
  'folie_shop_stock.kit_disassembled': onSubject('a désassemblé des kits, sous', KIT_ORDER),
  'folie_shop_stock.web_source_set': onSubject('a réglé la vente en ligne depuis', SHOP),
  'folie_shop_stock_preorder.opened': onSubject('a ouvert', PREORDER),
  'folie_shop_stock_preorder.cap_changed': onSubject('a changé le plafond de', PREORDER),
  'folie_shop_stock_preorder.closed': onSubject('a fermé', PREORDER),
  'folie_shop_stock_preorder.served': onSubject('a servi, en validant une réception,', PREORDER),
  'folie_shop_stock.returned': onSubject('a contrôlé', CUSTOMER_RETURN),
  'folie_shop_stock.order_line_rerouted': onSubject(
    'a fait repartir d’une autre source',
    ORDER_LINE,
  ),
  'folie_shop_stock.order_line_unserved': onSubject(
    'a laissé sans source, faute de pièces,',
    ORDER_LINE,
  ),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
