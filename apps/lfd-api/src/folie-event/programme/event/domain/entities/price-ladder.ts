import { InvalidPriceStepError } from "../errors/pricing-errors.js";
import { instantOf, readable, type ParisMoment } from "../value-objects/paris-moment.js";

/**
 * **Une marche de l'échelle de prix** (`plan-e4.md`, § 5.5) : à partir du
 * N-ième billet payé du tarif, **ou** à partir d'un instant, le prix devient
 * `priceCents`. Une marche posée à la main est datée de l'instant où elle l'a
 * été, et nomme la personne.
 */
export interface PriceStep {
  readonly id: string;
  /** Le rang de la première place à ce prix, toutes séances confondues ; ou `null`. */
  readonly fromRank: number | null;
  /** L'instant d'où vaut ce prix ; ou `null`. Exactement l'un des deux. */
  readonly fromAt: Date | null;
  readonly priceCents: number;
  /** La fiche staff qui a changé le prix à la main ; `null` : une marche écrite d'avance. */
  readonly manualBy: string | null;
}

/** Une marche saisie : un seuil ou un instant, jamais les deux. Absente de l'envoi, elle est archivée. */
export interface PriceStepInput {
  readonly id?: string | undefined;
  readonly fromRank: number | null;
  readonly fromAt: ParisMoment | null;
  readonly priceCents: number;
}

/** Un changement de prix à la main : une marche datée « maintenant », par une personne nommée. */
export interface ManualPrice {
  readonly priceCents: number;
  readonly by: string;
  readonly at: Date;
}

/** Ce qu'il faut pour lire un prix : le prix de départ et les marches, dans l'ordre. */
export interface PriceLadder {
  readonly basePriceCents: number;
  readonly steps: readonly PriceStep[];
}

/** Les bornes que rien ne dépasse, et le nom du tarif pour le dire. */
export interface PriceBounds {
  readonly name: string;
  readonly floorCents: number | null;
  readonly ceilingCents: number | null;
}

/** Le prix d'une place et la règle qui l'a donné : `base`, `step:<id>`, `manual:<id>`. */
export interface PricePoint {
  readonly priceCents: number;
  readonly rule: string;
}

/** Des places consécutives au même prix. */
export interface PriceSlice extends PricePoint {
  readonly count: number;
}

const MAX_STEPS = 20;
const MAX_RANK = 1_000_000;

/**
 * **Le prix de la place de rang `rank` à l'instant `now`** : celui de la
 * dernière marche de l'échelle qui est atteinte — son seuil par le rang, ou son
 * instant par `now` —, sinon le prix de départ. Pure : ni horloge ni base ;
 * `now` vient du `Clock`, et le rang du compteur verrouillé du tarif.
 *
 * Une marche se lit dans l'ordre de l'échelle : les marches écrites d'avance
 * d'abord, dans l'ordre de l'écran, puis les changements à la main, du plus
 * ancien au plus récent. Le dernier changement à la main l'emporte donc sur
 * toute marche écrite d'avance.
 */
export function priceAt(ladder: PriceLadder, rank: number, now: Date): PricePoint {
  let point: PricePoint = { priceCents: ladder.basePriceCents, rule: "base" };
  for (const step of ladder.steps) {
    const reached =
      step.fromRank === null ? step.fromAt !== null && step.fromAt <= now : rank >= step.fromRank;
    if (reached) {
      point = { priceCents: step.priceCents, rule: ruleOf(step) };
    }
  }
  return point;
}

/**
 * Le prix de `count` places prises ensemble après la place de rang `after` :
 * une prise à cheval sur une marche paie les places d'avant au prix bas, les
 * suivantes au prix haut. Les places consécutives au même prix se regroupent.
 */
export function priceSlices(
  ladder: PriceLadder,
  after: number,
  count: number,
  now: Date,
): readonly PriceSlice[] {
  const slices: PriceSlice[] = [];
  for (let rank = after + 1; rank <= after + count; rank += 1) {
    const point = priceAt(ladder, rank, now);
    const last = slices.at(-1);
    if (last?.rule === point.rule && last.priceCents === point.priceCents) {
      slices[slices.length - 1] = { ...last, count: last.count + 1 };
    } else {
      slices.push({ ...point, count: 1 });
    }
  }
  return slices;
}

/** La marche qui vient : combien de places avant elle, et le prix d'après. */
export interface NextPrice {
  readonly after: number;
  readonly priceCents: number;
}

/**
 * **La prochaine marche** après le rang `reached` : la première, au nombre de
 * billets, qui change vraiment le prix. `null` : aucune ne le changera — une
 * marche qu'un prix à la main recouvre ne compte pas. Une marche datée n'est
 * pas annoncée.
 */
export function nextPrice(ladder: PriceLadder, reached: number, now: Date): NextPrice | null {
  const next = reached + 1;
  const { priceCents } = priceAt(ladder, next, now);
  const thresholds = ladder.steps
    .flatMap(({ fromRank }) => (fromRank !== null && fromRank > next ? [fromRank] : []))
    .sort((a, b) => a - b);
  for (const rank of thresholds) {
    const then = priceAt(ladder, rank, now).priceCents;
    if (then !== priceCents) {
      return { after: rank - next, priceCents: then };
    }
  }
  return null;
}

