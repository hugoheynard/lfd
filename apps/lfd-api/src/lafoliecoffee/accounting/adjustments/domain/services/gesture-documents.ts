import type { GestureDocument, GestureValue } from "../entities/adjustment-proposal.js";

/**
 * **Deux documents de geste disent-ils la même chose ?** — l'égalité de
 * valeur, l'ordre des clés ignoré. C'est ainsi que proposer compare le `seen`
 * envoyé par l'écran à celui que l'aperçu rend maintenant (§ 29 : « l'auteur
 * valide ce qu'il a vu »), sans savoir de quel geste il s'agit.
 */
export function sameDocument(left: GestureDocument, right: GestureDocument): boolean {
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) {
    return false;
  }
  return keys.every((key) => {
    const other = right[key];
    return other !== undefined && sameValue(left[key] ?? null, other);
  });
}

function sameValue(left: GestureValue, right: GestureValue): boolean {
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") {
    return left === right;
  }
  if (isList(left) || isList(right)) {
    return (
      isList(left) &&
      isList(right) &&
      left.length === right.length &&
      left.every((entry, index) => sameValue(entry, right[index] ?? null))
    );
  }
  return sameDocument(left, right);
}

function isList(value: GestureValue): value is readonly GestureValue[] {
  return Array.isArray(value);
}
