/**
 * Un serveur qui répond puis plante, avec les VRAIS réglages de Sentry, et ce que
 * Sentry s'apprêtait à envoyer, écrit sur la sortie. Lancé par
 * `sentry-leaks.spec.ts` dans un processus à lui : l'instrumentation HTTP se pose
 * avant tout import de `node:http`. Rien ne part sur le réseau.
 *
 * Les valeurs témoins viennent des arguments (`NOM=valeur`) : écrites ici, Sentry les
 * joindrait avec les lignes de code autour de l'erreur.
 */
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

const { createServer } = await import("node:http");
const server = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk: Buffer) => (body += chunk.toString()));
  request.on("end", () => {
    if (request.url?.startsWith("/panne") === true) {
      try {
        failFor({ email: witness("VARIABLE"), body });
      } catch (error) {
        Sentry.captureException(error);
      }
    }
    response.setHeader("x-reponse", witness("RESPONSE_HEADER"));
    response.end("{}");
  });
});
await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
const address = server.address();
const port = typeof address === "object" && address !== null ? address.port : 0;
for (const path of ["/calme", "/panne"].map((one) => `${one}/${witness("PATH_TOKEN")}`)) {
  const answer = await fetch(`http://127.0.0.1:${String(port)}${path}?email=${witness("QUERY")}`, {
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

function failFor(client: { readonly email: string; readonly body: string }): never {
  throw new RangeError(`panne témoin ${String(client.email.length)}`);
}
