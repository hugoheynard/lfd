/** Une liste se saisit, elle ne s'importe pas en masse : la borne du serveur. */
export const MAX_OFFER_RECIPIENTS = 500;

/** Une personne lue dans la liste collée. */
export interface PastedRecipient {
  readonly name: string;
  readonly email: string;
}

/** Ce que la liste collée donne : les personnes, et les lignes illisibles par leur numéro. */
export interface PastedList {
  readonly recipients: readonly PastedRecipient[];
  /** Numéros de ligne (à partir de 1), d'une ligne sans `;` ou sans l'un des deux. */
  readonly unreadable: readonly number[];
}

/**
 * **La liste collée, `nom;e-mail` par ligne.** Les lignes vides s'ignorent ;
 * la dernière `;` sépare le nom de l'adresse, pour qu'un nom en contienne une.
 * La forme d'une adresse ne se juge pas ici : le serveur la refuse dans ses
 * mots, avec la personne qu'il vise.
 */
export function pastedList(text: string): PastedList {
  const recipients: PastedRecipient[] = [];
  const unreadable: number[] = [];
  text.split(/\r?\n/u).forEach((line, index) => {
    if (line.trim() === '') {
      return;
    }
    const cut = line.lastIndexOf(';');
    const name = cut < 0 ? '' : line.slice(0, cut).trim();
    const email = cut < 0 ? '' : line.slice(cut + 1).trim();
    if (name === '' || email === '') {
      unreadable.push(index + 1);
      return;
    }
    recipients.push({ name, email });
  });
  return { recipients, unreadable };
}
