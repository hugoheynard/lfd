/**
 * Une lecture par identifiants, en paquets : le serveur en refuse plus de deux
 * cents à la fois, et une adresse trop longue ne passe pas. Les réponses
 * reviennent dans l'ordre des paquets ; un paquet en échec fait échouer le tout.
 */
export async function inBatches<T>(
  ids: readonly string[],
  read: (batch: readonly string[]) => Promise<readonly T[]>,
  size = 100,
): Promise<readonly T[]> {
  const batches = Array.from({ length: Math.ceil(ids.length / size) }, (_, index) =>
    ids.slice(index * size, (index + 1) * size),
  );
  return (await Promise.all(batches.map(read))).flat();
}
