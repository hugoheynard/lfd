#!/usr/bin/env node
/**
 * Gate : un handler qui écrit un acte dont on devra répondre, le journalise.
 *
 * ## Pourquoi une porte, et pas la revue
 *
 * La traçabilité du PIM repose sur une discipline : le handler appelle
 * le journal de son bloc dans une `UnitOfWork`. Rien ne l'y oblige. Un handler neuf qui
 * l'oublie écrit sans trace — et ce manquement ne se voit NULLE PART : `tsc`
 * est content, les tests passent, l'écran fonctionne. Il ne se découvre que le
 * jour où quelqu'un demande « qui a changé ça », et où la réponse est un blanc
 * qu'on ne peut plus combler rétroactivement.
 *
 * C'est le pire profil pour une garantie : invisible tant qu'on ne s'en sert
 * pas, inutilisable le jour où l'on s'en sert.
 *
 * ## Ce que la porte vérifie exactement — deux zones, deux disciplines
 *
 * **Le référentiel** (`src/pim/**`) : tout `@CommandHandler` qui injecte un port
 * de dépôt (`*Repository`) doit AUSSI injecter le journal de SON bloc
 * (`PimJournal` au référentiel, `MediaJournal` à la médiathèque) et
 * `UnitOfWork`.
 * C'est un filet, pas une preuve : injecter le journal n'oblige pas à l'appeler
 * — mais le laissez-passer (`WriteTicket`), lui, l'oblige, et il est tenu par le
 * compilateur.
 *
 * **Les comptes clients** (`src/lafoliecoffee/account/**`) : tout handler — acte du
 * staff ou geste du client sur son propre compte, depuis le 2026-09-19 — doit
 * APPELER `publishTraced` — pas seulement injecter quelque chose. La
 * discipline y est différente parce que le besoin l'est : les faits des comptes
 * sont des actes nommés que l'événement porte déjà, là où ceux du référentiel
 * portent des diffs que seul le handler sait calculer. Le handler garde donc sa
 * ligne d'origine, et c'est l'événement qui dit ce qu'il inscrit.
 *
 * Et parce qu'une trace hors transaction n'engage à rien, ces handlers doivent
 * aussi injecter `UnitOfWork` — sauf à déclarer `@hors-transaction <raison>`,
 * qui se grep comme le reste. Ceux qui le font appellent un tiers d'abord — le
 * stockage objet, le fournisseur d'identité — et enfermer cet aller-retour
 * réseau dans une transaction de base serait pire que le trou qu'on
 * refermerait : le fait s'écrit après la réussite du tiers.
 *
 * ## L'échappatoire, et pourquoi elle est visible
 *
 * Un handler qui n'a légitimement rien à tracer déclare `@sans-journal <raison>`
 * dans son commentaire. Elle se grep, elle porte un motif, et elle se relit.
 * Une exception silencieuse serait indiscernable d'un oubli — c'est exactement
 * ce que cette porte existe pour empêcher.
 *
 * **L'équipe** (`src/staff/**`) : tout `@CommandHandler` doit APPELER
 * `journal.append` sous `UnitOfWork`, ou déléguer à `OpenStaffAccess` qui le
 * fait — cf. `STAFF_ZONE` plus bas.
 *
 * **L'argent** (`lafoliecoffee/order-waivers/**`, `lafoliecoffee/payments/**`, depuis le
 * 2026-09-19) : tout `@CommandHandler`, staff ou client, doit APPELER
 * `publishTraced` sous `UnitOfWork`, ou déléguer à une séquence partagée qui
 * le fait — cf. `MONEY_ZONES` plus bas.
 *
 * **Le catalogue B2B** (`lafoliecoffee/catalog/**`, depuis le 2026-09-19) : tout
 * `@CommandHandler` doit APPELER `publishTraced` sous `UnitOfWork` — cf.
 * `CATALOG_ZONE` plus bas.
 *
 * **Les paniers récurrents** (le bloc `recurring/**`) : même discipline — cf.
 * `RECURRING_ZONE` plus bas.
 *
 * **La société** (le bloc `legal-entities/**`) : même discipline — cf.
 * `LEGAL_ENTITIES_ZONE` plus bas.
 *
 * **La facture** (le bloc `invoicing/**`) : même discipline — cf.
 * `INVOICING_ZONE` plus bas.
 *
 * **Le fournil** (`production/**`, depuis le 2026-09-19) : tout
 * `@CommandHandler` doit APPELER `publishTraced` sous `UnitOfWork` — cf.
 * `PRODUCTION_ZONE` plus bas.
 *
 * **La livraison** (`delivery/**`, depuis le 2026-09-29) : même discipline —
 * cf. `DELIVERY_ZONE` plus bas.
 *
 * **L'argent** (`payment/**`, le bloc qui encaisse, depuis le 2026-11-10,
 * lot P1.b du plan M2) : `journal.append` sous `UnitOfWork`, dans le handler ou dans un
 * service audité pour lui-même — cf. `CARD_PAYMENT_SERVICES` plus bas.
 *
 * Usage : `pnpm gate journal-tracked` (branché en CI).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { FAIL, flag, lineAt } from "./lib/report.mjs";

const ROOT = process.cwd();
const SRC = join(ROOT, "apps", "lfd-api", "src");
const SKIP_DIRS = new Set(["__tests__", "node_modules", "dist", "client"]);

/**
 * **Les comptes clients** : TOUS les handlers de `lafoliecoffee/account`, depuis le
 * 2026-09-19 (lot 1 du plan du journal, tranche (c)).
 *
 * La zone a été bornée, jusque-là, aux handlers dont le NOM disait qu'un agent
 * agit sur le compte d'un tiers (`…ByStaff`, plus cinq gestes nommés en clair).
 * Ce filtre reposait sur une règle — « le client qui modifie son adresse
 * n'engage que lui » — que Hugo a levée ce jour-là (« tout doit être
 * journalisé », `documentation/journalisation/architecture-journalisation.md`
 * §3, décision 1) : un geste du client sur son propre compte journalise aussi,
 * **sans ses coordonnées**, sous le même nom que le geste staff jumeau.
 *
 * Sans tri par nom, un handler neuf de ce dossier — client ou staff — ne peut
 * plus y entrer sans journal : il journalise, ou il le déclare.
 */
