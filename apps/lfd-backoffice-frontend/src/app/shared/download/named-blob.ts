/** Un fichier rendu, et le nom que le serveur lui donne — `null` s'il n'en dit rien. */
export interface NamedBlob {
  readonly blob: Blob;
  readonly fileName: string | null;
}
