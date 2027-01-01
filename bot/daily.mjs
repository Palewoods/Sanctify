// Posts today's Sanctify message to Discord through channel webhooks, one for each server.
//   node bot/daily.mjs               post today's message (needs DISCORD_WEBHOOK_URL)
//   node bot/daily.mjs --dry         print the message instead of posting it
//   node bot/daily.mjs 2026-12-25    use another date
//   ONLY=2 node bot/daily.mjs        post only to the second server (DISCORD_WEBHOOK_URL_2)
// "Today" follows the TZ environment variable (the GitHub workflow sets America/New_York).
import { readFile, readdir } from 'node:fs/promises';
import { buildPost } from './core.mjs';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const given = args.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a));
const now = given ? new Date(given + 'T12:00:00') : new Date();
const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());

// The site's library and code (index.html loads app/data.js, then app/app.js)
const html = (await readFile(new URL('../app/data.js', import.meta.url), 'utf8')) + '\n' + (await readFile(new URL('../app/app.js', import.meta.url), 'utf8'));
// Saints' lives and prayers live in data/texts/ (see tools/slim_texts.py)
const textsDir = new URL('../data/texts/', import.meta.url);
const texts = {};
for(const f of (await readdir(textsDir)).filter(f => f.endsWith('.json'))) Object.assign(texts, JSON.parse(await readFile(new URL(f, textsDir), 'utf8')));
const post = buildPost(html, day, texts);

if(dry){
  console.log(JSON.stringify(post, null, 2));
  process.exit(0);
}
// Each server has its own secret: DISCORD_WEBHOOK_URL, DISCORD_WEBHOOK_URL_2
const only = process.env.ONLY;
const hooks = [process.env.DISCORD_WEBHOOK_URL, process.env.DISCORD_WEBHOOK_URL_2]
  .map((url, i) => ({ n: String(i + 1), url: (url || '').trim() }))
  .filter(h => h.url && (!only || only === 'all' || only === h.n));
if(!hooks.length){
  console.error(`No webhook is set for ${only && only !== 'all' ? 'server ' + only : 'any server'}. Add it as a repository secret (see bot/README.md).`);
  process.exit(1);
}
// One server's trouble never stops the others, but the run is still marked as failed
for(const { n, url } of hooks){
  try{
    const res = await fetch(url + (url.includes('?') ? '&' : '?') + 'wait=true', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(post)
    });
    if(!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    console.log(`Server ${n}: posted the daily message for ${day.toDateString()}`);
  }catch(e){
    console.error(`Server ${n}: the post failed:`, e.message);
    process.exitCode = 1;
  }
}
