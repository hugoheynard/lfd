import {
  compareExact,
  fractionByBasisPoints,
  fromCents,
  roundToCents,
  type Exact,
} from "@lfd/money";
import {
  PRICE_STAGES,
  type PriceFloor,
  type PriceRule,
  type PriceStep,
  type RejectedRule,
} from "./price-rule.js";
import type { PricingContext, ResolvedPrice } from "./price-rule.js";
import { InvalidCanonicalPriceError } from "./pricing-errors.js";
import {
  applyRule as apply,
  mostAdvantageous,
  rejectionOf as rejection,
} from "./price-rule-application.js";
import { isCumulative, resolveCumulativeStage } from "./cumulative-promotions.js";
import { admissionOf, passesSeal } from "./mercuriale-seal.js";
import { applies, rejectionCauseOf, winnerOf } from "./specificity.js";
import { applyOneOffGesture, type OneOffGesture } from "./one-off-gesture.js";
import { ladderAsRule } from "./volume-ladder.js";
import { promotionRulesFor } from "./promotion-as-rule.js";
import type { AdmittedPromotion } from "../../promotions/domain/live-promotion.js";
import type { VolumeLadder } from "./volume-ladder.js";
import type { CompanyMercuriale } from "./entities/company-mercuriale.js";

/**
 * **La résolution de prix** — la fonction que tout le reste emballe.
 *
 * Pure : elle prend un prix canonique, des règles et un contexte, elle rend un
 * prix et sa trace. Aucune base, aucune horloge (l'instant est **dans** le
 * contexte), aucun réseau. C'est ce qui permet de l'éprouver en énumérant les
 * cas plutôt qu'en fabriquant un environnement — et c'est la seule pièce de tout
 * ce chantier dont la valeur ne dépend pas du transport.
 *
 * Trois décisions du 2026-08-17 y vivent :
 *
 * - **composition**, pas addition : chaque étage s'applique au prix sortant du
 *   précédent, donc −20 % puis −10 % font −28 % ;
 * - **un seul arrondi**, en fin de chaîne, la chaîne travaillant en rationnel ;
 * - **un plancher à deux formes**, fraction du canonique ou montant, dont le
 *   déclenchement est consigné plutôt qu'avalé.
 *
 * Une quatrième s'y est ajoutée le 2026-08-18 : **la mercuriale scelle**. Un
 * prix négocié posé à l'étage mercuriale rend les étages suivants transparents,
 * sauf pour une règle qui porte `stacksOverMercuriale`, ou une promotion que la
 * politique datée de la mercuriale accepte (2026-10-31, `mercuriale-seal.ts`). Auparavant la chaîne
 * composait jusqu'au bout, si bien qu'un compte au tarif négocié empochait AUSSI
 * la promotion publique — un cumul que personne n'avait décidé, qui ne se lisait
 * nulle part, et qui ne se découvrait qu'en comparant deux factures.
 *
 * @throws {InvalidCanonicalPriceError} prix canonique nul ou négatif.
 * @throws {InvalidAlterationError} grandeur d'altération non strictement positive.
 * @throws {AmbiguousPriceRulesError} deux règles également spécifiques dans un étage.
 * @throws {GestureBelowPriceLimitError} un geste ponctuel passerait sous la limite.
 * @throws {GesturePriceNotLowerError} un geste ponctuel ne baisse pas le prix.
 * @throws {GesturePriceAlreadyZeroError} un geste ponctuel sur un prix déjà nul.
 */
