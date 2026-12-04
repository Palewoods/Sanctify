// Sanctify service worker: lets the site open offline after a first visit.
// The page opens from the cached copy at once, and a newer one is fetched behind it for the
// next visit (the page then offers to reload). Icons, fonts, and the site's own files are served from cache.
const VERSION = 'sanctify-v50';   // bump when icons or other cached files change
const BIBLE = 'sanctify-bible-1';   // Bible chapters never change, so they keep their own cache across updates
const PRECACHE = [
  './',
  '404.html',
  'favicon.svg',
  'favicon.ico',
  'favicon-32.png',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'site.webmanifest'
];
// The stylesheet, library, and code that index.html links, each with a fingerprint of its contents (tools/stamp.py)
const APP_FILES = /(?:app\/[\w.-]+\.(?:js|css)|lang\/\w+\.js)\?v=[0-9a-f]+/g;

const appFiles = page => [...new Set(page.match(APP_FILES) || [])];

// Fetches the page as it is now. Its files are kept first and the page after them, so the cached page always opens whole
async function refreshPage(){
  const cache = await caches.open(VERSION);
  const res = await fetch('./', { cache:'no-cache' });
  if(!res.ok) return;
  const page = await res.clone().text(), kept = await cache.match('./');
  const files = appFiles(page), old = kept ? appFiles(await kept.text()) : files;
  // the language files in use here, in their new version
  const lang = (/lang\/' \+ ui \+ '(\.js\?v=[0-9a-f]+)/.exec(page) || [])[1];
  if(lang) (await cache.keys()).forEach(r => { const m = /\/(lang\/\w+)\.js/.exec(r.url); if(m && !files.includes(m[1] + lang)) files.push(m[1] + lang); });
  for(const f of files) if(!await cache.match(f)) await cache.add(f);
  await cache.put('./', res);
  const now = files.map(f => new URL(f, location));
  await Promise.all((await cache.keys()).filter(r => now.some(u => sameFile(u, new URL(r.url)))).map(r => cache.delete(r)));
  if(files.some(f => f.startsWith('app/') && !old.includes(f))) (await self.clients.matchAll()).forEach(c => c.postMessage('updated'));
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(async cache => {
    // Straight from the server, never the browser's own cache, so the page kept is the page just published
    await cache.addAll(PRECACHE.map(u => new Request(u, { cache:'reload' })));
    // So the site opens offline straight after a first visit, keep the files this version of the page uses
    const page = await (await cache.match('./')).text();
    await cache.addAll(appFiles(page));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== BIBLE).map(k => caches.delete(k))))
      // Older versions kept data files without a version in their name (hymns.json and the like) for good; let them refresh
      .then(() => caches.open(BIBLE)).then(cache => cache.keys().then(reqs => Promise.all(reqs
        .filter(r => /\/data\/(?!texts\/)[^/]+\.json$/.test(new URL(r.url).pathname)).map(r => cache.delete(r)))))
      .then(() => self.clients.claim())
  );
});

// A file with a fingerprint (app.js?v=…, saint-3.1a2b3c4d.json) replaces its earlier versions in the cache
function sameFile(a, b){
  if(a.pathname === b.pathname) return a.search !== b.search;
  const strip = p => p.replace(/\.[0-9a-f]{8}(\.json)$/, '$1');
  return /\/data\/texts\//.test(a.pathname) && strip(a.pathname) === strip(b.pathname);
}
async function store(cache, req, res){
  await cache.put(req, res);
  const url = new URL(req.url);
  if(!url.search.includes('v=') && !url.pathname.includes('/data/texts/')) return;
  const old = (await cache.keys()).filter(r => sameFile(url, new URL(r.url)));
  await Promise.all(old.map(r => cache.delete(r)));
}
function cacheFor(url){
  return url.pathname.includes('/bible/') || url.pathname.includes('/books/') || url.pathname.includes('/catechism/') || url.pathname.includes('/data/texts/') ? BIBLE : VERSION;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin === location.origin && url.pathname.startsWith('/api/')) return;   // Community posts and accounts are always live

  // The site's page: the cached copy at once, refreshed behind it. Any other page: the network, or the site's page when offline
  if(req.mode === 'navigate'){
    const home = [new URL('./', location).href, new URL('index.html', location).href].includes(url.origin + url.pathname);
    const kept = caches.open(VERSION).then(cache => cache.match('./'));
    event.respondWith(kept.then(hit => (home && hit) || fetch(req).catch(err => { if(hit) return hit; throw err; })));
    if(home) event.waitUntil(refreshPage().catch(() => {}));
    return;
  }

  // Bible chapters, book sections, the Catechism outline, and entry texts (whose names change with their contents):
  // from the device once read, with no background refresh, to save data. Other data files refresh like the rest of the site.
  if(url.origin === location.origin && cacheFor(url) === BIBLE){
    event.respondWith(
      caches.open(BIBLE).then(cache => cache.match(req).then(hit => hit || fetch(req).then(res => {
        if(res.ok) store(cache, req, res.clone());
        return res;
      })))
    );
    return;
  }

  // Our own files and Google Fonts: serve from cache, refresh in the background
  const cacheable = url.origin === location.origin
    || url.hostname === 'fonts.googleapis.com'
    || url.hostname === 'fonts.gstatic.com';
  if(!cacheable) return;   // Wikipedia pictures and other sites go straight to the network

  event.respondWith(
    caches.open(VERSION).then(cache =>
      cache.match(req).then(hit => {
        // A file with a fingerprint never changes, so once it's kept there's nothing to refresh
        if(hit && url.origin === location.origin && url.search.includes('v=')) return hit;
        const network = fetch(req)
          .then(res => { if(res.ok || res.type === 'opaque') store(cache, req, res.clone()); return res; })
          .catch(() => hit);
        return hit || network;
      })
    )
  );
});

