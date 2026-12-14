// Entry of the viewer page (viewer.html). Two things have to happen before any game module is read, because the
// game's own modules decide at load time:
//   1. ?nosave=1: src/core/params.ts reads the address once, and src/core/save.ts then starts from a fresh save and
//      never touches localStorage. The viewer never reads or writes the game's save.
//   2. the models' cache keys: src/core/models.ts fetches models/<name>.glb?v=<hash> using the list the build writes
//      into index.html (<script id="model-versions">). The viewer takes the same list from index.html, so it asks for
//      exactly the files (and cache entries) the game does.
const url = new URL(location.href);
if (url.searchParams.get('nosave') !== '1') {
  url.searchParams.set('nosave', '1');
  history.replaceState(null, '', url);
}

// ?safe=47,34 pretends the phone has these top / bottom safe-area insets (the tests use the reference phone's)
const safe = url.searchParams.get('safe')?.split(',').map((v) => Math.max(0, Number(v) || 0));
if (safe) {
  document.documentElement.style.setProperty('--sim-t', (safe[0] ?? 0) + 'px');
  document.documentElement.style.setProperty('--sim-b', (safe[1] ?? 0) + 'px');
}

async function modelVersions() {
  try {
    const r = await fetch(new URL('index.html', document.baseURI).href);
    if (!r.ok) return;
    const m = /<script type="application\/json" id="model-versions">([\s\S]*?)<\/script>/.exec(await r.text());
    if (!m) return;
    const s = document.createElement('script');
    s.type = 'application/json';
    s.id = 'model-versions';
    s.textContent = m[1];
    document.head.appendChild(s);
  } catch { /* no keys: the files are fetched without them, as in development */ }
}

void modelVersions().then(() => import('./app')).catch((e) => {
  const msg = document.getElementById('msg');
  if (msg) { msg.textContent = 'The viewer could not start: ' + (e instanceof Error ? e.message : String(e)); msg.classList.add('error'); }
  console.error(e);
});
