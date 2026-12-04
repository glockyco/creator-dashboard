import { readFile, writeFile } from 'node:fs/promises';

// adapter-cloudflare builds a fetch-only Worker in this directory and points
// Wrangler at its wrangler.json through .wrangler/deploy/config.json.
const workerDir = '.svelte-kit/cloudflare/worker';
const entry = `${workerDir}/entry.js`;
const config = `${workerDir}/wrangler.json`;

await writeFile(
  entry,
  `import svelteWorker from './index.js';
import { scheduled, queue } from '../../../src/worker.ts';

export default {
  fetch(request, env, ctx) {
    return svelteWorker.fetch(request, env, ctx);
  },
  scheduled,
  queue
};
`
);

// The adapter ships its Worker unbundled. Bundling lets Wrangler compile the
// TypeScript cron and queue handlers into the same Worker.
const wranglerConfig = JSON.parse(await readFile(config, 'utf8'));
wranglerConfig.main = 'entry.js';
delete wranglerConfig.no_bundle;
await writeFile(config, `${JSON.stringify(wranglerConfig, null, 2)}\n`);
console.log(`wrote ${entry}`);
