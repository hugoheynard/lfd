import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject } from './referential-support';

/**
 * **Le stock de la Folie Shop** — les réceptions
 * (`documentation/folie-shop/plan-stock.md`, § 5.6). Le sujet est le conteneur
 * qu'on reçoit, par son numéro ; le SKU et les pièces passent au détail. Ni
 * montant ni taux n'est au journal.
 */
const RECEIPT: Noun = { the: 'la réception du conteneur', a: "la réception d'un conteneur" };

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
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
