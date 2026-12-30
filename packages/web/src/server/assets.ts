/**
 * The browser files of the site, `/_a/<name>.<hash>.<ext>` (viafrei-web#358): only a file that was sent may be kept by a
 * browser or a cache in front. Every other answer under `/_a/` is `no-store`, one nobody thought of included: a 404 kept
 * for the minute of a release took the design from every reader.
 */
/** What the rule needs of node's server and its answers: no module that could open a connection is named here. */
type Answer = { writeHead: (status: number, ...rest: never[]) => unknown; setHeader: (name: string, value: string) => unknown };
type AssetServer = { prependListener: (event: "request", l: (req: { readonly url?: string | undefined }, res: Answer) => void) => unknown };

const PREFIX = "/_a/";
const KEPT = "public, max-age=31536000, immutable";

/** Every answer of `res` says by its own status whether it may be kept. */
function keptByStatus(res: Answer): void {
  const writeHead = res.writeHead.bind(res);
  // node writes a head nobody wrote through this method too
  res.writeHead = (status, ...rest) => {
    res.setHeader("Cache-Control", status === 200 || status === 206 || status === 304 ? KEPT : "no-store");
    return writeHead(status, ...rest);
  };
}

/** Puts the rule before the server's own listeners. */
export function withAssetRule(server: AssetServer): void {
  server.prependListener("request", (req, res) => {
    if ((req.url ?? "").startsWith(PREFIX)) keptByStatus(res);
  });
}