const ACCOUNT_ZONE = "account";

/**
 * Les **réglages commerciaux** : ce qu'un client paie pour être livré, ce que
 * lui remise un retrait, à quelle heure sa commande bascule au lendemain.
 *
 * Tous leurs handlers sont concernés, sans exception de nom : ces modules
 * n'ont pas de chemin client — un client ne pose pas une zone de livraison. Là
 * où `lafoliecoffee/account` mêle les deux et doit trier, ici tout est staff.
 */
const SETTINGS_ZONES = ["delivery-zones", "pickup-addresses", "sites", "order-cutoffs"];

/**
 * **La vitrine** (2026-09-24, `documentation/commandes/boutique/boutique-rayon-layout.md`,
 * D6) : enregistrer la publie, et le fait `storefront.saved` est la SEULE
 * trace de qui a vidé un rayon — une vitrine se réécrit en bloc. Tous ses
 * handlers d'écriture sont staff ; sa route publique ne fait que lire.
 */
const STOREFRONT_ZONE = "storefront";

/**
 * **Les textes de la boutique** (2026-10-11,
 * `documentation/contenu-ecommerce/plan-textes-de-la-boutique.md`) : « Publier »
 * change ce que la boutique dit, et son fait `shop_copy.published` porte chaque
 * texte avant et après. Les brouillons, invisibles hors de l'éditeur, se
 * déclarent `@sans-journal`.
 */
const SHOP_COPY_ZONE = "shop-copy";

/**
 * **Les textes des e-mails** (2026-10-23,
 * `documentation/contenu-ecommerce/plan-textes-des-e-mails.md`, E2) : même
 * règle que la boutique — « Publier » et l'essai se tracent, les brouillons se
 * déclarent `@sans-journal`.
 */
const MAIL_COPY_ZONE = "copy";

/**
 * La tarification, elle, est tenue par le COMPILATEUR : ses dépôts d'écriture
 * exigent un `PricingAct` en paramètre, et un acte non fourni ne compile pas.
 * C'est plus fort que cette porte, et ça couvre règles, limites et barèmes.
 *
 * Restaient les engagements de volume — le seul objet tarifaire sans acte, donc
 * le seul que le compilateur ne garde pas. C'est celui-ci que la porte tient.
 */
const PRICING_ACT = /VolumeCommitmentHandler$/;

/**
 * **L'accès aux fonctionnalités** (2026-09-14) : fermer la boutique, la rouvrir,
 * exempter une adresse. Chaque geste décide qui peut commander, et la ligne qui
 * le porte est SUPPRIMÉE quand on revient en arrière — le journal est donc la
 * seule mémoire de « qui avait fermé, et depuis quand ».
 *
 * Tous ses handlers, sans tri par nom : le module n'a aucun chemin d'écriture
 * client. Zone à part plutôt qu'entrée de `SETTINGS_ZONES`, parce que ce n'est
 * pas un réglage commercial au sens de ce commentaire-là : il ne change aucun
 * prix, il ouvre ou ferme la vente.
 */
const FEATURE_ACCESS_ZONE = "feature-access";

/**
 * **Les notes du commercial** sur un compte client (2026-09-15, doc
 * `documentation/comptes-client/notes-du-commercial.md`). Une note se
 * supprime DÉFINITIVEMENT, photo comprise : le journal est la seule mémoire de
 * « qui a retiré cette note, et quand » — sans jamais en garder le contenu.
 *
 * Tous ses handlers, sans tri par nom : le module n'a aucun chemin client.
 */
const CLIENT_NOTES_ZONE = "client-notes";

