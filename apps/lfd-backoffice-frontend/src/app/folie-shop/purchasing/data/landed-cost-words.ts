import type {
  FolieShopLandedCostAllocation,
  FolieShopLandedCostKind,
} from '@lfd/backoffice-contracts';

export const COST_KIND_LABELS: Readonly<Record<FolieShopLandedCostKind, string>> = {
  freight: 'Transport',
  customs_duty: 'Droits de douane',
  forwarding: 'Transitaire',
  insurance: 'Assurance',
  other: 'Autre',
};

export const COST_ALLOCATION_LABELS: Readonly<Record<FolieShopLandedCostAllocation, string>> = {
  value: 'Selon la valeur',
  pieces: 'Selon le nombre de pièces',
};
