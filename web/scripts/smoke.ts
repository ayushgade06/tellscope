// Post-deploy smoke test: WEB_URL=https://... npx tsx scripts/smoke.ts
import { SCHEMA_VERSION } from '../src/engine/types';

const base = (process.env.WEB_URL ?? 'http://localhost:4173').replace(/\/$/, '');
const fail = (m: string) => { console.error(`FAIL ${m}`); process.exit(1); };

for (const path of ['/', '/dossier/47351/54198', '/series/47351/54198', '/method']) {
  const r = await fetch(base + path);
  if (!r.ok) fail(`${path} -> ${r.status}`);
  if (!(await r.text()).includes('id="root"')) fail(`${path} is not the app shell`);
}
for (const f of ['manifest.json', 'core.json', 'backtest.json']) {
  const r = await fetch(`${base}/data/${f}`);
  if (!r.ok) fail(`data/${f} -> ${r.status}`);
  const j = (await r.json()) as { schemaVersion?: number };
  if (j.schemaVersion !== SCHEMA_VERSION) fail(`data/${f} schema ${j.schemaVersion}`);
}
const core = await (await fetch(`${base}/data/core.json`)).json() as { games: { gameId: string }[] };
const id = core.games.at(-1)!.gameId;
if (!(await fetch(`${base}/data/replays/${id}.json`)).ok) fail('replay missing');
if (!(await fetch(`${base}/data/trails/54198.json`)).ok) fail('trail missing');
console.log(`OK ${base}: ${core.games.length} games`);