export function resolvePrice(
  canonicalMillicents: number,
  inputs: PriceInputs,
  context: PricingContext,
  floor: PriceFloor | null = null,
  gesture: OneOffGesture | null = null,
): ResolvedPrice {
  // 🔴 **L'assemblage est ICI, et c'est tout l'objet du changement.**
  //
  // Il vivait chez les appelants : chacun convertissait ses barèmes et sa
  // mercuriale en règles avant d'appeler. Le patron évitait de toucher le
  // pipeline, mais il déplaçait la charge — et un appelant qui oubliait un
  // étage ne recevait aucune erreur, il recevait un prix parfaitement
  // plausible. Deux l'ont oublié : le tableau de tarification, qui annonçait
  // 1,83924 € quand la caisse facturait 1,65532 €, et la projection, qui
  // rendait la courbe d'un client au tarif catalogue (vérifié le 2026-09-08).
  //
  // Dedans, l'oubli n'est plus exprimable : on ne peut pas ne pas passer ce
  // qu'on n'a pas le droit de ne pas passer.
  const { rules, dropped } = assembled(inputs, context);
  // Zéro est **accepté** : un article offert (échantillon, geste commercial
  // catalogué) est un cas réel, et le contrat de fil le permet déjà
  // (`nonnegative`). Seul le négatif est refusé — il n'a aucune lecture. La
  // première écriture refusait aussi zéro, par réflexe de rigueur : elle
  // cassait un chemin existant, celui d'une commande sans rien à encaisser.
  if (!Number.isInteger(canonicalMillicents) || canonicalMillicents < 0) {
    throw new InvalidCanonicalPriceError(canonicalMillicents);
  }

  const steps: PriceStep[] = [];
  // Les matériaux recalés AVANT l'assemblage y sont déjà : un barème ou une
  // mercuriale dont aucun palier n'est atteint ne devient pas une règle, donc la
  // boucle ci-dessous ne peut pas les voir.
  const rejected: RejectedRule[] = [...dropped];
  let running = fromCents(canonicalMillicents);
  let sealing: PriceRule | null = null;

  for (const stage of PRICE_STAGES) {
    // Le gagnant de l'étage se désigne D'ABORD, le SCELLEMENT décide ENSUITE
    // s'il agit. L'ordre compte : écarter les règles scellées avant l'arbitrage
    // laisserait une règle moins spécifique gagner un étage qu'elle avait
    // perdu, donc appliquerait une décision que l'éviction avait écartée.
    //
    // Les conditions d'application, elles, se filtrent ICI — `winnerOf` les
    // refiltre, sans effet. Le détour vaut la seule chose qu'il rend : à cet
    // instant, les PERDANTS de l'étage existent encore. Un cran plus loin il ne
    // reste que le gagnant, et dire quelle règle il a évincée demanderait de
    // refaire l'arbitrage ailleurs — ce que l'écran de tarification faisait, au
    // risque que les deux réponses divergent.
    const ofStage = rules.filter((rule) => rule.stage === stage);
    const applicable = ofStage.filter((rule) => applies(rule, context));

    // Ce qu'`applies` a refusé, avec la raison — rejouée prédicat par prédicat.
    // Nommer « seuil » tout ce qu'il refuse ferait dire « palier non atteint »
    // d'une promotion expirée, sur l'écran qu'on ouvre en litige.
    for (const rule of ofStage) {
      const cause = rejectionCauseOf(rule, context);
      if (cause !== null) {
        rejected.push(rejection(rule, cause));
      }
    }

    // Une promotion « Cumulable » applicable (plan des promotions, § 16.1) :
    // l'étage passe par sa chaîne. Sans elle, le chemin d'avant, intact.
    if (stage === "promotion" && applicable.some(isCumulative)) {
      const outcome = resolveCumulativeStage(applicable, context, running, sealing);
      running = outcome.running;
      steps.push(...outcome.steps);
      rejected.push(...outcome.rejected);
      continue;
    }

    const entering = running;
    const winner = winnerOf(applicable, context, (left, right) =>
      mostAdvantageous(left, right, entering),
    );
    if (winner === null) {
      continue; // Étage transparent : il laisse passer le prix entrant.
    }
    const losers = applicable.filter((rule) => rule.id !== winner.id);
    if (sealing !== null && !passesSeal(winner, sealing)) {
      // Scellé : la règle est écartée, et le fait est CONSIGNÉ plutôt qu'avalé.
      //
      // Les perdants de cet étage y passent aussi, et sous « évincée » : ils ont
      // perdu leur étage AVANT que le scellement ne se pose. Il n'y a ici aucune
      // barre de gagnant à décorer — c'est tout l'étage qui est transparent.
      rejected.push(rejection(winner, "sealed"));
      for (const loser of losers) {
        rejected.push(rejection(loser, "superseded"));
      }
      continue;
    }
    running = apply(running, winner);
    steps.push({
      stage,
      ruleId: winner.id,
      label: winner.label,
      ...(winner.labels === undefined ? {} : { labels: winner.labels }),
      scope: winner.scope,
      // Arrondi pour l'AFFICHAGE seulement : `running` reste exact et poursuit
      // la chaîne. Reprendre cette valeur arrondie serait l'arrondi par étage
      // qu'on cherche justement à éviter.
      resultMillicents: roundToCents(running),
      // Même source que les entrées `superseded` ci-dessous : une seule liste de
      // perdants, deux formes. `supersedes` s'affiche sur la barre du gagnant
      // (c'est là qu'un duel se dessine) et ne se persiste PAS ; la trace figée,
      // elle, garde ces mêmes règles dans `rejected`.
      supersedes: losers.map((rule) => ({ ruleId: rule.id, label: rule.label })),
    });
    for (const loser of losers) {
      rejected.push(rejection(loser, "superseded"));
    }
    if (stage === "mercuriale") {
      sealing = winner;
    }
  }

  const lowest = floorValue(floor, canonicalMillicents);
  const floored = lowest !== null && compareExact(running, lowest) < 0;
  const finalExact = floored && lowest !== null ? lowest : running;

  // **Zéro est le plancher de tout le système**, même sans limite posée.
  //
  // Une baisse en euros plus grande que le prix — « −5 € sur le catalogue »
  // appliqué à un croissant à 2 € — rendait −3,00 €. Ce cas-là ne peut pas se
  // refuser à la saisie : la règle est scopée, le canonique varie d'un article
  // à l'autre, et personne ne connaît le résultat avant de résoudre.
  //
  // Il ne se refuse pas non plus ICI par une exception : cette fonction est
  // celle qui facture, et lever ferait tomber le panier d'un client pour une
  // règle qu'il n'a pas écrite — ce qui est exactement ce qui se passait, en
  // pire, puisque le refus tombait plus loin, sur la ligne de commande, sans
  // que rien n'ait alerté sur l'écran de tarification.
  //
  // Le prix est donc ramené à zéro et le fait est CONSIGNÉ. Un article offert
  // est un cas réel du modèle (le canonique zéro est accepté) ; un article à
  // prix négatif n'en est pas un — ce serait un remboursement.
  const rounded = roundToCents(finalExact);
  const clampedToZero = rounded < 0;
  const chainUnitMillicents = clampedToZero ? 0 : rounded;

  const chained: ResolvedPrice = {
    basePriceMillicents: canonicalMillicents,
    steps,
    floored,
    clampedToZero,
    sealedByRuleId: sealing?.id ?? null,
    sealingAdmission: sealing === null ? null : admissionOf(sealing),
    // **Dérivé**, plus construit à part : deux listes tenues en parallèle
    // finissent par diverger d'un cas. Les vues vivantes qui le servent déjà ne
    // voient aucune différence.
    sealedRuleIds: rejected
      .filter((entry) => entry.cause === "sealed")
      .map((entry) => entry.ruleId),
    rejected,
    finalMillicents: chainUnitMillicents,
  };
  // Sans geste, le résultat est celui de la chaîne, au champ près.
  if (gesture === null) {
    return chained;
  }
  const gestured = applyOneOffGesture(gesture, running, lowest, chainUnitMillicents);
  return {
    ...chained,
    gesture: { ...gesture, chainUnitMillicents },
    finalMillicents: roundToCents(gestured),
  };
}

