/**
 * **Le site public de Folie Event**, où mène le lien « mes billets » de ses
 * e-mails (`plan-e2.md`, § 5.2) : `<origine>/billets#<jeton>`. Le fragment ne
 * part jamais au serveur du site ; l'écran l'envoie dans un en-tête.
 */
export abstract class FolieEventSite {
  /** L'origine du site, sans barre finale ; `null` : pas configurée, pas de lien. */
  abstract origin(): string | null;
}
