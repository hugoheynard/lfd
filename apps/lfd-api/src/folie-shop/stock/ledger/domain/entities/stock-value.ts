import { StockValueShortageError } from "../errors/ledger-errors.js";

/** La valeur d'un article à plat : ce que l'adaptateur écrit, et ce dont il la reconstitue. */
export interface StockValueSnapshot {
  readonly itemRef: string;
  readonly quantity: number;
  readonly valueMillicents: bigint;
  /** Le dernier coût moyen connu, par unité, en millicentimes ; `null` : jamais valorisé. */
  readonly lastAverageMillicents: bigint | null;
}

/** Ce qu'une revalorisation a fait entrer, et ce qui est allé en écart de coût. */
export interface Revaluation {
  readonly applied: bigint;
  readonly overflow: bigint;
}

/** Ce qu'une entrée au coût moyen a valu, et si l'article n'avait jamais eu de coût. */
export interface AverageEntry {
  readonly value: bigint;
  readonly unvalued: boolean;
}

/**
 * **La valeur d'un article pour toute la société** — le coût unitaire moyen
 * pondéré, tenu par deux entiers (`plan-stock.md`, § 9.2).
 *
 * Le coût moyen n'est jamais gardé arrondi : il est le quotient de la valeur
 * par la quantité, calculé à chaque sortie. Aucun arrondi ne s'accumule, et
 * la valeur totale reste exactement la somme des valeurs du registre — la
 * dernière pièce qui sort emporte tout ce qui reste. `quantity` compte toutes
 * les pièces possédées : entrepôts, boutiques, en-ligne, quarantaine et
 * transit.
 *
 * Un déplacement ne change rien ici : ses deux jambes portent la même valeur
 * ({@link StockValue.valueOf}), de signe opposé.
 */
export class StockValue {
  private constructor(
    readonly itemRef: string,
    private currentQuantity: number,
    private currentValue: bigint,
    private lastAverage: bigint | null,
  ) {}

  /** Un article qui n'a encore rien coûté. */
  static empty(itemRef: string): StockValue {
    return new StockValue(itemRef, 0, 0n, null);
  }

  static rehydrate(snapshot: StockValueSnapshot): StockValue {
    return new StockValue(
      snapshot.itemRef,
      snapshot.quantity,
      snapshot.valueMillicents,
      snapshot.lastAverageMillicents,
    );
  }

  get quantity(): number {
    return this.currentQuantity;
  }

  get valueMillicents(): bigint {
    return this.currentValue;
  }

  /** Une entrée dont la valeur est connue (§ 9.1) : la valeur de la ligne, pas un coût par pièce. */
  receive(quantity: number, value: bigint): void {
    this.currentQuantity += quantity;
    this.currentValue += value;
    this.remember();
  }

  /**
   * Une entrée au coût moyen du moment (un inventaire positif) ; au dernier
   * coût moyen connu si la quantité est nulle ; à zéro pour un article jamais
   * valorisé, et `unvalued` le dit pour que l'écart soit nommé.
   */
  receiveAtAverage(quantity: number): AverageEntry {
    const entry = this.averageOf(quantity);
    this.receive(quantity, entry.value);
    return entry;
  }

  /**
   * Ce que `quantity` pièces valent au coût moyen du moment, sans rien
   * bouger : de quoi peser un écart ou une perte avant de l'écrire.
   */
  averageOf(quantity: number): AverageEntry {
    const unvalued = this.currentQuantity === 0 && this.lastAverage === null;
    const value =
      this.currentQuantity > 0
        ? share(this.currentValue, quantity, this.currentQuantity)
        : (this.lastAverage ?? 0n) * BigInt(quantity);
    return { value, unvalued };
  }

  /**
   * La valeur que `quantity` pièces emportent, sans les sortir : un
   * déplacement l'écrit sur ses deux jambes.
   *
   * @throws {StockValueShortageError} plus de pièces que la valeur n'en compte.
   */
  valueOf(quantity: number): bigint {
    if (quantity > this.currentQuantity) {
      throw new StockValueShortageError(this.itemRef, this.currentQuantity, quantity);
    }
    return quantity === this.currentQuantity
      ? this.currentValue
      : share(this.currentValue, quantity, this.currentQuantity);
  }

  /**
   * Sort `quantity` pièces au coût moyen, et rend la valeur sortie (positive).
   * La dernière pièce emporte toute la valeur restante.
   *
   * @throws {StockValueShortageError} plus de pièces que la valeur n'en compte.
   */
  issue(quantity: number): bigint {
    const value = this.valueOf(quantity);
    this.currentQuantity -= quantity;
    this.currentValue -= value;
    this.remember();
    return value;
  }

  /**
   * Une revalorisation (un frais tardif, un écart de facture, § 4.5 et § 4.7) :
   * la valeur ne passe jamais sous zéro, et sans pièce rien n'entre ; ce qui
   * dépasse va en écart de coût.
   */
  revalue(amount: bigint): Revaluation {
    if (this.currentQuantity === 0) {
      return { applied: 0n, overflow: amount };
    }
    const applied = this.currentValue + amount < 0n ? -this.currentValue : amount;
    this.currentValue += applied;
    this.remember();
    return { applied, overflow: amount - applied };
  }

  /**
   * La part d'un coût tardif qui revient au stock (§ 4.5) : des `entered`
   * pièces qu'une réception a fait entrer, celles qui peuvent encore y être
   * sont au plus ce que la société possède. Le reste est un écart de coût.
   * `applied + overflow` redonne toujours `amount`.
   *
   * @param limit ce que le stock en prend au plus, en valeur absolue : des
   *        pièces entrées depuis ne font pas reprendre à une contre-passation
   *        plus que son original n'avait mis.
   */
  revalueEntered(amount: bigint, entered: number, limit?: bigint): Revaluation {
    const held = Math.min(entered, this.currentQuantity);
    const due = share(amount < 0n ? -amount : amount, held, entered);
    const magnitude = limit !== undefined && limit < due ? limit : due;
    const { applied } = this.revalue(amount < 0n ? -magnitude : magnitude);
    return { applied, overflow: amount - applied };
  }

  toPersistence(): StockValueSnapshot {
    return {
      itemRef: this.itemRef,
      quantity: this.currentQuantity,
      valueMillicents: this.currentValue,
      lastAverageMillicents: this.lastAverage,
    };
  }

  /** Le dernier coût moyen connu reste sur la ligne quand la quantité retombe à zéro. */
  private remember(): void {
    if (this.currentQuantity > 0) {
      this.lastAverage = share(this.currentValue, 1, this.currentQuantity);
    }
  }
}

/** `round(value × n ÷ total)`, à l'entier le plus proche, la moitié vers le haut ; valeurs positives. */
function share(value: bigint, n: number, total: number): bigint {
  const numerator = value * BigInt(n) * 2n + BigInt(total);
  return numerator / (BigInt(total) * 2n);
}
