// Serves one built app on this computer. In blocked mode it drops every request and records it, which is how the
// offline check proves that the app asked for nothing (spec: evaluation R2.7).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json", ".png": "image/png",
  ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".jsonl": "application/jsonl; charset=utf-8",
};

export async function startServer(root) {
  let blocked = false;
  const refused = [];
  const server = createServer(async (req, res) => {
    if (blocked) {
      refused.push(req.url);
      return req.socket.destroy();
    }
    try {
      const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const file = normalize(join(root, path.endsWith("/") ? path + "index.html" : path));
      if (!file.startsWith(root + sep)) throw new Error("outside root");
      const data = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" });
      res.end(data);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://localhost:${server.address().port}/`,
    refused,
    block: () => {
      blocked = true;
      server.closeAllConnections();
    },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