/**
 * **L'équipe** (`src/staff/**`, 2026-09-18, plan
 * `documentation/staff/journalisation-staff/architecture-journal-de-l-annuaire.md` D3) : qui
 * entre dans le back-office, avec quels droits, et qui l'a décidé. Tous ses
 * handlers d'écriture, sans tri par nom — un membre de l'équipe n'y agit que
 * sur l'accès des autres, ou sur un réglage à lui qu'il déclare
 * `@sans-journal`.
 *
 * La discipline est celle du référentiel, pas celle des comptes : les faits de
 * l'annuaire portent des DIFFS (« un fait par changement réel ») que seul le
 * handler sait calculer. Il APPELLE donc `journal.append` lui-même, dans une
 * `UnitOfWork`.
 *
 * Une délégation est admise, et une seule : `OpenStaffAccess`, que l'invitation
 * et la création partagent. Elle n'est pas un chèque en blanc — la porte vérifie
 * que le service délégué journalise lui-même, sous unité de travail.
 */
const STAFF_ZONE = "staff";
const STAFF_DELEGATES = new Map([
  ["OpenStaffAccess", join("staff", "invitations", "open-staff-access.service.ts")],
]);

/**
 * **L'argent** (lot 1 du plan du journal, tranche (a), 2026-09-19) : la
 * surtaxe de retard, les dérogations d'heure limite, le RIB et le mandat.
 * Tous leurs handlers, sans tri par nom — et dans `payments`, ceux du client
 * comme ceux du staff : le client qui change son RIB change le compte que nous
 * débitons, et depuis la décision du 2026-09-19 son geste journalise aussi.
 *
 * La discipline est celle des actes nommés (`publishTraced` sous
 * `UnitOfWork`), avec une nuance : `payments` partage ses séquences entre le
 * chemin client et le chemin staff, et le handler y DÉLÈGUE (cf.
 * `MONEY_DELEGATES`).
 *
 * `loyalty` depuis le 2026-09-26 : un point de fidélité se convertit en bon
 * d'achat, c'est-à-dire en argent — chaque geste sur le livre ou sur un bon
 * se trace dans la transaction qui l'écrit.
 */
const MONEY_ZONES = ["order-waivers", "payments", "loyalty"];

/**
 * **Le bloc qui encaisse, à la racine** (`payment/`,
 * `documentation/payment/le-bloc-payment.md`) : un bloc de premier niveau, pas sous `src/lafoliecoffee/` —
 * `MONEY_ZONES` ne peut donc pas le viser. La zone couvre tout le bloc, la
 * carte, les liens et ses canaux. Sans dossier, elle est vide (garde
 * `existsSync` dans `ZONES`) au lieu de faire planter la porte.
 */
const CARD_PAYMENT_ZONE = join(SRC, "payment");

/**
 * **Les services de `payment/card` qui écrivent sur l'argent ET le journal**
 * (plan M2, §3.3 v9, lot P1.b, 2026-11-10) — l'exécuteur, le constat,
 * « Relancer ». Ils ne sont pas des `@CommandHandler` : le constat est appelé
 * par le webhook, l'exécuteur par trois portes, « Relancer » par la route ET
 * par le port `CardRefunds`. La porte les AUDITE eux-mêmes — chacun ouvre (ou
 * rejoint) son unité de travail (`uow.run(`) et journalise, directement ou par
 * un service de `CARD_PAYMENT_JOURNALS` ; un handler qui en injecte un est
 * tracé par lui.
 *
 * Sans cette table, la porte aurait exigé `publishTraced` dans des handlers
 * qui délèguent, ou serait restée aveugle à des services qui écrivent l'argent
 * sans être des handlers — exactement le trou que §4.1 nommait.
 */
const CARD_PAYMENT_SERVICES = new Map([
  [
    "CardRefundIssuancePreparation",
    join("payment", "card", "application", "refunds", "card-refund-issuance-preparation.ts"),
  ],
  [
    "CardRefundIssuanceRecorder",
    join("payment", "card", "application", "refunds", "card-refund-issuance-recorder.ts"),
  ],
  [
    "CardRefundObservation",
    join("payment", "card", "application", "refunds", "card-refund-observation.ts"),
  ],
  [
    "CardRefundRetrier",
    join("payment", "card", "application", "refunds", "card-refund-retrier.ts"),
  ],
]);

/**
 * Ce qui ÉCRIT le journal de `payment/card` par `Journal.append`, dans l'unité
 * de travail de son appelant — vérifié, comme les délégations d'ailleurs : le
 * fichier doit appeler `journal.append(`.
 */
const CARD_PAYMENT_JOURNALS = new Map([
  [
    "CardRefundEffectsWriter",
    join("payment", "card", "application", "refunds", "card-refund-effects.ts"),
  ],
]);

/**
 * Les séquences partagées de `payments` qui journalisent elles-mêmes, et le
 * fichier où la porte le VÉRIFIE — même geste que `STAFF_DELEGATES` : un nom
 * reconnu n'est pas un chèque en blanc. Le fichier doit appeler
 * `publishTraced(`, et ouvrir une unité de travail (`uow.run(`) ou appeler
 * l'une des `TRANSACTION_OPENERS`.
 *
 * ⚠️ `writeVoidingDraft` n'y est PAS, et c'est le cas qui a fait écrire cette
 * table : elle ne journalise que la révocation d'un brouillon, quand il y en a
 * un. Sans brouillon, un RIB changé par elle seule ne laissait aucune trace
 * (constaté le 2026-09-19). Elle ouvre la transaction ; elle ne vaut pas fait.
 */
