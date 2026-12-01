export * from "@t3tools/shared/advertisedEndpoint";

const trimTrailingSlash = (pathname: string): string =>
  pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname === "/" ? "" : pathname;

export const normalizeBasePathUrl = (baseUrl: string): string => {
  const url = new URL(baseUrl);
  const prefix = trimTrailingSlash(url.pathname);
  url.pathname = prefix === "" ? "/" : prefix;
  url.search = "";
  url.hash = "";
  return url.toString();
};

export const joinEndpointPath = (baseUrl: string, relativeOrAbsolutePath: string): string => {
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(relativeOrAbsolutePath)) {
    return new URL(relativeOrAbsolutePath).toString();
  }
  const base = new URL(baseUrl);
  const prefix = trimTrailingSlash(base.pathname);
  const resolved = new URL(relativeOrAbsolutePath, `${base.origin}/`);
  base.pathname = `${prefix}${resolved.pathname}`;
  base.search = resolved.search;
  base.hash = resolved.hash;
  return base.toString();
};

export const resolveWebSocketEndpointUrl = (wsBaseUrl: string): URL => {
  const url = new URL(wsBaseUrl);
  const prefix = trimTrailingSlash(url.pathname);
  if (prefix === "") {
    url.pathname = "/ws";
  } else if (!prefix.endsWith("/ws")) {
    url.pathname = `${prefix}/ws`;
  } else {
    url.pathname = prefix;
  }
  return url;
};

export const environmentEndpointUrl = (httpBaseUrl: string, pathname: string): string => {
  const url = new URL(joinEndpointPath(httpBaseUrl, pathname));
  url.search = "";
  url.hash = "";
  return url.toString();
};
