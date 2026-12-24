// Runs the pets API on its own against a scratch database, for test.sh. Never point it at `fam`.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import pets, { RULES } from './pets.js';
import { sessionUser } from './hub-session.js';
// The Directus image keeps knex in pnpm's store, so it is looked up there.
const store = '/directus/node_modules/.pnpm/';
const knex = createRequire('/directus/package.json')(store + readdirSync(store).find(d => d.startsWith('knex@')) + '/node_modules/knex');
export const database = knex({ client: 'pg', connection: process.env.PETS_DB });
export const SECRET = 'test-secret-only', PLUGIN = 'test-plugin-secret';

export function app(options = {}) {
  const routes = {}, router = {};
  for (const m of ['get', 'post']) router[m] = (path, fn) => { routes[m.toUpperCase() + ' ' + path] = fn; };
  pets(router, { database }, { sessionUser, secret: SECRET, pluginSecret: PLUGIN, ...options });
  return async function call(method, path, headers = {}, body = {}) {
    const [route, search] = path.split('?');
    path = route;
    const result = { status: 200, data: null };
    const res = { set() { return res; }, status(n) { result.status = n; return res; }, json(d) { result.data = d; return res; } };
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    if (!routes[method + ' ' + path]) return { status: 404, data: { error: 'No route' } };
    await routes[method + ' ' + path]({ method, body, query: Object.fromEntries(new URLSearchParams(search)), get: k => lower[k.toLowerCase()] }, res);
    return result;
  };
}

export function serve(port, options) {
  const call = app(options);
  return createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const out = await call(req.method, req.url.replace(/^\/family/, ''), req.headers, text ? JSON.parse(text) : {});
    if (req.method === 'POST') console.log(req.method, req.url, out.status, JSON.stringify(out.data).slice(0, 160));
    res.writeHead(out.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(out.data));
  }).listen(port, '127.0.0.1');
}
export { RULES };
