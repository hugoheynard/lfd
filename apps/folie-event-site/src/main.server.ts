import { bootstrapApplication, type BootstrapContext } from "@angular/platform-browser";

import { App } from "./app/app";
import { serverConfig } from "./app/app.config.server";

/** Le contexte passé par le moteur isole deux rendus simultanés : ne pas l'oublier. */
const bootstrap = (context: BootstrapContext) => bootstrapApplication(App, serverConfig, context);

export default bootstrap;
