/**
 * Ce qui distingue chaque taille : « 4 personnes » dans « Galette des rois
 * 4 personnes ». Le début commun à tous les noms, mot à mot, est déjà le titre
 * de la page. Un seul article, ou un nom qui n'ajoute rien, garde son nom entier.
 */
export function sizeLabels(names: readonly string[]): readonly string[] {
  if (names.length < 2) {
    return names;
  }
  const words = names.map((name) => name.split(' '));
  const first = words[0] ?? [];
  let shared = 0;
  while (shared < first.length && words.every((parts) => parts[shared] === first[shared])) {
    shared += 1;
  }
  return names.map((name, index) => (words[index] ?? []).slice(shared).join(' ') || name);
}
