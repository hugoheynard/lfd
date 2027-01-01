/** Par paquets : Postgres borne le nombre de paramètres d'une requête. */
export const HEAD_CHUNK = 5_000;
/** Plus petit : un bon y vient avec ses lignes et ses envois. */
export const DETAIL_CHUNK = 500;

/** Une lecture par paquet d'identifiants, l'une après l'autre : une transaction n'a qu'une connexion. */
export async function inChunks<Row>(
  ids: readonly string[],
  size: number,
  read: (chunk: string[]) => Promise<Row[]>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let start = 0; start < ids.length; start += size) {
    for (const row of await read(ids.slice(start, start + size))) {
      rows.push(row);
    }
  }
  return rows;
}
