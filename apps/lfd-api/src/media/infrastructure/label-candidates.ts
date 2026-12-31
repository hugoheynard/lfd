import type { MediaPrismaService } from "../database/media-prisma.service.js";
import { labelsMatching } from "../domain/services/label-search.js";

/**
 * Les étiquettes du fonds qui répondent à la saisie, ou `null` quand on ne
 * cherche rien.
 *
 * Une lecture de plus par recherche : les étiquettes seules, sans les images.
 * Postgres ne sait ni ôter les accents ni tolérer une faute sans extension.
 * Résoudre AVANT la requête garde la pagination et le total en base.
 */
export async function labelCandidates(
  prisma: MediaPrismaService,
  q: string | undefined,
): Promise<readonly string[] | null> {
  if (q === undefined || q.trim() === "") {
    return null;
  }
  const rows = await prisma.mediaAsset.findMany({
    where: { name: { not: "" } },
    distinct: ["name"],
    select: { name: true },
  });
  return labelsMatching(
    rows.map((row) => row.name),
    q,
  );
}
