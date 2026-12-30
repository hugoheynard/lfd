import type { PrismaClient } from "../../platform/database/client/client.js";
import { CLIENT_RAISON_SOCIALE } from "./client.seed.js";
import { dropSitelessPickups } from "./siteless-pickups.seed.js";
import { SEEDED_POINT_LABELS, SEEDED_ZONE_LABELS } from "./station.seed.js";
import { dropOrderRestrictedChildren } from "./order-restricted-children.seed.js";
import { dropInHouseRestrictedRows } from "./in-house-restricted-rows.seed.js";

/**
 * ⚠️ **Remet la base sur ce que le seed déclare.** Destructif, et c'est tout ce
 * qu'il fait : il ne sème rien.
 *
 * Deux coupes, et deux seulement :
 *
 * 1. **les clients** — toute société et toute personne autres que le client de
 *    référence, avec ce qui leur appartient ;
 * 2. **la station** — tout point de retrait et toute zone que `station.seed.ts`
 *    ne déclare pas.
 *
 * ## Pourquoi la station aussi
 *
 * Parce qu'un poste accumule des points de retrait d'essai, et qu'ils ne sont
 * pas inertes : un point sans horaires déclarés ouvre le choix de créneau sur un
 * écran vide, et deux points marqués « par défaut » font présélectionner
 * n'importe lequel des deux. La station est un décor de vente ; un décor faux se
 * lit comme un produit cassé.
 *
 * 3. **les décisions tarifaires** — toute règle de prix et tout barème de
 *    volume. Aucune n'est semée : elles s'accumulent à la main, écran après
 *    écran, et elles ne sont pas inertes non plus.
 *
 * ## Pourquoi les décisions tarifaires, alors qu'il les épargnait
 *
 * _(2026-09-08 — ce paragraphe disait l'inverse.)_ Un poste finissait avec une
 * promotion produit à −12 %, une promotion de rayon à −8 %, un geste global à
 * −2 % et un **barème de volume à −10 % dès la première pièce**, tous posés en
 * essayant des écrans. Composés, ils faisaient payer un croissant 1,66 € au
 * lieu de 2,13 € — et plus personne ne pouvait lire ce qu'une mercuriale
 * ajoutait, puisque le tarif de départ n'était déjà plus celui du catalogue.
 *
 * Une décision tarifaire d'essai n'est pas un décor : c'est un prix. Un poste
 * qui en garde de vieilles ment sur ce que la caisse ferait.
 *
 * ⚠️ **Les LIMITES sont épargnées** (`price_floors`), pro comme publiques, et
 * c'est délibéré : ce sont des garde-fous, pas des remises. Les retirer
 * supprimerait la protection que l'écran affiche, et le poste cesserait de
 * refuser ce que la production refuse.
 *
 * 4. **les retraits sans site** — toute commande de retrait passée avant que
 *    la commande fige son site (S2), quel que soit son client : la base de
 *    développement est ainsi entièrement à la norme (`siteless-pickups.seed.ts`,
 *    2026-10-14).
 *
 * ## Ce qu'il NE touche pas
 *
 * Le catalogue, le référentiel PIM, les heures limites, l'annuaire du staff, et
 * les **limites de marge**. Ni aucun point ni aucune zone que le seed déclare :
 * le semis les repose à l'identique.
 *
 * ## Ce qui se regénère
 *
 * `pnpm seed:growth` repose le corpus synthétique — les écrans de démarchage, de
 * cohortes et de pertes en ont besoin. Rien de ce que ce module supprime n'est
 * irremplaçable ; c'est la condition pour qu'il ait le droit d'exister.
 */

/** Ce que la coupe a emporté — de quoi le dire à qui l'a demandée. */
export interface ResetReport {
  readonly companies: number;
  readonly people: number;
  readonly pickupPoints: number;
  readonly zones: number;
  /** Règles de prix retirées — promotions, gestes, mercuriales d'essai. */
  readonly priceRules: number;
  /** Barèmes de volume retirés. */
  readonly volumeLadders: number;
  /** Retraits sans site retirés (`siteless-pickups.seed.ts`). */
  readonly sitelessPickups: number;
  /** Retraits sans site gardés : une pièce comptable les désigne. */
  readonly sitelessPickupsKept: number;
}

