import type { ThirdPartyAppState } from "../entities/third-party-app.js";

/** La liste des applications tierces, pour son écran de réglage. */
export abstract class ThirdPartyAppListing {
  /** Par nom, sans casse ; `includeArchived` : les archivées aussi. */
  abstract listed(includeArchived: boolean): Promise<readonly ThirdPartyAppState[]>;
}
