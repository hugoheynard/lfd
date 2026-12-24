/**
 * L'API en petit — Nest et Express, comme en production — qui répond puis plante,
 * avec les VRAIS réglages de Sentry, et ce que Sentry s'apprêtait à envoyer, écrit
 * sur la sortie. Lancé par `sentry-leaks.spec.ts` dans un processus à lui :
 * l'instrumentation se pose avant tout import de Nest. Rien ne part sur le réseau.
 *
 * 🔴 Express lit le corps des requêtes, et c'est là que Sentry le prend : un serveur
 * `node:http` nu ne montre pas cette fuite.
 *
 * Les valeurs témoins viennent des arguments (`NOM=valeur`) : écrites ici, Sentry
 * les joindrait avec les lignes de code autour de l'erreur.
 */
import "reflect-metadata";

import * as Sentry from "@sentry/nestjs";

import { sentryOptionsFrom } from "../sentry-options.js";

const witnesses = new Map(
  process.argv.slice(2).map((pair) => [pair.split("=")[0], pair.split("=")[1]]),
);
const witness = (name: string): string => witnesses.get(name) ?? "";
const options = sentryOptionsFrom({
  dsn: "https://key@o1.ingest.sentry.io/1",
  environment: "test",
  release: "test",
});
if (options === null) {
  throw new TypeError("réglages absents");
}
const sent: string[] = [];
Sentry.init({
  ...options,
  transport: () => ({
    send: (envelope) => {
      sent.push(JSON.stringify(envelope));
      return Promise.resolve({});
    },
    flush: () => Promise.resolve(true),
  }),
});

const { Controller, Module, Post, Body, Res } = await import("@nestjs/common");
const { NestFactory } = await import("@nestjs/core");

@Controller()
class ProbeController {
  @Post("calme/:id")
  calm(@Res({ passthrough: true }) response: HeaderSink): object {
    response.setHeader("x-reponse", witness("RESPONSE_HEADER"));
    return {};
  }

  @Post("panne/:id")
  fail(@Body() body: unknown, @Res({ passthrough: true }) response: HeaderSink): object {
    response.setHeader("x-reponse", witness("RESPONSE_HEADER"));
    try {
      failFor({ email: witness("VARIABLE"), body });
    } catch (error) {
      Sentry.captureException(error);
    }
    return {};
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

const app = await NestFactory.create(ProbeModule, { logger: false });
await app.listen(0, "127.0.0.1");
const origin = await app.getUrl();
for (const path of ["/calme", "/panne"].map((one) => `${one}/${witness("PATH_TOKEN")}`)) {
  const answer = await fetch(`${origin}${path}?email=${witness("QUERY")}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `panier=${witness("COOKIE")}`,
      "x-forwarded-for": witness("IP"),
      "x-lfc-client-ip": witness("IP"),
      "user-agent": witness("USER_AGENT"),
      authorization: `Bearer ${witness("BEARER")}`,
      "x-folie-event-access": witness("ACCESS_LINK"),
    },
    body: JSON.stringify({ email: witness("BODY") }),
  });
  await answer.text();
}
await Sentry.flush(2_000);
process.stdout.write(sent.join("\n"));
process.exit(0);

function failFor(client: { readonly email: string; readonly body: unknown }): never {
  throw new RangeError(`panne témoin ${String(client.email.length)}`);
}

interface HeaderSink {
  setHeader(name: string, value: string): unknown;
}
