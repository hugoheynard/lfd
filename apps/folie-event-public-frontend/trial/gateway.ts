/** Passerelle d'essai : la forme de `lafoliecoffee.info`, `/api/…` puis le site. */
interface GatewayEnv {
  readonly API: Fetcher;
  readonly SITE: Fetcher;
}

const API_PREFIX = '/api/lfd';

export default {
  fetch(request: Request, env: GatewayEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith(`${API_PREFIX}/`)) {
      url.pathname = url.pathname.slice(API_PREFIX.length);
      return env.API.fetch(new Request(url, request));
    }
    return env.SITE.fetch(request);
  },
};
