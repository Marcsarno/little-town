// The artifact build of the viewer (tools/build-viewer-artifact.mjs): the host serves no .glb files, so every model travels as
// base64 inside models/<name>.json = { "glb": "<base64>", "json": { ...the model's side file... } }. The game's loader
// (core/models.ts) asks for models/<name>.glb and models/<name>.json: this answers both from that one file, as a normal response,
// so no game code changes. Everything else goes to the real fetch. Imported first by main-artifact.ts.
const real = window.fetch.bind(window);

// A model with a texture (the trial Arianna, arianna_new): three's GLTFLoader reads embedded images with fetch(blob:) when
// createImageBitmap exists, which the host's connect-src refuses; without it the loader uses an <img> (img-src allows blob:).
try {
  Object.defineProperty(window, 'createImageBitmap', { value: undefined, configurable: true });
} catch { /* leave it: a page without textures does not need it */ }
const files = new Map<string, Promise<{ glb?: string; json?: unknown } | null>>();

function packed(name: string) {
  let p = files.get(name);
  if (!p) {
    p = real(new URL(`models/${name}.json`, document.baseURI).href)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    files.set(name, p);
  }
  return p;
}

function bytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const m = /\/models\/([a-z0-9_]+)\.(glb|json)(?:\?.*)?$/i.exec(href);
  if (!m) return real(input, init);
  const file = await packed(m[1]);
  if (!file) return new Response('not found', { status: 404 });
  if (m[2].toLowerCase() === 'glb') {
    if (!file.glb) return new Response('not found', { status: 404 });
    const body = bytes(file.glb);
    file.glb = undefined;       // the loader keeps what it needs; do not hold two copies
    return new Response(body, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
  }
  if (file.json === undefined) return new Response('not found', { status: 404 });
  return new Response(JSON.stringify(file.json), { status: 200, headers: { 'content-type': 'application/json' } });
};
export {};
