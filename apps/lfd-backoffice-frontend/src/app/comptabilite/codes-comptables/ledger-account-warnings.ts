import type {
  AssignedLedgerAccountView,
  LedgerAccountsView,
  PendingLedgerAccountView,
} from '@lfd/backoffice-contracts';

/** Un autre compte client, et le code qu'il a ou qu'il aurait. */
interface OtherAccount {
  readonly payerCompanyId: string;
  readonly legalName: string;
  readonly siren: string;
  readonly code: string;
  readonly frozen: boolean;
}

/**
 * **Ce qu'il faut regarder avant de figer un code**, par client. Deux doutes,
 * que le nom seul ne tranche pas : la même entreprise sous deux comptes
 * clients (même SIREN), ou deux entreprises au même nom. Un avertissement ne
 * retient rien : les deux cas peuvent être voulus.
 */
export function ledgerAccountWarnings(
  view: LedgerAccountsView,
  codeOf: (row: PendingLedgerAccountView) => string,
): ReadonlyMap<string, readonly string[]> {
  const others = [
    ...view.assigned.map(frozenAccount),
    ...view.pending.map((row) => ({ ...row, code: codeOf(row), frozen: false })),
  ];
  return new Map(
    view.pending
      .map((row) => [row.payerCompanyId, warningsOf(row, view, others)] as const)
      .filter(([, warnings]) => warnings.length > 0),
  );
}

function warningsOf(
  row: PendingLedgerAccountView,
  view: LedgerAccountsView,
  others: readonly OtherAccount[],
): readonly string[] {
  const rest = others.filter((other) => other.payerCompanyId !== row.payerCompanyId);
  const sameCompany = rest.filter((other) => row.siren !== '' && other.siren === row.siren);
  const namesakes = namesakeIds(row, view);
  const sameName = rest.filter(
    (other) => namesakes.has(other.payerCompanyId) && !sameCompany.includes(other),
  );
  return [
    ...(sameCompany.length === 0
      ? []
      : [
          `Même SIREN (${row.siren}) que ${sameCompany.map(cited).join(', ')} : c'est la même entreprise. Vérifiez qu'elle doit bien avoir plusieurs comptes.`,
        ]),
    ...(sameName.length === 0
      ? []
      : [
          `Même nom que ${sameName.map(cited).join(', ')}, mais ${
            row.siren === '' || sameName.some((other) => other.siren === '')
              ? 'un SIREN manque'
              : 'le SIREN est différent'
          } : vérifiez de quelle entreprise il s'agit.`,
        ]),
  ];
}

/** Les clients au même nom, rang d'homonyme mis à part (`CLECHALET` et `CLECHALET-2`). */
function namesakeIds(row: PendingLedgerAccountView, view: LedgerAccountsView): ReadonlySet<string> {
  const name = withoutRank(row.proposedCode);
  if (name === null) return new Set();
  return new Set(
    [
      ...view.pending.filter((other) => withoutRank(other.proposedCode) === name),
      ...view.assigned.filter((other) => withoutRank(other.code) === name),
    ].map((other) => other.payerCompanyId),
  );
}

function withoutRank(code: string | null): string | null {
  return code === null ? null : code.replace(/-\d+$/, '');
}

function frozenAccount(account: AssignedLedgerAccountView): OtherAccount {
  return { ...account, siren: account.siren ?? '', frozen: true };
}

/** « Le Chalet » (CLECHALET, déjà figé). */
function cited(other: OtherAccount): string {
  const code = other.code === '' ? 'sans code' : other.code;
  return `« ${other.legalName} » (${code}${other.frozen ? ', déjà figé' : ', à valider aussi'})`;
}
