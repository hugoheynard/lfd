import { FoldPanelHostService } from 'fold-ng';

import { ORDER_VIEW_TAB_STATE, localOrderViewTab } from '../../order-view-tabs';
import { OrderSheetPanel, type OrderSheetPanelData } from './order-sheet-panel';

/**
 * Ouvre la fiche d'une commande dans un panneau à droite, et attend qu'il se
 * ferme. Chaque ouverture a son propre onglet en mémoire : une fiche rouverte
 * repart de « Détail ».
 */
export async function openOrderSheet(panels: FoldPanelHostService, orderId: string): Promise<void> {
  await panels.open<OrderSheetPanelData, unknown>(OrderSheetPanel, {
    side: 'right',
    width: 'lg',
    data: { orderId },
    providers: [{ provide: ORDER_VIEW_TAB_STATE, useFactory: localOrderViewTab }],
  }).closed;
}
