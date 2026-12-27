import type {
  OrderCutoffSettingsView,
  SameDayProWithoutCredit,
  SameDayPublicSelection,
} from '@lfd/backoffice-contracts';

/** Ce que devient, au comptoir, la commande du jour d'un pro sans crédit au compte. */
export const WITHOUT_CREDIT_OPTIONS = [
  { value: 'refuse', label: 'Refuser la commande' },
  { value: 'payment_link', label: 'Envoyer un lien de paiement' },
] as const satisfies readonly { value: SameDayProWithoutCredit; label: string }[];

export function withoutCreditLabel(value: SameDayProWithoutCredit): string {
  return WITHOUT_CREDIT_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

/** Ce que les particuliers commandent pour aujourd'hui, en une valeur. */
export function publicSameDayLabel(settings: OrderCutoffSettingsView): string {
  if (!settings.sameDayPublicAllowed) {
    return 'Non';
  }
  const selection = settings.sameDayPublicSelection ?? null;
  return selection === null
    ? 'Oui, tout ce qu’ils peuvent commander'
    : `Oui, une sélection : ${selectionLabel(selection)}`;
}

function selectionLabel({ operationKeys, skus }: SameDayPublicSelection): string {
  return [
    counted(operationKeys.length, 'opération', 'opérations'),
    counted(skus.length, 'article', 'articles'),
  ]
    .filter((part) => part !== null)
    .join(' et ');
}

function counted(count: number, one: string, many: string): string | null {
  return count === 0 ? null : `${String(count)} ${count === 1 ? one : many}`;
}
