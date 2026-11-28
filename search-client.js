// Main-thread side of the search worker. `search` resolves to null when a newer query replaced it (spec: search R6.3).

export function createSearchClient(worker, info, { onProgress = () => {} } = {}) {
  const waiting = new Map();
  let nextId = 0;
  let broken = null;
  let newest = 0;

  const fail = (error) => {
    broken = error;
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
  };
  worker.addEventListener("error", (e) => fail(new Error(e.message || "The search worker stopped")));
  worker.addEventListener("message", ({ data }) => {
    if (data.type === "progress") return onProgress(data.step, data.steps);
    const request = waiting.get(data.id);
    if (!request) return;
    waiting.delete(data.id);
    if (data.ok) request.resolve(data.result);
    else request.reject(new Error(data.error));
  });

  const send = (message) =>
    new Promise((resolve, reject) => {
      if (broken) return reject(broken);
      const id = ++nextId;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ id, ...message });
    });

  const ready = send({ type: "init", info });
  const after = async (message) => {
    await ready;
    return send(message);
  };
  return {
    ready,
    search: async (query, options) => {
      const mine = ++newest;
      await ready;
      if (mine !== newest) return null;
      const hits = await send({ type: "search", query, options });
      return mine === newest ? hits : null;
    },
    suggest: (prefix) => after({ type: "suggest", prefix }),
    getPassage: (passageId) => after({ type: "getPassage", passageId }),
    queryTerms: (query) => after({ type: "queryTerms", query }),
    status: () => send({ type: "status" }),
    close: () => {
      worker.terminate();
      fail(new Error("Search was closed"));
    },
  };
}
