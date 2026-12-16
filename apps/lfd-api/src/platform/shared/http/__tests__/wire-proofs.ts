import "reflect-metadata";

import { MODULE_METADATA, PATH_METADATA } from "@nestjs/common/constants.js";
import type { Type } from "@nestjs/common";
import type { z } from "zod";

/**
 * **Ce qu'une route sert est ce que son contrat dit** — la preuve, au
 * compilateur (`pnpm typecheck:tests`).
 *
 * La porte `api-types` tient que les écrans typent leurs appels par un contrat ;
 * elle ne regarde pas l'API. Un contrat recopié à la main d'une vue dérive donc
 * sans rien rougir : le champ renommé compile des deux côtés, et l'écran lit
 * `undefined`. Ici la réponse d'un contrôleur, telle qu'elle part sur le fil,
 * s'assigne à son contrat, et le corps du contrat au schéma qui le reçoit.
 *
 * Une preuve est une fonction qu'on n'appelle **jamais** : son corps ne fait que
 * se typer.
 */
export type WireProofs = Readonly<Record<string, () => void>>;

type Scalar = string | number | boolean | null | undefined | void;

/** `JSON.stringify` lève sur un `bigint` : la route rendrait un 500. */
interface UnserialisedBigint {
  readonly "un bigint ne part pas en JSON : l'écrire en texte dans le contrôleur": true;
}

/** Ce qu'une valeur devient sur le fil : une date y est un texte, et rien n'y change plus. */
export type Wire<T> = T extends Scalar
  ? T
  : T extends Date
    ? string
    : T extends bigint
      ? UnserialisedBigint
      : T extends readonly (infer Item)[]
        ? readonly Wire<Item>[]
        : T extends object
          ? { readonly [K in keyof T]: Wire<T[K]> }
          : T;

/** Ce que la méthode `M` du contrôleur `C` répond, sur le fil. */
export type Answer<C, M extends keyof C> = C[M] extends (...args: never[]) => infer R
  ? Wire<Awaited<R>>
  : never;

type KeysOf<T> = T extends unknown ? keyof T : never;
type At<T, K> = T extends unknown ? (K extends keyof T ? T[K] : never) : never;
type ItemOf<T> = T extends readonly (infer Item)[] ? Item : never;

/**
 * Les clés que `A` porte et que `B` ignore, à toute profondeur. Sans elles, un
 * champ **facultatif** renommé passerait : TypeScript accepte une clé de trop,
 * et une clé facultative qui manque.
 */
export type Orphans<A, B> = A extends Scalar
  ? never
  : A extends readonly (infer Item)[]
    ? Orphans<Item, ItemOf<B>>
    : {
        [K in keyof A & string]-?: K extends KeysOf<B>
          ? Orphans<NonNullable<A[K]>, NonNullable<At<B, K>>>
          : K;
      }[keyof A & string];

/** Rien à dire sans orphelin ; sinon l'appel le nomme, et l'écart se lit au lieu de se taire. */
type Tolerated<O> = [O] extends [never] ? [] : [orphans: readonly O[]];

/** Une valeur qui n'existe que pour son type. */
function typed<T>(): T {
  throw new TypeError("une preuve de types ne s'exécute pas");
}

/** La réponse de `C.M`. */
export const answer = <C, M extends keyof C>(): Answer<C, M> => typed();

/** Un corps que l'écran envoie. */
export const payload = <Body>(): Body => typed();

/** La réponse tient dans le contrat, et n'en oublie aucune clé. */
export const serves =
  <Contract>() =>
  <View extends Contract>(_view: View, ..._: Tolerated<Orphans<Contract, View>>): void =>
    undefined;

/** Le corps du contrat est accepté par le schéma d'entrée, qui en connaît chaque clé. */
export const takes =
  <Schema extends z.ZodType>() =>
  <Body extends Wire<z.input<Schema>>>(
    _body: Body,
    ..._: Tolerated<Orphans<Body, z.input<Schema>>>
  ): void =>
    undefined;

/** Chaque route d'un module Nest, `Contrôleur.méthode` : ce que les preuves doivent couvrir. */
export function routesOf(module: Type): readonly string[] {
  const controllers = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) as readonly {
    readonly name: string;
    readonly prototype: object;
  }[];
  return controllers
    .flatMap(({ name, prototype }) =>
      Object.entries(Object.getOwnPropertyDescriptors(prototype))
        .filter(([method, descriptor]) => method !== "constructor" && isRoute(descriptor.value))
        .map(([method]) => `${name}.${method}`),
    )
    .sort();
}

function isRoute(handler: unknown): boolean {
  return typeof handler === "function" && Reflect.hasMetadata(PATH_METADATA, handler);
}
