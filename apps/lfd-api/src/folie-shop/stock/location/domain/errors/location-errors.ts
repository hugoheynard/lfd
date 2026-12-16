import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";
import { namedList } from "../../../shared/domain/named-list.js";

/**
 * Les refus des emplacements et des adresses du stock
 * (`documentation/folie-shop/plan-stock.md`, § 5.1–5.2). Chaque message nomme
 * le cas et le geste de sortie : il est lu par l'équipe de l'entrepôt, sans
 * le code sous les yeux.
 */

export class StockLocationNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.stock_location.not_found",
      `L'emplacement « ${id} » n'existe pas : rechargez la liste des emplacements.`,
    );
  }
}

export class StockBinNotFoundError extends ResourceNotFoundError {
  constructor(location: string, binId: string) {
    super(
      "folie_shop.stock_bin.not_found",
      `L'adresse « ${binId} » n'existe pas dans l'emplacement « ${location} » : rechargez ses adresses.`,
    );
  }
}

export class InvalidStockLocationNameError extends DomainError {
  constructor() {
    super(
      "folie_shop.stock_location.name_invalid",
      "Un emplacement a un nom : écrivez-le (ex. « Entrepôt de Lyon », « Boutique Bellecour »), 80 caractères au plus.",
    );
  }
}

export class InvalidBinCodeError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.stock_bin.code_invalid",
      `« ${value} » n'est pas une adresse : écrivez-la en lettres et chiffres, avec des tirets, points ou barres pour séparer allée, étagère et niveau (ex. A-03-2), 32 caractères au plus.`,
    );
  }
}

/**
 * @param code `null` quand c'est la base qui a refusé (deux saisies
 *        simultanées) : on sait que le code est pris, pas lequel.
 */
export class BinCodeTakenError extends BusinessError {
  constructor(location: string, code: string | null) {
    super(
      "folie_shop.stock_bin.code_taken",
      code === null
        ? `Cette adresse vient d'être ajoutée à « ${location} » par quelqu'un d'autre : rechargez ses adresses.`
        : `L'emplacement « ${location} » a déjà une adresse « ${code} », en service ou archivée : choisissez un autre code, ou rouvrez-la si elle est archivée.`,
    );
  }
}

/** L'en-ligne utilise les adresses de son entrepôt, et le transit n'a que la sienne. */
export class BinsNotAllowedError extends BusinessError {
  constructor(location: string, why: string) {
    super("folie_shop.stock_location.bins_not_allowed", `« ${location} » ${why}`);
  }
}

export class FoundingBinArchiveError extends BusinessError {
  constructor(location: string, code: string) {
    super(
      "folie_shop.stock_bin.founding",
      `L'adresse « ${code} » est celle avec laquelle « ${location} » est né : elle ne s'archive pas. Archivez plutôt l'emplacement, une fois vide.`,
    );
  }
}

export class BinHoldsStockError extends BusinessError {
  constructor(location: string, code: string) {
    super(
      "folie_shop.stock_bin.holds_stock",
      `L'adresse « ${code} » de « ${location} » porte encore des pièces : rangez-les ailleurs avant de l'archiver.`,
    );
  }
}

export class StockLocationNotActiveError extends BusinessError {
  constructor(location: string) {
    super(
      "folie_shop.stock_location.not_active",
      `L'emplacement « ${location} » est archivé : rien n'y entre ni n'en sort.`,
    );
  }
}

export class StockLocationNameTakenError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_location.name_taken",
      `Un autre emplacement en service s'appelle « ${name} » : renommez l'un des deux pour les distinguer.`,
    );
  }
}

/** Une quarantaine ou un en-ligne rouvert sans son entrepôt n'aurait nulle part où être. */
export class ArchivedHostError extends BusinessError {
  constructor(location: string, host: string) {
    super(
      "folie_shop.stock_location.host_archived",
      `« ${location} » est hébergé par « ${host} », qui est archivé : rouvrez d'abord l'entrepôt.`,
    );
  }
}

/** L'en-ligne et la quarantaine sont hébergés par un entrepôt en service. */
export class InvalidHostError extends BusinessError {
  constructor(host: string) {
    super(
      "folie_shop.stock_location.host_invalid",
      `« ${host} » n'est pas un entrepôt en service : un emplacement en ligne ou une quarantaine se rattache à un entrepôt actif.`,
    );
  }
}

export class OnlineAlreadyHostedError extends BusinessError {
  constructor(host: string) {
    super(
      "folie_shop.stock_location.online_already_hosted",
      `L'entrepôt « ${host} » héberge déjà un emplacement en ligne : un entrepôt n'en héberge qu'un. Allouez-lui du stock plutôt que d'en ouvrir un second.`,
    );
  }
}

export class TransitAlreadyOpenError extends BusinessError {
  constructor() {
    super(
      "folie_shop.stock_location.transit_already_open",
      "Le transit existe déjà : il n'y en a qu'un pour toute la société, et tous les transferts y passent.",
    );
  }
}

export class StockLocationHoldsStockError extends BusinessError {
  constructor(location: string) {
    super(
      "folie_shop.stock_location.holds_stock",
      `L'emplacement « ${location} » a encore des pièces ou des réservations : videz-le (transfert, inventaire) avant de l'archiver.`,
    );
  }
}

export class StockLocationHostsActiveError extends BusinessError {
  constructor(location: string, hosted: readonly string[]) {
    super(
      "folie_shop.stock_location.hosts_active",
      `L'entrepôt « ${location} » héberge encore ${hosted.map((name) => `« ${name} »`).join(" et ")} : archivez-les d'abord.`,
    );
  }
}

export class StockLocationAwaitsTransfersError extends BusinessError {
  constructor(location: string, references: readonly string[]) {
    super(
      "folie_shop.stock_location.awaits_transfers",
      `Des transferts vont vers « ${location} » (${namedList(references)}) : réceptionnez ceux qui sont partis et annulez les autres avant de l'archiver.`,
    );
  }
}

/** Une réception y servirait des précommandes : il n'y aurait plus où les servir. */
export class StockLocationPreorderedError extends BusinessError {
  constructor(location: string, skus: readonly string[]) {
    super(
      "folie_shop.stock_location.preordered",
      `Des précommandes sont ouvertes à « ${location} » (${namedList(skus)}) : fermez-les, et attendez que celles des clients soient servies ou relâchées avant de l'archiver.`,
    );
  }
}

export class TransitArchiveError extends BusinessError {
  constructor() {
    super(
      "folie_shop.stock_location.transit_archive",
      "Le transit ne s'archive pas : c'est par lui que passent tous les transferts de la société.",
    );
  }
}
