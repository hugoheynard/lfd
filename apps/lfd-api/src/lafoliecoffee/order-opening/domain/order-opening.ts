import type { OrderOpeningView } from "@lfd/contracts";
import type { OrderOpeningPatch } from "@lfd/contracts";

import type { StaffTrace } from "../../account/domain/value-objects/staff-trace.js";
import { firstServiceDayOf } from "./first-service-day.js";
import { publicOperationOf, type ChosenOperation } from "./public-operation-choice.js";

/** Le réglage sans sa trace : ce qu'une lecture rend et ce qu'un patch change. */
export interface OrderOpeningState {
  readonly ordersOpenToB2b: boolean;
  readonly ordersOpenToB2c: boolean;
  /** Le premier jour de service commandable, `AAAA-MM-JJ`, ou `null` (2026-10-28). */
  readonly firstServiceDayB2b: string | null;
  readonly firstServiceDayB2c: string | null;
  /** L'opération montrée et vendue seule aux particuliers ; absente ou `null` : tout le catalogue. */
  readonly b2cOperationKey?: string | null;
}

/**
 * **À qui la boutique prend des commandes**, tel qu'on l'écrit (Hugo,
 * 2026-10-09).
 *
 * Un réglage sans transition (CLAUDE.md §3.1), comme `DeliveryAvailability`. Ce
 * que cette classe garantit est la TRACE — un réglage posé porte son instant et son auteur, et ne se construit
 * qu'à partir de l'état courant : un patch qui ne dit rien d'une clientèle la
 * laisse telle quelle.
 *
 * Un premier jour commandable posé est un jour du calendrier
 * ({@link firstServiceDayOf}) ; `null` dans le patch le retire.
 *
 * Une opération choisie pour les particuliers doit pouvoir leur être montrée
 * ({@link publicOperationOf}) ; `null` leur rend tout le catalogue.
 *
 * Fermer aux deux est permis : c'est « la boutique ne prend plus de
 * commandes », et le staff saisit toujours.
 */
export class OrderOpening {
  private constructor(
    readonly ordersOpenToB2b: boolean,
    readonly ordersOpenToB2c: boolean,
    readonly firstServiceDayB2b: string | null,
    readonly firstServiceDayB2c: string | null,
    readonly b2cOperationKey: string | null,
    readonly at: Date,
    readonly author: StaffTrace,
  ) {}

  /**
   * L'état d'une lecture, les premiers jours et l'opération absents lus `null` :
   * le contrat les laisse facultatifs.
   */
  static stateOf(view: OrderOpeningView): OrderOpeningState {
    return {
      ordersOpenToB2b: view.ordersOpenToB2b,
      ordersOpenToB2c: view.ordersOpenToB2c,
      firstServiceDayB2b: view.firstServiceDayB2b ?? null,
      firstServiceDayB2c: view.firstServiceDayB2c ?? null,
      b2cOperationKey: view.b2cOperationKey ?? null,
    };
  }

  /**
   * L'état courant, modifié par les seuls champs présents du patch.
   *
   * `operation` : ce que le commerce sait de l'opération que le patch choisit ;
   * `null` ou absent = il ne la connaît pas. Ne se lit que si le choix change.
   *
   * @throws {InvalidFirstServiceDayError} un premier jour posé qui n'est pas un jour du calendrier.
   * @throws {PublicOperationRefusedError} une opération qu'on ne peut pas montrer aux particuliers.
   */
  static pose(input: {
    readonly current: OrderOpeningState;
    readonly patch: OrderOpeningPatch;
    readonly at: Date;
    readonly author: StaffTrace;
    readonly operation?: ChosenOperation | null;
  }): OrderOpening {
    const { current, patch } = input;
    return new OrderOpening(
      patch.ordersOpenToB2b ?? current.ordersOpenToB2b,
      patch.ordersOpenToB2c ?? current.ordersOpenToB2c,
      patch.firstServiceDayB2b === undefined
        ? current.firstServiceDayB2b
        : firstServiceDayOf(patch.firstServiceDayB2b),
      patch.firstServiceDayB2c === undefined
        ? current.firstServiceDayB2c
        : firstServiceDayOf(patch.firstServiceDayB2c),
      OrderOpening.choosesOperation(current, patch)
        ? publicOperationOf(patch.b2cOperationKey, input.operation ?? null)
        : (current.b2cOperationKey ?? null),
      input.at,
      input.author,
    );
  }

  /**
   * Le patch change-t-il ce que voient les particuliers ? Redire le choix en
   * place ne le rejuge pas : rejouer un geste ne se refuse pas.
   */
  static choosesOperation(
    current: OrderOpeningState,
    patch: OrderOpeningPatch,
  ): patch is OrderOpeningPatch & { readonly b2cOperationKey: string | null } {
    return (
      patch.b2cOperationKey !== undefined &&
      patch.b2cOperationKey !== (current.b2cOperationKey ?? null)
    );
  }

  /**
   * Le réglage posé diffère-t-il de `current` ? Un patch rejoué, ou qui
   * redit l'état courant, ne change rien : ni écriture, ni fait, ni purge.
   */
  changes(current: OrderOpeningState): boolean {
    return (
      this.ordersOpenToB2b !== current.ordersOpenToB2b ||
      this.ordersOpenToB2c !== current.ordersOpenToB2c ||
      this.firstServiceDayB2b !== current.firstServiceDayB2b ||
      this.firstServiceDayB2c !== current.firstServiceDayB2c ||
      this.b2cOperationKey !== (current.b2cOperationKey ?? null)
    );
  }
}
