import type { PrismaService } from "../../platform/database/prisma.service.js";

/**
 * **L'accès de la médiathèque à la base — et rien qu'à SA table.**
 *
 * 🔴 Même mécanique et même raison que `PimPrismaService` : une base unique, un
 * seul client, et une **surface énumérée** qui dit ce que ce bloc atteint.
 * Aliaser le client complet rendrait `product`, `company`, `order` et les
 * autres lisibles depuis n'importe quel dépôt de la médiathèque — un mur tombé
 * sans que personne ne l'écrive.
 *
 * Ici, la surface tient en TROIS lignes, et c'est exactement ce qu'on voulait
 * démontrer : la bibliothèque ne connaît QUE ce qui est à elle — ses images, leurs
 * séries, et les dépôts qu'elle a refusés. Elle ne lit ni `product_media` ni
 * `category_media` — ce sont les tables des porteurs, et elle leur pose la
 * question par `MediaCarriers`.
 *
 * ⚠️ Elle n'emprunte pas `PimPrismaService` : passer par la surface du
 * référentiel lui ouvrirait tous les modèles que celle-ci déclare.
 */
export abstract class MediaPrismaService {
  abstract readonly mediaAsset: PrismaService["mediaAsset"];
  /** L'historique des dépôts refusés — des TENTATIVES, pas des images. */
  abstract readonly mediaUploadFailure: PrismaService["mediaUploadFailure"];
  /** Les séries du fonds (2026-10-10) — un regroupement d'images. */
  abstract readonly mediaSeries: PrismaService["mediaSeries"];
}
