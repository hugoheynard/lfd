/** Ce qui reçoit du texte, ou le cherche dans ses choix : une frappe y a déjà sa place. */
const TAKES_TYPING =
  'input, textarea, select, [contenteditable], [role=combobox], [role=listbox], [role=option], [role=menu], [aria-haspopup], [role=dialog], dialog';

/**
 * **Une frappe sans destination** : une douchette tape dans ce qui a le focus.
 * Après un clic sur un bouton ou dans le vide, sa frappe se perdrait, et son
 * « Entrée » presserait le bouton ; l'écran la ramène au champ de scan.
 *
 * Les touches qui font agir ou circuler (espace, Entrée, Tab, raccourcis) ne
 * sont jamais détournées.
 */
export function isStrayTyping(event: KeyboardEvent): boolean {
  const { key, target } = event;
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }
  return (
    key.length === 1 &&
    key !== ' ' &&
    !(target instanceof Element && target.closest(TAKES_TYPING) !== null)
  );
}