/**
 * Les marches écrites d'avance, remplacées par celles de l'écran, puis le
 * changement à la main : le nouveau remplace l'ancien, qui ne donnait plus
 * aucun prix. Il ne s'en garde donc qu'un, et une borne ou le nombre de
 * marches ne se heurte jamais à un prix que personne ne peut plus corriger.
 *
 * @throws {InvalidPriceStepError} une marche impossible, ou hors des bornes.
 */
export function stepsFrom(
  bounds: PriceBounds & { readonly basePriceCents: number },
  current: readonly PriceStep[],
  inputs: readonly PriceStepInput[],
  manual: ManualPrice | null,
  nextId: () => string,
): readonly PriceStep[] {
  const of = `Tarif « ${bounds.name} »`;
  const written = new Map(current.filter((s) => s.manualBy === null).map((s) => [s.id, s]));
  const kept = current.filter((step) => step.manualBy !== null);
  // Rejoué, le même prix à la main ne s'empile pas : il est déjà le dernier posé.
  const fresh = manual !== null && kept.at(-1)?.priceCents !== manual.priceCents ? manual : null;
  const steps = [
    ...inputs.map((input) => {
      if (input.id !== undefined && !written.delete(input.id)) {
        throw new InvalidPriceStepError(
          `${of} : cette marche n'est plus à l'échelle, rechargez la page.`,
        );
      }
      return writtenStep(input.id ?? nextId(), input, of);
    }),
    ...(fresh === null
      ? kept
      : [{ id: nextId(), fromRank: null, fromAt: fresh.at, ...manualOf(fresh) }]),
  ];
  if (bounds.basePriceCents === 0 && steps.length > 0) {
    throw new InvalidPriceStepError(
      `${of} : un tarif gratuit n'a pas d'échelle de prix. Donnez-lui d'abord un prix.`,
    );
  }
  if (steps.length > MAX_STEPS) {
    throw new InvalidPriceStepError(
      `${of} : une échelle compte ${String(MAX_STEPS)} marches au plus.`,
    );
  }
  assertStepsWithin(bounds, steps);
  return steps;
}

/** @throws {InvalidPriceStepError} une marche sort du plancher ou du plafond. */
export function assertStepsWithin(bounds: PriceBounds, steps: readonly PriceStep[]): void {
  const { floorCents, ceilingCents } = bounds;
  const outside = steps.find(
    ({ priceCents }) =>
      (floorCents !== null && priceCents < floorCents) ||
      (ceilingCents !== null && priceCents > ceilingCents),
  );
  if (outside !== undefined) {
    throw new InvalidPriceStepError(
      `Tarif « ${bounds.name} » : ${sayStep(outside)} sort des bornes du tarif ; ajustez la marche, le plancher ou le plafond.`,
    );
  }
}

/** « dès le 101e billet : 20,00 € », « dès 2026-12-18 22:00 : 25,00 € (à la main) ». */
export function sayStep(step: PriceStep): string {
  const when =
    step.fromRank === null
      ? `dès ${step.fromAt === null ? "?" : readable(step.fromAt)}`
      : `dès le ${String(step.fromRank)}e billet`;
  return `${when} : ${sayCents(step.priceCents)}${step.manualBy === null ? "" : " (à la main)"}`;
}

/** « 25,00 € ». */
export function sayCents(cents: number): string {
  return `${String(Math.trunc(cents / 100))},${String(cents % 100).padStart(2, "0")} €`;
}

function ruleOf(step: PriceStep): string {
  return `${step.manualBy === null ? "step" : "manual"}:${step.id}`;
}

function manualOf({ priceCents, by }: ManualPrice): Pick<PriceStep, "priceCents" | "manualBy"> {
  assertPrice(priceCents, "Le nouveau prix");
  return { priceCents, manualBy: by };
}

function writtenStep(id: string, input: PriceStepInput, of: string): PriceStep {
  const { fromRank, fromAt, priceCents } = input;
  if ((fromRank === null) === (fromAt === null)) {
    throw new InvalidPriceStepError(
      `${of} : une marche part d'un nombre de billets OU d'une date, l'un des deux.`,
    );
  }
  if (fromRank !== null && (!Number.isInteger(fromRank) || fromRank < 1 || fromRank > MAX_RANK)) {
    throw new InvalidPriceStepError(`${of} : le seuil d'une marche est un rang de billet, dès 1.`);
  }
  assertPrice(priceCents, `${of} : le prix d'une marche`);
  return {
    id,
    fromRank,
    fromAt: fromAt === null ? null : instantOf(fromAt),
    priceCents,
    manualBy: null,
  };
}

function assertPrice(priceCents: number, what: string): void {
  if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
    throw new InvalidPriceStepError(`${what} se donne en centimes entiers, dès 0.`);
  }
}
