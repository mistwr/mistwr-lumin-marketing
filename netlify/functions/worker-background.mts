import type { Config } from '@netlify/functions';
import { drain } from '../../src/lib/jobs';

// Função em background: até 15 minutos. Processa a fila de jobs em paralelo.
export default async (req: Request) => {
  if (process.env.WORKER_SECRET && req.headers.get('x-worker-secret') !== process.env.WORKER_SECRET) {
    return new Response('forbidden', { status: 403 });
  }
  const n = await drain(13 * 60 * 1000);
  console.log(`worker: ${n} jobs`);
  return new Response(String(n));
};

export const config: Config = {};
