import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject } from './referential-support';

/**
 * **Le stock de la Folie Shop** — les réceptions, les transferts,
 * l'allocation et le rangement (`documentation/folie-shop/plan-stock.md`,
 * § 5.1, § 5.2, § 5.6, § 5.7). Le sujet est le conteneur qu'on reçoit ou le
 * transfert, par son numéro, sinon l'emplacement ; le SKU et les pièces passent au détail. Ni
 * montant ni taux n'est au journal.
 */
const RECEIPT: Noun = { the: 'la réception du conteneur', a: "la réception d'un conteneur" };

const TRANSFER: Noun = { the: 'le transfert', a: 'un transfert' };
const LOCATION: Noun = { the: "l'emplacement", a: 'un emplacement' };

export const FOLIE_SHOP_STOCK_PHRASES = {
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
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
