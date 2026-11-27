// Download the pack for offline use (plan 3.1). A marker entry is written last, so a half download is never
// treated as ready; the next visit fetches only what is missing. Old packs are removed after the new one is complete, unless prune is false
// (the service worker keeps the old pack while the old version of the app is still in use).
const PREFIX = "mesurado-pack-";

export async function savePack(pack, { cacheStorage = caches, fetcher = fetch, onProgress = () => {}, base = location.href, prune = true } = {}) {
  const name = PREFIX + pack.version;
  const cache = await cacheStorage.open(name);
  const marker = new URL(pack.base + "_complete", base).href;
  if (!(await cache.match(marker))) {
    let done = 0;
    const queue = [...pack.files];
    const worker = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const url = new URL(pack.base + file.path, base).href;
        if (!(await cache.match(url))) {
          const res = await fetcher(url, { cache: "no-cache" });
          if (!res.ok) throw new Error(`Could not download ${file.path} (${res.status})`);
          await cache.put(url, res);
        }
        done += file.bytes;
        onProgress(done, pack.bytes);
      }
    };
    const results = await Promise.allSettled(Array.from({ length: 4 }, worker));
    const failed = results.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
    await cache.put(marker, new Response("ok"));
  }
  if (!prune) return;
  for (const other of await cacheStorage.keys()) {
    if (other.startsWith(PREFIX) && other !== name) await cacheStorage.delete(other);
  }
}
