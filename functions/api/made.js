// Cloudflare Pages Function at /api/made. Keeps one number: how many people
// have made a PDF. Nothing about them or their file is received or stored.
//
//   POST  adds one (sent once per browser, see src/count.js)
//   GET   returns { "people": 12 }
//
// Needs a D1 database bound to this project as DB (see README).
// Someone determined could still fake requests, so read it as a close count.

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

const setup = (db) => db.prepare('CREATE TABLE IF NOT EXISTS counts (name TEXT PRIMARY KEY, total INTEGER NOT NULL)').run();

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'forbidden' }, 403);
  if (!env.DB) return json({ error: 'counter not set up' }, 503);
  await setup(env.DB);
  await env.DB.prepare("INSERT INTO counts (name, total) VALUES ('people', 1) ON CONFLICT (name) DO UPDATE SET total = total + 1").run();
  return json({ ok: true });
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ error: 'counter not set up' }, 503);
  await setup(env.DB);
  const row = await env.DB.prepare("SELECT total FROM counts WHERE name = 'people'").first();
  return json({ people: row?.total ?? 0 });
}