/**
 * **Tout ce qui peut agir sur ce prix**, sous la forme où c'est stocké.
 *
 * Les règles sont déjà filtrées par portée par l'appelant — lui seul sait quel
 * article il résout. Les barèmes et la mercuriale, en revanche, arrivent en
 * OBJET : ils dépendent d'une **mesure** que seul le contexte porte, et
 * `resolvePrice` la connaît. C'est cette asymétrie qui a coûté deux versions
 * d'un plan avant d'être vue.
 */
export interface PriceInputs {
  /** Les règles candidates pour cet article, tous étages confondus. */
  readonly rules: readonly PriceRule[];
  /**
   * Les barèmes qui visent cet article. Présentés à la quantité du contexte.
   *
   * 🔴 **Obligatoire, et un tableau vide est une DÉCLARATION.** Le champ a été
   * optionnel pendant une heure, le 2026-09-08, pour arranger l'appelant qui
   * n'en a pas — et c'était rouvrir la porte que ce type existe pour fermer :
   * un appelant peut oublier ce qu'il a le droit de ne pas écrire. Obligatoire,
   * il ne peut plus omettre, seulement dire `[]` — et ce `[]` se lit en
   * relecture, là où une absence ne se lit pas.
   */
  readonly ladders: readonly VolumeLadder[];
  /** La mercuriale du client, ou `null`. Présentée au palier de la mesure. */
  readonly mercuriale: CompanyMercuriale | null;
  /**
   * Les promotions du point LIGNE qui visent ce client à cet instant (`documentation/promotions/promotions.md`, § 2.2). Présentées à l'étage `promotion` par `promotionAsRule`, pour CET
   * article.
   *
   * 🔴 **Obligatoire, pour la même raison que `ladders`** : `[]` est une
   * déclaration — la source `legacy` n'en charge aucune, et le dit.
   */
  readonly promotions: readonly AdmittedPromotion[];
}