const MONEY_DELEGATES = new Map([
  [
    "recordCompanyBankAccount",
    join("lafoliecoffee", "payments", "application", "commands", "record-company-bank-account.ts"),
  ],
  [
    "recordMandateOptions",
    join("lafoliecoffee", "payments", "application", "commands", "record-mandate-options.ts"),
  ],
  ["mintDraftMandate", join("lafoliecoffee", "payments", "application", "mint-mandate-support.ts")],
  [
    "attachProofToDraft",
    join("lafoliecoffee", "payments", "application", "mandate-proof-support.ts"),
  ],
  // Le gain d'une commande définitive, partagé par l'abonné et le rattrapage
  // de la fidélité (plan des points, D3, 2026-09-26) : il trace
  // `loyalty.points_earned` dans la transaction qui écrit la ligne.
  [
    "creditEarnedPoints",
    join("lafoliecoffee", "loyalty", "application", "services", "order-points-crediting.ts"),
  ],
  // Le même gain, par lot : le rattrapage de nuit et le crédit immédiat d'un
  // invité rattaché (plan bienvenue, lot A, 2026-10-11) passent par lui ; il
  // appelle `creditEarnedPoints`, donc trace dans la même transaction.
  [
    "creditPending",
    join("lafoliecoffee", "loyalty", "application", "services", "order-points-crediting.ts"),
  ],
  // Le bonus de bienvenue, partagé par les deux abonnés et la passe de nuit
  // (plan bienvenue, lot C, 2026-10-11) : il trace
  // `loyalty.welcome_bonus_credited` dans la transaction qui écrit la ligne.
  [
    "creditWelcomeBonus",
    join("lafoliecoffee", "loyalty", "application", "services", "welcome-bonus-crediting.ts"),
  ],
  // Le reliquat d'un bon consommé, partagé par la passation (commande sans
  // règlement) et le rattrapage de nuit (plan des points, C5, 2026-09-27) : il
  // trace `loyalty.voucher_remainder_issued` dans la transaction qui l'écrit.
  [
    "settleRemainder",
    join("lafoliecoffee", "loyalty", "application", "services", "loyalty-voucher-redeeming.ts"),
  ],
]);

/**
 * **Le catalogue B2B** (lot 1 du plan du journal, tranche (b), 2026-09-19) :
 * prix négocié, visibilité, mise en avant, validation d'une arrivée. Tous ses
 * handlers, sans tri par nom — ce sont tous des gestes du staff sur ce qui est
 * vendu, et à quel prix. Aucune délégation : chacun appelle `publishTraced`
 * lui-même (vérifié le 2026-09-19, cinq handlers).
 */
const CATALOG_ZONE = "catalog";

/**
 * **Les paniers récurrents** : ouvrir, suspendre, reprendre, déroger à une
 * échéance, arrêter. Tous des gestes du client, qui décident de ce qu'on
 * fabriquera et facturera sans qu'une commande soit repassée. Un BLOC entier
 * (`commandes/paniers-recurrents/les-paniers-recurrents.md`), d'où sa racine à part.
 */
const RECURRING_ZONE = "recurring";

/**
 * **La société qui vend et encaisse** (le bloc `legal-entities/**`,
 * `documentation/comptabilite/facturation/plan-legal-entities.md`, § 7) :
 * identité, compte créancier, gel du titulaire. Tout `@CommandHandler` y
 * APPELLE `publishTraced` sous `UnitOfWork`, comme les comptes clients : un
 * compte créancier changé sans trace change le compte que nos débiteurs ont
 * autorisé.
 */
const LEGAL_ENTITIES_ZONE = join(SRC, "legal-entities");

/**
 * **La facture** (le bloc `invoicing/**`,
 * `documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 7) :
 * réglages de l'émetteur, émission, règlement déclaré. Tout `@CommandHandler`
 * y APPELLE `publishTraced` sous `UnitOfWork` : une pièce comptable émise ou
 * un préfixe changé sans trace ne se reconstitue plus. Armée avant que le
 * premier handler y entre.
 */
const INVOICING_ZONE = join(SRC, "invoicing");

/**
 * **Le fournil** (lot 1 du plan du journal, tranche (d), 2026-09-19) : arrêter,
 * reprendre une journée, régler le contenant d'un article. Un BLOC entier, pas
 * un dossier de `b2b/` — d'où sa racine à part. Tous ses handlers, sans tri par
 * nom. Les gestes d'atelier (coches, bacs) et le colisage déclarent
 * `@sans-journal` avec leur raison (vérifié le 2026-09-19, onze handlers).
 */
const PRODUCTION_ZONE = "production";

/**
 * Les services du fournil qui journalisent eux-mêmes, et le fichier où la
 * porte le VÉRIFIE — même geste que `DELIVERY_DELEGATES`.
 * `WorkstationMapGesture` (postes du fournil, W1, 2026-11-16,
 * `documentation/fournil/les-postes-du-fournil.md`) porte le cycle commun aux cinq gestes
 * de la carte des postes — charger sous verrou, muter, sauver, journaliser —
 * dans l'unité de travail ; ses cinq handlers y délèguent.
 * `LineStepGestures` (`documentation/fournil/un-produit-sur-plusieurs-postes.md`,
 * § 2.3) porte de même le passage commun des trois gestes d'une étape —
 * cocher, mettre en rouge, décocher — et publie leur fait par `publishTraced`.
 */
