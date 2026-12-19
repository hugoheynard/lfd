import { Injectable } from "@nestjs/common";

import { AppConfig } from "../../../../platform/config/app-config.js";
import { FolieEventSite } from "../domain/folie-event-site.js";

/** L'origine du site lue par `AppConfig` (`FOLIE_EVENT_SITE_URL`). */
@Injectable()
export class ConfigFolieEventSite extends FolieEventSite {
  constructor(private readonly config: AppConfig) {
    super();
  }

  origin(): string | null {
    const site = this.config.folieEventSiteUrl();
    return site === null ? null : site.replace(/\/+$/u, "");
  }
}
