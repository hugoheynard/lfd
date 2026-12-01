/**
 * **Un lot partirait-il tel quel ?** Une ligne au moins. Une société sans
 * mandat ne le retient pas (Hugo, 2026-12-01 : « on ne bloque pas tout le
 * monde ») : ses bons sont écartés `no_mandate`, restent dus, et le lot
 * suivant les reprend — le lot la nomme pour qu'on fasse signer le mandat.
 *
 * La SEULE écriture de la règle : l'agrégat la lit pour refuser le dépôt, le
 * rendu du fichier pour poser le bandeau de brouillon, et les lecteurs pour
 * l'écran et le téléchargement.
 */
export function isBatchDepositable(lineCount: number): boolean {
  return lineCount > 0;
}