const PRODUCTION_DELEGATES = new Map([
  [
    "WorkstationMapGesture",
    join(
      "production",
      "workstations",
      "application",
      "services",
      "workstation-map-gesture.service.ts",
    ),
  ],
  [
    "LineStepGestures",
    join("production", "atelier", "application", "services", "line-step-gestures.service.ts"),
  ],
]);

/**
 * Un handler du fournil trace, ou délègue à un service de `PRODUCTION_DELEGATES`
 * qui publie le fait — sous une unité de travail ouverte par le service, ou par
 * le handler quand celui-ci scelle son intention autour (`LineStepGestures`).
 */
function auditProduction(source, index, params, handler) {
  const delegate = [...PRODUCTION_DELEGATES.keys()].find((name) => params.includes(name));
  if (delegate === undefined) {
    return auditTraced(source, index, params, handler);
  }
  checked += 1;
  const service = readFileSync(join(SRC, PRODUCTION_DELEGATES.get(delegate)), "utf8");
  const traced =
    service.includes("publishTraced") &&
    (service.includes("uow.run(") || source.includes("uow.run("));
  return traced
    ? { traced: true }
    : { traced: false, missing: [`un ${delegate} qui journalise sous UnitOfWork`], handler };
}

/**
 * **La livraison** (2026-09-29, `preparer-la-tournee.md`, lot 2) :
 * ajouter, corriger, retirer, réactiver un véhicule, choisir le départ. Un
 * BLOC entier, comme le fournil. Tous ses handlers, sans tri par nom : un
 * véhicule retiré sans trace de qui l'a retiré est une question à laquelle
 * personne ne pourra répondre le jour d'une tournée manquée.
 */
const DELIVERY_ZONE = "delivery";

/**
 * Les services de la livraison qui journalisent eux-mêmes, et le fichier où la
 * porte le VÉRIFIE — même geste que `MONEY_DELEGATES`. `DeliveryBinOffice`
 * (K2b, 2026-10-04, `colisage/colisage.md`) porte la
 * déclaration, l'annulation et le partage d'un bac pour DEUX portes : les
 * routes de la livraison et `BinDesk`, que le colisage appelle. Ses trois
 * handlers y délèguent.
 */
const DELIVERY_DELEGATES = new Map([
  ["DeliveryBinOffice", join("delivery", "application", "delivery-bin-office.ts")],
]);

/** Un handler de la livraison trace, ou délègue à un service de `DELIVERY_DELEGATES` qui le fait. */
function auditDelivery(source, index, params, handler) {
  const delegate = [...DELIVERY_DELEGATES.keys()].find((name) => params.includes(name));
  if (delegate === undefined) {
    return auditTraced(source, index, params, handler);
  }
  checked += 1;
  const service = readFileSync(join(SRC, DELIVERY_DELEGATES.get(delegate)), "utf8");
  const traced = service.includes("publishTraced(") && service.includes("uow.run(");
  return traced
    ? { traced: true }
    : { traced: false, missing: [`un ${delegate} qui journalise sous UnitOfWork`], handler };
}

/** Ce qui ouvre l'unité de travail pour une délégation — sans journaliser pour elle. */
const TRANSACTION_OPENERS = new Map([
  [
    "writeVoidingDraft",
    join("lafoliecoffee", "payments", "application", "draft-mandate-voiding.ts"),
  ],
]);

/*
 * Il n'y a plus de dette déclarée. La liste `BACKLOG` a compté quatorze
 * handlers à la pose de la porte, vidée le 2026-08-25 ; elle a resservi le
 * 2026-09-19 pour six gestes du client dont le nom de fait n'était pas tranché,
 * vidée le jour même. Gardée vide, elle n'était plus qu'un mécanisme sans
 * objet : retirée ce jour-là. Un handler qu'on voudrait livrer avant de savoir
 * ce qu'il affirme se déclare `@sans-journal <raison>`, qui se relit.
 */

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) {
      continue;
    }
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      yield* walk(path);
    } else if (entry.endsWith(".ts")) {
      yield path;
    }
  }
}

/**
 * **Les ports d'écriture**, reconnus à leur signature et non à leur nom.
 *
 * Un port dont une méthode exige un `WriteTicket` écrit : c'est la définition
 * même du laissez-passer (`platform/journal/scoped-journal.ts`). Cette porte
 * reconnaissait les dépôts par une liste de noms — `*Repository`, puis
 * `MediaLibraryWriter` et `MediaLibrary` ajoutés à la main le jour où Hugo a
 * réclamé le journal de la médiathèque, qu'elle n'avait pas vu. Une liste en dur
 * est ce que cette porte reproche aux autres ; depuis le 2026-10-10, un port
 * neuf qui exige le ticket est audité sans qu'on touche à ce fichier.
 *
 * Lu sur les classes ABSTRAITES seulement : les adaptateurs qui les
 * implémentent ne s'injectent pas, et un handler qui reçoit un ticket en
 * paramètre n'est pas un port.
 */
