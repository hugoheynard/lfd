/** La touche s'adresse-t-elle à un champ, qui a ses propres effacer et annuler ? */
export function isTyping({ target }: Event): boolean {
  return (
    target instanceof Element &&
    target.closest("input, textarea, select, [contenteditable], [role=combobox]") !== null
  );
}
