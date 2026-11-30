import type { Config } from '@netlify/functions';
import { tick } from '../../src/lib/cron';

// A cada 10 minutos: enfileira publicações, lotes, métricas e relatórios, e acorda o worker.
export default async () => {
  const queued = await tick();
  const base = process.env.URL;
  if (base) {
    await fetch(`${base}/.netlify/functions/worker-background`, { method: 'POST', headers: { 'x-worker-secret': process.env.WORKER_SECRET ?? '' } }).catch(() => {});
  }
  console.log(`cron: ${queued} jobs enfileirados`);
};

export const config: Config = { schedule: '*/10 * * * *' };