export async function resetToSeed(prisma: PrismaClient): Promise<ResetReport> {
  // Visée par sa RAISON SOCIALE : la référence (`C-XXXXXX`) est générée par le
  // domaine à la création, donc inconnue d'un module qui n'a pas semé.
  const kept = await prisma.company.findFirst({
    where: { raisonSociale: CLIENT_RAISON_SOCIALE },
    select: { id: true },
  });
  if (kept === null) {
    throw new Error(
      `Société « ${CLIENT_RAISON_SOCIALE} » absente : rien ne serait épargné. Semer d'abord.`,
    );
  }

  const companyIds = (
    await prisma.company.findMany({ where: { id: { not: kept.id } }, select: { id: true } })
  ).map((company) => company.id);
  // **Toute personne qui n'est pas membre du client gardé.**
  //
  // 🔴 Ce filtre ne visait d'abord que les membres d'une société supprimée. Il
  // laissait derrière lui 44 personnes SANS société et leurs 94 commandes
  // personnelles — le parcours « zéro friction », où la commande n'appartient
  // qu'au client connecté. Ce sont des clients comme les autres ; les épargner
  // rendait le compte de sociétés juste et la base toujours fausse.
  //
  // Le staff vit dans une autre table (`StaffUser`) et n'est jamais visé.
  const userIds = (
    await prisma.user.findMany({
      where: { memberships: { none: { companyId: kept.id } } },
      select: { id: true },
    })
  ).map((user) => user.id);

  await wipe(prisma, companyIds, userIds);
  const station = await trimStation(prisma);
  const pricing = await trimPricing(prisma);
  const siteless = await dropSitelessPickups(prisma);
  return {
    companies: companyIds.length,
    people: userIds.length,
    ...station,
    ...pricing,
    sitelessPickups: siteless.removed,
    sitelessPickupsKept: siteless.keptInAccounting,
  };
}

/**
 * Retire **toutes** les décisions tarifaires : règles et barèmes.
 *
 * Toutes, y compris les mercuriales : un rechargement qui en laisserait une
 * rendrait le cas « client sans tarif négocié » inéprouvable, alors que c'est
 * le cas de départ de tout nouveau compte.
 *
 * Le **journal** part avec elles. Il est append-only par nature et on ne
 * l'efface nulle part ailleurs — mais il n'y a pas de fait à préserver ici :
 * ses lignes décrivent des règles qui n'existent plus, sur une base de
 * démonstration. Les garder ferait un journal qui raconte une histoire dont
 * aucun sujet n'est là.
 *
 * ⚠️ Aucune commande n'en dépend : le prix qu'une ligne a payé est **figé sur
 * elle**, avec sa trace. Retirer la règle ne rend donc aucune facture muette —
 * c'est toute la raison d'être de ce figeage.
 */
async function trimPricing(
  prisma: PrismaClient,
): Promise<{ priceRules: number; volumeLadders: number }> {
  await prisma.pricingEvent.deleteMany();
  const rules = await prisma.priceRule.deleteMany();
  const ladders = await prisma.volumeLadder.deleteMany();
  // Les engagements de volume pointent une société : ils sont déjà partis avec
  // elles, sauf ceux du client gardé. Ils se rattachent aux barèmes qu'on vient
  // de retirer, donc ils n'ouvrent plus rien.
  await prisma.volumeCommitment.deleteMany();
  return { priceRules: rules.count, volumeLadders: ladders.count };
}

/**
 * Supprime, **enfants d'abord**.
 *
 * Les FK `Restrict` — Address, Order — exigent la suppression
 * explicite ; Membership et OrderLine cascadent. L'ordre n'est pas une
 * précaution : c'est la seule séquence que Postgres accepte.
 */
