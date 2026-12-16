import type {
  FolieShopArticleLabelView,
  FolieShopStockFlowView,
  FolieShopStockLossView,
} from '@lfd/backoffice-contracts';
import type { FoldTableColumn } from 'fold-ng';

import { articleName } from '../../data/article-name';
import { expectedDayLabel } from '../../data/incoming-stock';
import { eurosLabel, signedEurosLabel } from '../../data/stock-euros';

interface ArticleRow {
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
}

/** Les deux premières colonnes de toute table par article. */
export const ARTICLE_COLUMNS: readonly FoldTableColumn<ArticleRow>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
];

export const LOSS_REASON_LABELS: Readonly<Record<FolieShopStockLossView['reason'], string>> = {
  write_off: 'Perte',
  count_adjust: 'Pas retrouvé à l’inventaire',
};

/** Une marche entre la valeur du début et celle de la fin. */
export interface FlowStep {
  readonly key: string;
  readonly label: string;
  readonly detail: string;
  readonly pieces: string;
  readonly value: string;
}

/** « + 12 », « -3 », « 0 ». */
export function signedPieces(pieces: number): string {
  return pieces > 0 ? `+ ${String(pieces)}` : String(pieces);
}

/**
 * De la valeur du début à celle de la fin, dans l'ordre où elles s'ajoutent :
 * la dernière ligne est la somme des autres (`plan-stock.md`, § 9.3).
 *
 * @param today le jour de Paris : une période qui le comprend n'est pas finie.
 */
export function flowSteps(
  flow: FolieShopStockFlowView,
  days: { readonly from: string; readonly to: string },
  today: string,
): readonly FlowStep[] {
  const moved = (key: 'entries' | 'exits' | 'losses', label: string, detail: string): FlowStep => ({
    key,
    label,
    detail,
    pieces: signedPieces(flow[key].pieces),
    value: signedEurosLabel(flow[key].valueMillicents),
  });
  return [
    {
      key: 'opening',
      label: 'Au début',
      detail: `Le ${expectedDayLabel(days.from)} au matin`,
      pieces: String(flow.opening.pieces),
      value: eurosLabel(flow.opening.valueMillicents),
    },
    moved(
      'entries',
      'Entrées',
      'Achats reçus, retours de clients, pièces en plus trouvées à l’inventaire',
    ),
    moved('exits', 'Sorties', 'Ventes, retours au fournisseur'),
    moved(
      'losses',
      'Pertes',
      'Pertes déclarées, pièces perdues en route ou pas retrouvées à l’inventaire',
    ),
    {
      key: 'revaluations',
      label: 'Revalorisations',
      detail: 'Un coût connu après la réception : aucune pièce ne bouge',
      pieces: '—',
      value: signedEurosLabel(flow.revaluationsMillicents),
    },
    {
      key: 'closing',
      label: 'À la fin',
      detail: days.to === today ? 'Maintenant' : `Le ${expectedDayLabel(days.to)} au soir`,
      pieces: `= ${String(flow.closing.pieces)}`,
      value: `= ${eurosLabel(flow.closing.valueMillicents)}`,
    },
  ];
}
