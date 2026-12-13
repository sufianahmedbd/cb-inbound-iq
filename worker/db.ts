import postgres from 'postgres';
import type { Env } from './types';

// Supavisor transaction-pooler connection. `prepare: false` is mandatory for
// transaction pooling. The pool is deliberately tiny for the Supabase Free tier.
const clients = new Map<string, ReturnType<typeof postgres>>();

function getClient(env: Env) {
  const url = env.SUPABASE_POOLER_URL;
  if (!url) {
    const error = new Error('SUPABASE_POOLER_URL is not configured');
    error.name = 'POOLER_CONFIG_MISSING';
    throw error;
  }
  let client = clients.get(url);
  if (!client) {
    client = postgres(url, {
      prepare: false,
      max: 2,
      idle_timeout: 20,
      connect_timeout: 10,
      max_lifetime: 60 * 30,
    });
    clients.set(url, client);
  }
  return client;
}

/** Phase-0 connection spike: verify direct pooled PostgreSQL connectivity. */
export async function verifyPoolerConnection(env: Env): Promise<void> {
  const sql = getClient(env);
  const rows = await sql`select 1 as ok`;
  if (rows.length !== 1 || Number(rows[0].ok) !== 1) {
    throw new Error('Pooler connectivity check returned an unexpected result');
  }
}
