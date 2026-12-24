/**
 * Des tables qui entrent dans un plan où d'autres restent : celle dont le numéro est
 * pris reçoit le premier libre après lui, les autres gardent le leur.
 */
export function numberedBeside<T extends { readonly number: number }>(
  staying: readonly { readonly number: number }[],
  entering: readonly T[],
): readonly T[] {
  const held = new Set(staying.map(({ number }) => number));
  const taken = new Set([...held, ...entering.map(({ number }) => number)]);
  return entering.map((table) => {
    const number = held.has(table.number) ? freeAfter(table.number, taken) : table.number;
    taken.add(number);
    return { ...table, number };
  });
}

function freeAfter(number: number, taken: ReadonlySet<number>): number {
  let next = number + 1;
  while (taken.has(next)) {
    next += 1;
  }
  return next;
}
