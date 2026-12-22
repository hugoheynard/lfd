import { signal } from '@angular/core';
import type { LineOptionMention, OrderSaleUnit } from '@lfd/contracts';

/** Une ligne dont il manque des pièces, réduite à ce que ses options regardent. */
export interface ShortLine {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: OrderSaleUnit;
  readonly quantity: number;
  /** Ce qui est vraiment là. */
  readonly packed: number;
  readonly options?: readonly LineOptionMention[] | undefined;
}

/** Les bornes d'un groupe : combien des pièces manquantes peuvent porter ses choix. */
interface GroupBounds {
  readonly least: number;
  readonly most: number;
  readonly total: number;
  readonly choices: number;
}

function missingOf(line: ShortLine): number {
  return line.quantity - line.packed;
}

/** Le manque de cette ligne porte-t-il des options à dire ? Au poids, jamais. */
export function carriesOptions(line: ShortLine): boolean {
  return line.saleUnit !== 'weight' && missingOf(line) > 0 && (line.options ?? []).length > 0;
}

function boundsOf(line: ShortLine): ReadonlyMap<string, GroupBounds> {
  const totals = new Map<string, { total: number; choices: number }>();
  for (const { groupName, quantity } of line.options ?? []) {
    const seen = totals.get(groupName);
    totals.set(groupName, {
      total: (seen?.total ?? 0) + quantity,
      choices: (seen?.choices ?? 0) + 1,
    });
  }
  return new Map(
    [...totals].map(([name, { total, choices }]) => [
      name,
      {
        least: Math.max(0, total - line.packed),
        most: Math.min(total, missingOf(line)),
        total,
        choices,
      },
    ]),
  );
}

/**
 * Y a-t-il une question à poser ? Quand tous les pains sont tranchés, ou
 * qu'aucun n'est là, la réponse est connue : on ne la demande pas.
 */
export function needsAnswer(line: ShortLine): boolean {
  return (
    carriesOptions(line) &&
    [...boundsOf(line).values()].some(
      ({ least, most, total, choices }) =>
        least < most || (choices > 1 && least > 0 && least < total),
    )
  );
}

/** Le départ : la règle d'office du serveur — le « sans » parti, les choix manquent d'abord. */
export function suggestedOptions(line: ShortLine): readonly LineOptionMention[] {
  const left = new Map([...boundsOf(line)].map(([name, { most }]) => [name, most]));
  return (line.options ?? []).map((option) => {
    const quantity = Math.min(option.quantity, left.get(option.groupName) ?? 0);
    left.set(option.groupName, (left.get(option.groupName) ?? 0) - quantity);
    return { ...option, quantity };
  });
}

/**
 * **Ce que le coliseur dit des pièces manquantes**
 * (`documentation/catalogue/plan-options-de-commande.md`, § 3.5) : combien
 * d'entre elles portaient chaque option. Une réponse vaut pour UNE quantité
 * manquante : la changer revient à la proposition de départ.
 */
export class MissingOptionsAnswers {
  private readonly typed = signal<ReadonlyMap<string, number | null>>(new Map());

  /** Chaque choix et sa quantité ; `null` = champ vide. */
  of(line: ShortLine): readonly (Omit<LineOptionMention, 'quantity'> & {
    readonly quantity: number | null;
    readonly max: number;
  })[] {
    const typed = this.typed();
    const missing = missingOf(line);
    return suggestedOptions(line).map((option, index) => {
      const key = this.keyOf(line, option);
      return {
        ...option,
        quantity: typed.has(key) ? (typed.get(key) ?? null) : option.quantity,
        max: Math.min(line.options?.[index]?.quantity ?? 0, missing),
      };
    });
  }

  set(line: ShortLine, option: Omit<LineOptionMention, 'quantity'>, value: number | null): void {
    this.typed.update((typed) => new Map(typed).set(this.keyOf(line, option), value));
  }

  /** Ce qui ne va pas, en une phrase ; `null` : la réponse tient. */
  problemOf(line: ShortLine): string | null {
    if (!carriesOptions(line)) {
      return null;
    }
    const said = this.of(line);
    if (
      said.some(
        ({ quantity, max }) =>
          quantity === null || !Number.isInteger(quantity) || quantity < 0 || quantity > max,
      )
    ) {
      return 'Dites une quantité pour chaque option.';
    }
    for (const [name, { least, most }] of boundsOf(line)) {
      const sum = said
        .filter((option) => option.groupName === name)
        .reduce((total, option) => total + (option.quantity ?? 0), 0);
      if (sum < least || sum > most) {
        return least === most
          ? `${name} : il en manque forcément ${String(least)}.`
          : `${name} : il en manque de ${String(least)} à ${String(most)}.`;
      }
    }
    return null;
  }

  /** Ce qui part au serveur ; `[]` = aucune des pièces manquantes n'a d'option. */
  bodyOf(line: ShortLine): LineOptionMention[] {
    return this.of(line).flatMap(({ groupName, choiceLabel, quantity }) =>
      quantity === null || quantity === 0 ? [] : [{ groupName, choiceLabel, quantity }],
    );
  }

  private keyOf(line: ShortLine, option: Omit<LineOptionMention, 'quantity'>): string {
    return JSON.stringify([line.sku, missingOf(line), option.groupName, option.choiceLabel]);
  }
}