const TICKET_PORTS = [...walk(SRC)].flatMap((path) => {
  const source = readFileSync(path, "utf8");
  if (!source.includes("WriteTicket")) {
    return [];
  }
  return (
    [...source.matchAll(/export abstract class (\w+)[^{]*\{([\s\S]*?)\n\}/gu)]
      // Un PARAMÈTRE typé `WriteTicket` : le journal, lui, en RENVOIE.
      .filter(([, , body]) => /[(,]\s*\w+\??\s*:\s*WriteTicket\b/u.test(body))
      .map(([, name]) => name)
  );
});

/** Le corps du constructeur d'une classe — ses dépendances injectées. */
function constructorParams(source, from) {
  const start = source.indexOf("constructor(", from);
  if (start === -1) {
    return null;
  }
  let depth = 0;
  for (let i = source.indexOf("(", start); i < source.length; i += 1) {
    if (source[i] === "(") {
      depth += 1;
    } else if (source[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(start, i);
      }
    }
  }
  return null;
}

const offenders = [];
let checked = 0;
let excused = 0;

/** Le corps d'un handler : de son décorateur au décorateur suivant. */
function handlerBody(source, index) {
  const next = source.indexOf("@CommandHandler(", index + 1);
  return source.slice(index, next === -1 ? source.length : next);
}

/**
 * Zone « dépôt + laissez-passer » — injecter le journal DU BLOC et l'unité de
 * travail.
 *
 * 🔴 **Le nom du journal est un PARAMÈTRE depuis le 2026-09-23**, et c'est ce
 * qui empêche cette porte de se désarmer. Elle cherchait littéralement
 * `PimJournal`, y compris dans la zone `media` — de sorte qu'au jour où la
 * médiathèque a pris son propre port (`MediaJournal`), la porte aurait exigé
 * d'elle le journal d'un bloc voisin. Elle aurait mordu, ce qui est déjà
 * mieux que se taire ; mais elle aurait mordu POUR la dépendance qu'on venait
 * de retirer.
 */
function auditWithTicket(journalName) {
  return (source, index, params, handler) => {
    // Un PORT D'ÉCRITURE, reconnu à ce qu'il exige un `WriteTicket` — plus
    // `*Repository` par nom, pour les dépôts du référentiel écrits avant le
    // laissez-passer. Cf. `TICKET_PORTS`.
    if (
      !/\b\w*Repository\b/.test(params) &&
      !TICKET_PORTS.some((port) => new RegExp(`\\b${port}\\b`).test(params))
    ) {
      return null;
    }
    checked += 1;
    const missing = [
      params.includes(journalName) ? null : journalName,
      params.includes("UnitOfWork") ? null : "UnitOfWork",
    ].filter(Boolean);
    return missing.length === 0 ? { traced: true } : { traced: false, missing, handler };
  };
}

/** La vérification commune : le fait est inscrit, et il l'est dans une transaction. */
function auditTraced(source, index, params, handler) {
  checked += 1;
  // L'appel se cherche dans le CORPS du handler, et nulle part ailleurs : la
  // fenêtre large qu'on utilisait au début attrapait le `publishTraced` du
  // handler PRÉCÉDENT quand deux vivent dans le même fichier — la porte était
  // alors verte pour un handler muet, ce qu'elle existe précisément pour
  // empêcher. La dispense, elle, se déclare dans le commentaire qui précède le
  // décorateur, là où on la lit.
  const body = handlerBody(source, index);
  const head = source.slice(Math.max(0, index - 1200), index);
  const missing = [
    body.includes("publishTraced") ? null : "un appel à publishTraced",
    params.includes("UnitOfWork") || head.includes("@hors-transaction") ? null : "UnitOfWork",
  ].filter(Boolean);
  return missing.length === 0 ? { traced: true } : { traced: false, missing, handler };
}

/** Zone de l'équipe : APPELER `journal.append`, dans une transaction — ou déléguer à un service qui le fait. */
function auditStaff(source, index, params, handler) {
  checked += 1;
  const body = handlerBody(source, index);
  const delegate = [...STAFF_DELEGATES.keys()].find((name) => params.includes(name));
  if (delegate !== undefined) {
    const service = readFileSync(join(SRC, STAFF_DELEGATES.get(delegate)), "utf8");
    const traced = service.includes("journal.append(") && service.includes("UnitOfWork");
    return traced
      ? { traced: true }
      : { traced: false, missing: [`un ${delegate} qui journalise sous UnitOfWork`], handler };
  }
  const missing = [
    body.includes("journal.append(") ? null : "un appel à journal.append",
    params.includes("UnitOfWork") ? null : "UnitOfWork",
  ].filter(Boolean);
  return missing.length === 0 ? { traced: true } : { traced: false, missing, handler };
}

/** Une délégation de `MONEY_DELEGATES` journalise-t-elle vraiment, sous unité de travail ? */
function delegateJournals(name) {
  const service = readFileSync(join(SRC, MONEY_DELEGATES.get(name)), "utf8");
  const opensTransaction =
    service.includes("uow.run(") ||
    [...TRANSACTION_OPENERS].some(
      ([opener, file]) =>
        service.includes(`${opener}(`) &&
        readFileSync(join(SRC, file), "utf8").includes("uow.run("),
    );
  return service.includes("publishTraced(") && opensTransaction;
}

/**
 * Zone de l'argent : APPELER `publishTraced` sous unité de travail — ou
 * déléguer à une séquence de `MONEY_DELEGATES` qui le fait.
 */
function auditMoney(source, index, params, handler) {
  const body = handlerBody(source, index);
  const delegate = [...MONEY_DELEGATES.keys()].find((name) => body.includes(`${name}(`));
  if (delegate === undefined) {
    return auditTraced(source, index, params, handler);
  }
  checked += 1;
  const head = source.slice(Math.max(0, index - 1200), index);
  const missing = [
    delegateJournals(delegate) ? null : `un ${delegate} qui appelle publishTraced sous UnitOfWork`,
    params.includes("UnitOfWork") || head.includes("@hors-transaction") ? null : "UnitOfWork",
  ].filter(Boolean);
  return missing.length === 0 ? { traced: true } : { traced: false, missing, handler };
}

/** Un journal de `CARD_PAYMENT_JOURNALS` écrit-il vraiment par `journal.append(` ? */
function cardPaymentJournalWrites(name) {
  return readFileSync(join(SRC, CARD_PAYMENT_JOURNALS.get(name)), "utf8").includes(
    "journal.append(",
  );
}

/**
 * Un service de `CARD_PAYMENT_SERVICES` : il ouvre (ou rejoint) l'unité de
 * travail, et journalise — lui-même, ou par un journal vérifié qu'il injecte.
 */
function cardPaymentServiceJournals(name) {
  const source = readFileSync(join(SRC, CARD_PAYMENT_SERVICES.get(name)), "utf8");
  const params = constructorParams(source, 0) ?? "";
  const journals =
    source.includes("journal.append(") ||
    [...CARD_PAYMENT_JOURNALS.keys()].some(
      (journal) => params.includes(journal) && cardPaymentJournalWrites(journal),
    );
  return source.includes("uow.run(") && journals;
}

/**
 * Zone de l'argent carte : un handler trace sous unité de travail (son corps
 * appelle `journal.append(` ou `publishTraced`, ou il injecte un journal de
 * `CARD_PAYMENT_JOURNALS`) — ou il délègue à un service de
 * `CARD_PAYMENT_SERVICES` qui le fait.
 */
function auditCardPayment(source, index, params, handler) {
  checked += 1;
  const delegate = [...CARD_PAYMENT_SERVICES.keys()].find((name) => params.includes(name));
  if (delegate !== undefined) {
    return cardPaymentServiceJournals(delegate)
      ? { traced: true }
      : { traced: false, missing: [`un ${delegate} qui journalise sous UnitOfWork`], handler };
  }
  const body = handlerBody(source, index);
  const head = source.slice(Math.max(0, index - 1200), index);
  const journals =
    body.includes("journal.append(") ||
    body.includes("publishTraced") ||
    [...CARD_PAYMENT_JOURNALS.keys()].some(
      (journal) => params.includes(journal) && cardPaymentJournalWrites(journal),
    );
  const missing = [
    journals ? null : "un appel à journal.append (ou un service de CARD_PAYMENT_SERVICES)",
    params.includes("UnitOfWork") || head.includes("@hors-transaction") ? null : "UnitOfWork",
  ].filter(Boolean);
  return missing.length === 0 ? { traced: true } : { traced: false, missing, handler };
}

/**
 * Les services de `CARD_PAYMENT_SERVICES` sont audités pour eux-mêmes, qu'un
 * handler les injecte ou non : `CardRefunds.retry` appelle « Relancer » sans
 * passer par la route.
 */
function auditCardPaymentServices() {
  if (!existsSync(CARD_PAYMENT_ZONE)) {
    return;
  }
  for (const [name, file] of CARD_PAYMENT_SERVICES) {
    checked += 1;
    if (!existsSync(join(SRC, file))) {
      offenders.push({
        file: join("apps", "lfd-api", "src", file),
        handler: name,
        missing: ["le fichier déclaré dans CARD_PAYMENT_SERVICES"],
      });
    } else if (!cardPaymentServiceJournals(name)) {
      offenders.push({
        file: join("apps", "lfd-api", "src", file),
        handler: name,
        missing: ["journal.append sous uow.run"],
      });
    }
  }
}

const ZONES = [
  { root: join(SRC, STAFF_ZONE), audit: auditStaff },
  { root: join(SRC, "pim"), audit: auditWithTicket("PimJournal") },
  // ▸ LA MÉDIATHÈQUE, sortie du référentiel le 2026-09-23. Sans cette ligne,
  //   ses écritures sortaient du périmètre en silence — et le journal qu'on
  //   venait de lui donner (Hugo : « le journal de la médiathèque, on le
  //   fait ») n'aurait plus rien garanti pour le geste suivant.
  //
  //   🔴 Et depuis que la MÉCANIQUE du laissez-passer est montée en
  //   `platform/`, ce bloc exige SON journal : `MediaJournal`. Exiger
  //   `PimJournal` ici reviendrait à faire tenir la porte pour la dépendance
  //   que le déménagement a supprimée.
  { root: join(SRC, "media"), audit: auditWithTicket("MediaJournal") },
  // ▸ LES ALLERGÈNES, sortis du référentiel (2026-12-22) : même raison.
  { root: join(SRC, "allergens"), audit: auditWithTicket("AllergensJournal") },
  // ▸ LE PLAN DE TABLE. La plupart de ses gestes passent par `PlanDesk` et
  //   `RoomDesk`, qui tracent : c'est le laissez-passer du dépôt qui les tient.
  { root: join(SRC, "seating"), audit: auditWithTicket("SeatingJournal") },
  {
    root: join(SRC, "lafoliecoffee", ACCOUNT_ZONE),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  },
  {
    root: join(SRC, "lafoliecoffee", STOREFRONT_ZONE),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  },
  {
    root: join(SRC, "lafoliecoffee", SHOP_COPY_ZONE),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  },
  {
    root: join(SRC, "mail", MAIL_COPY_ZONE),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  },
  ...SETTINGS_ZONES.map((zone) => ({
    root: join(SRC, "lafoliecoffee", zone),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  })),
  {
    root: join(SRC, "lafoliecoffee", FEATURE_ACCESS_ZONE),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  },
  {
    root: join(SRC, "lafoliecoffee", CLIENT_NOTES_ZONE),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  },
  ...MONEY_ZONES.map((zone) => ({ root: join(SRC, "lafoliecoffee", zone), audit: auditMoney })),
  ...(existsSync(CARD_PAYMENT_ZONE) ? [{ root: CARD_PAYMENT_ZONE, audit: auditCardPayment }] : []),
  {
    root: join(SRC, "lafoliecoffee", CATALOG_ZONE),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  },
  {
    root: join(SRC, RECURRING_ZONE),
    audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
  },
  ...(existsSync(LEGAL_ENTITIES_ZONE)
    ? [
        {
          root: LEGAL_ENTITIES_ZONE,
          audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
        },
      ]
    : []),
  ...(existsSync(INVOICING_ZONE)
    ? [
        {
          root: INVOICING_ZONE,
          audit: (source, index, params, handler) => auditTraced(source, index, params, handler),
        },
      ]
    : []),
  {
    root: join(SRC, PRODUCTION_ZONE),
    audit: (source, index, params, handler) => auditProduction(source, index, params, handler),
  },
  {
    root: join(SRC, DELIVERY_ZONE),
    audit: (source, index, params, handler) => auditDelivery(source, index, params, handler),
  },
  {
    root: join(SRC, "lafoliecoffee", "pricing"),
    audit: (source, index, params, handler) =>
      PRICING_ACT.test(handler) ? auditTraced(source, index, params, handler) : null,
  },
];

for (const zone of ZONES) {
  for (const file of walk(zone.root)) {
    const source = readFileSync(file, "utf8");
    let index = source.indexOf("@CommandHandler(");
    while (index !== -1) {
      const params = constructorParams(source, index);
      const named = /export class (\w+)/.exec(source.slice(index)) ?? [];
      const handler = named[1] ?? "?";
      const verdict = params === null ? null : zone.audit(source, index, params, handler);
      if (verdict !== null) {
        const head = source.slice(Math.max(0, index - 1200), index);
        if (head.includes("@sans-journal")) {
          excused += 1;
        } else if (!verdict.traced) {
          offenders.push({
            file: relative(ROOT, file),
            line: lineAt(source, index),
            handler,
            missing: verdict.missing,
          });
        }
      }
      index = source.indexOf("@CommandHandler(", index + 1);
    }
  }
}

auditCardPaymentServices();

if (offenders.length > 0) {
  console.error(`\n${FAIL} Handlers qui écrivent SANS journaliser :\n`);
  for (const offender of offenders) {
    flag({
      file: offender.file,
      line: offender.line,
      message: `${offender.handler} — manque ${offender.missing.join(" + ")}`,
    });
  }
  console.error(
    "\nUn handler qui écrit sans trace ne se voit nulle part : tsc est content,\n" +
      "les tests passent, l'écran fonctionne. Ça se découvre le jour où l'on\n" +
      "demande « qui a changé ça » — et ce jour-là, le blanc ne se comble plus.\n\n" +
      "Soit il journalise — le journal de son bloc + `UnitOfWork`,\n" +
      "`publishTraced` sous unité de travail pour un acte nommé (compte,\n" +
      "panier, catalogue, argent — ou une séquence de `MONEY_DELEGATES`),\n" +
      "`journal.append` sous unité de travail dans l'équipe — soit il\n" +
      "déclare `@sans-journal <raison>` dans son commentaire : visible,\n" +
      "motivée, relisible.\n",
  );
  process.exit(1);
}

console.log(
  `✓ journal-tracked : ${checked - excused}/${checked} handler(s) écrivant sont tracés.` +
    (excused > 0 ? `\n  Dispensés : ${excused}, motif déclaré.` : ""),
);