/**
 * Les règles, plus ce que les barèmes et la mercuriale valent **à cette
 * mesure**.
 *
 * Chacun rend **au plus une** règle : le palier est choisi ici, jamais laissé à
 * la résolution. Deux règles de même identifiant à un étage rendraient
 * l'arbitrage ambigu — c'était un 400 sur une commande de vingt.
 */
function assembled(
  inputs: PriceInputs,
  context: PricingContext,
): { rules: readonly PriceRule[]; dropped: readonly RejectedRule[] } {
  // Une promotion qui ne couvre pas l'article ne devient pas une règle, et
  // rien n'est consigné : une règle hors portée n'arrive pas ici non plus.
  const rules: PriceRule[] = [...inputs.rules, ...promotionRulesFor(inputs.promotions, context)];
  const dropped: RejectedRule[] = [];

  for (const ladder of inputs.ladders) {
    const rule = ladderAsRule(ladder, context);
    if (rule !== null) {
      rules.push(rule);
      continue;
    }
    // Un barème n'a qu'une raison de ne pas devenir une règle : la mesure
    // n'atteint aucun palier. La portée et l'audience ont été jugées au
    // chargement, et il ne porte rien d'autre.
    dropped.push({
      stage: "volume",
      ruleId: ladder.id,
      label: ladder.label,
      scope: ladder.scope,
      cause: "below_threshold",
    });
  }

  const { mercuriale } = inputs;
  const fromMercuriale = mercuriale?.asRuleFor(context) ?? null;
  if (fromMercuriale !== null) {
    rules.push(fromMercuriale);
  } else if (mercuriale?.missesTierFor(context) === true) {
    // 🔴 Et **seulement** dans ce cas. `asRuleFor` rend aussi `null` quand la
    // grille ne porte pas l'article — la mercuriale n'avait alors rien à en
    // dire, ce n'est pas une règle écartée.
    dropped.push({
      stage: "mercuriale",
      ruleId: mercuriale.id,
      label: mercuriale.label,
      scope: { type: "product", id: context.productSku },
      cause: "below_threshold",
    });
  }

  return { rules, dropped };
}

/**
 * Le plancher, ramené à une valeur exacte.
 *
 * La fraction se calcule **sur le canonique**, pas sur le prix courant : un
 * plancher qui suivrait le prix altéré descendrait avec lui, et ne planchérait
 * rien du tout.
 */
function floorValue(floor: PriceFloor | null, canonicalMillicents: number): Exact | null {
  if (floor === null) {
    return null;
  }
  return floor.mode === "amount"
    ? fromCents(floor.millicents)
    : fractionByBasisPoints(fromCents(canonicalMillicents), floor.bp);
}