async function wipe(prisma: PrismaClient, companyIds: string[], userIds: string[]): Promise<void> {
  const subjects = [...companyIds, ...userIds];
  await prisma.activityEvent.deleteMany({ where: { subjectId: { in: subjects } } });
  await prisma.leadScore.deleteMany({ where: { subjectId: { in: subjects } } });
  await prisma.accountAlert.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.accountAlertOverride.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.companyTermination.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.supportRequest.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.orderCutoffWaiver.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.orderDraft.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.particularOrderDraft.deleteMany({ where: { buyerUserId: { in: userIds } } });
  await prisma.paymentMandate.deleteMany({ where: { companyId: { in: companyIds } } });
  // La fiche Chorus pointe la société en `Restrict`.
  await prisma.companyChorusRouting.deleteMany({ where: { companyId: { in: companyIds } } });
  // Le service Chorus d'une société qui commande la pointe aussi.
  await prisma.companyChorusService.deleteMany({ where: { companyId: { in: companyIds } } });
  // Le réglage de la référence de commande du client la pointe aussi.
  await prisma.companyExternalOrderNumber.deleteMany({ where: { companyId: { in: companyIds } } });
  // Le réglage « peut demander une facture à part » aussi.
  await prisma.companySeparateInvoiceChoice.deleteMany({
    where: { companyId: { in: companyIds } },
  });
  // Le carnet du commercial pointe la société (clé `Restrict`) ; ses notes
  // suivent en cascade. Absent jusqu'au 2026-09-29 : une société d'essai dotée
  // d'un carnet faisait échouer tout le rechargement sur la clé étrangère.
  await prisma.clientNotebook.deleteMany({ where: { companyId: { in: companyIds } } });
  // Les avis au principal pointent la société en `Restrict` : à vider avant
  // elle, comme les commandes qui la nomment PRINCIPAL (2026-10-20).
  await prisma.subAccountNoticeRule.deleteMany({
    where: { principalCompanyId: { in: companyIds } },
  });
  await prisma.subAccountNoticeSetting.deleteMany({
    where: { principalCompanyId: { in: companyIds } },
  });
  // La carte d'un sous-compte pointe la société, ses entrées pointent la
  // carte (clés `Restrict`) : les entrées, puis la carte, avant la société.
  await prisma.subAccountMenuEntry.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.subAccountMenu.deleteMany({ where: { companyId: { in: companyIds } } });
  // La carte commune des sites, même forme, clée par le principal.
  await prisma.principalSitesMenuEntry.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.principalSitesMenu.deleteMany({ where: { companyId: { in: companyIds } } });
  const ofOrders = {
    OR: [
      { companyId: { in: companyIds } },
      { principalCompanyId: { in: companyIds } },
      { placedByUserId: { in: userIds } },
    ],
  };
  await dropOrderRestrictedChildren(prisma, ofOrders);
  await prisma.order.deleteMany({ where: ofOrders });
  await dropHolderRestrictedRows(prisma, companyIds, userIds);
  await dropInHouseRestrictedRows(prisma, companyIds);
  // Les paniers récurrents (schéma `recurring`) ne pointent plus personne :
  // aucune cascade ne les vide, ils se vident ici, échéances et lignes avant
  // le panier (clés `Restrict` internes au schéma).
  const ofBaskets = {
    OR: [{ buyerUserId: { in: userIds } }, { companyId: { in: companyIds } }],
  };
  await prisma.occurrence.deleteMany({ where: { basket: ofBaskets } });
  await prisma.basketLine.deleteMany({ where: { basket: ofBaskets } });
  await prisma.basket.deleteMany({ where: ofBaskets });
  // Les préférences d'acheminement POINTENT sur les adresses : les délier avant
  // de supprimer, sinon la FK refuse et le message ne dit pas pourquoi.
  await prisma.company.updateMany({
    where: { id: { in: companyIds } },
    data: { preferredDeliveryAddressId: null, preferredPickupAddressId: null },
  });
  // Les procédures de livraison pointent leur adresse (clé `Restrict`) ; leurs
  // étapes suivent en cascade. Les clients de la journée de livraison en
  // portent depuis le 2026-09-29 — sans cette ligne, le rechargement suivant
  // échouait sur la clé étrangère.
  await prisma.deliveryProcedure.deleteMany({
    where: { address: { companyId: { in: companyIds } } },
  });
  await prisma.address.deleteMany({ where: { companyId: { in: companyIds } } });
  // Les périodes de suivi d'un sous-compte pointent DEUX sociétés (clés
  // `Restrict`) : absentes ici, une société suivie ou qui suit faisait échouer
  // tout le rechargement (« une ressource liée est introuvable », 2026-10-14).
  await prisma.companyFollow.deleteMany({
    where: { OR: [{ companyId: { in: companyIds } }, { parentId: { in: companyIds } }] },
  });
  await prisma.membership.deleteMany({
    where: { OR: [{ companyId: { in: companyIds } }, { userId: { in: userIds } }] },
  });
  // Le panier n'a pas de clé étrangère (schéma `cart`) : sans cette ligne, les
  // paniers des comptes semés survivraient à leur propriétaire.
  await prisma.shopCart.deleteMany({
    where: { OR: [{ companyId: { in: companyIds } }, { userId: { in: userIds } }] },
  });
  await prisma.company.deleteMany({ where: { id: { in: companyIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

/**
 * Retire les points de retrait et les zones que le seed ne déclare pas.
 *
 * Rien ne pointe vers ces lignes depuis une commande : une commande **fige un
 * instantané** des champs postaux du point (`orders.pickup_address`, en JSON),
 * précisément pour rester lisible quand le point change ou disparaît. Les
 * retirer ne rend donc aucune commande muette.
 *
 * La seule référence vivante est l'habitude d'acheminement d'une société, déliée
 * ici explicitement — la base la mettrait à `null` toute seule, mais un `SET NULL`
 * silencieux se découvre mal.
 */
async function trimStation(prisma: PrismaClient): Promise<{ pickupPoints: number; zones: number }> {
  await prisma.company.updateMany({
    where: { preferredPickupAddress: { label: { notIn: [...SEEDED_POINT_LABELS] } } },
    data: { preferredPickupAddressId: null },
  });
  // Un point ou une zone qu'une promotion nomme reste (plan des acheminements
  // à cocher, § 8.2, § 9) : le point par sa clé étrangère `RESTRICT`, la zone
  // parce que sa liaison partirait en cascade et laisserait la promotion
  // illisible. Les promotions ne sont pas coupées par ce module.
  // Un point d'essai part avec ses règles de réduction (des décisions
  // tarifaires, qui partent toutes) et ses tables de service sur place.
  const dropped = { label: { notIn: [...SEEDED_POINT_LABELS] }, promotionPoints: { none: {} } };
  await prisma.pickupDiscountRule.deleteMany({ where: { site: dropped } });
  await prisma.siteTable.deleteMany({ where: { site: dropped } });
  const points = await prisma.site.deleteMany({ where: dropped });
  const zones = await prisma.deliveryZone.deleteMany({
    where: { label: { notIn: [...SEEDED_ZONE_LABELS] }, promotionTargets: { none: {} } },
  });
  return { pickupPoints: points.count, zones: zones.count };
}

/**
 * Ce qui tient une société ou une personne en `RESTRICT` sans passer par une
 * commande : la fidélité (écritures, puis bons — un reliquat tient le bon dont
 * il est né, donc on retire les feuilles d'abord), les liens de paiement et
 * le formulaire de prélèvement. Après les commandes, qui tiennent les bons
 * qu'elles ont consommés.
 */
async function dropHolderRestrictedRows(
  prisma: PrismaClient,
  companyIds: string[],
  userIds: string[],
): Promise<void> {
  const held = { OR: [{ companyId: { in: companyIds } }, { userId: { in: userIds } }] };
  await prisma.loyaltyLedgerEntry.deleteMany({ where: held });
  for (;;) {
    const leaves = await prisma.loyaltyVoucher.deleteMany({
      where: { ...held, remainders: { none: {} } },
    });
    if (leaves.count === 0) {
      break;
    }
  }
  await prisma.paymentLink.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.companyCollectionForm.deleteMany({ where: { companyId: { in: companyIds } } });
}
