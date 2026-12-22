/**
 * Propose un fichier **reçu du serveur** au téléchargement.
 *
 * Isolé ici parce que c'est la seule partie qui touche au DOM, et un service
 * qui la porterait ne serait plus testable sans navigateur. Il transporte des
 * octets que le serveur a produits et archivés : il ne fabrique aucun contenu.
 *
 * L'URL objet est révoquée après coup : sans ça, chaque téléchargement fuiterait
 * son blob jusqu'au rechargement de la page.
 */
export function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
