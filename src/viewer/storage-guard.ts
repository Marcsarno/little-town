// The artifact build of the viewer runs in a sandboxed frame, where merely touching window.localStorage can throw
// (a SecurityError). The game's own modules already try / catch their storage reads and writes; this makes the property
// itself safe too: when it throws, a small in-memory stand-in takes its place, so nothing can stop the page.
// It is imported first by main-artifact.ts. (The normal viewer.html does not use it.)
function guard(name: 'localStorage' | 'sessionStorage') {
  try {
    window[name].getItem('little-town-viewer-probe');
    return;
  } catch { /* blocked: fall through */ }
  const mem = new Map<string, string>();
  const stand = {
    getItem: (k: string) => mem.get(String(k)) ?? null,
    setItem: (k: string, v: string) => { mem.set(String(k), String(v)); },
    removeItem: (k: string) => { mem.delete(String(k)); },
    clear: () => mem.clear(),
    key: (i: number) => [...mem.keys()][i] ?? null,
    get length() { return mem.size; },
  };
  try { Object.defineProperty(window, name, { value: stand, configurable: true }); } catch { /* nothing more can be done */ }
}
guard('localStorage');
guard('sessionStorage');
export {};
