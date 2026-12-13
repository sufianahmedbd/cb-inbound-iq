import postgres from 'postgres';
import type { Env } from './types';

// Supavisor transaction-pooler connection. `prepare: false` is mandatory for
// transaction pooling. The pool is deliberately tiny for the Supabase Free tier.
const clients = new Map<string, ReturnType<typeof postgres>>();

function validatePoolerUrl(raw: string): string {
  if (/\s/.test(raw)) throw Object.assign(new Error('Connection URI contains whitespace.'), { code: 'POOLER_URI_WHITESPACE' });
  if (!/^postgres(?:ql)?:\/\//i.test(raw)) throw Object.assign(new Error('Use the complete PostgreSQL connection URI.'), { code: 'POOLER_URI_SCHEME' });
  if (/[<>[\]{}]/.test(raw)) throw Object.assign(new Error('Connection URI still contains placeholder characters.'), { code: 'POOLER_URI_PLACEHOLDER' });
  if (raw.includes('#')) throw Object.assign(new Error('Encode reserved password characters; a raw # is not valid in the URI.'), { code: 'POOLER_URI_UNENCODED_CHARACTER' });
  if (/%(?![0-9a-f]{2})/i.test(raw)) throw Object.assign(new Error('A percent sign in the URI must be followed by two hexadecimal digits.'), { code: 'POOLER_URI_PERCENT_ENCODING' });

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw Object.assign(new Error('Connection URI could not be parsed; copy the full URI from Supabase Connect.'), { code: 'POOLER_URI_PARSE' });
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) throw Object.assign(new Error('Connection URI must use PostgreSQL.'), { code: 'POOLER_URI_SCHEME' });
  if (!parsed.hostname.endsWith('.pooler.supabase.com')) throw Object.assign(new Error('Host must be the Supabase pooler host copied from Connect.'), { code: 'POOLER_HOST_INVALID' });
  if (parsed.port !== '6543') throw Object.assign(new Error('Use the Supabase Transaction Pooler on port 6543.'), { code: 'POOLER_PORT_INVALID' });
  if (parsed.pathname !== '/postgres') throw Object.assign(new Error('Database path must be /postgres.'), { code: 'POOLER_DATABASE_INVALID' });
  if (!parsed.username || !parsed.password) throw Object.assign(new Error('Pooler username and database password are required.'), { code: 'POOLER_CREDENTIALS_MISSING' });
  if (parsed.hash) throw Object.assign(new Error('Connection URI contains a fragment; check password URL encoding.'), { code: 'POOLER_URI_FRAGMENT' });
  return raw;
}

function getClient(env: Env) {
  const configuredUrl = env.SUPABASE_POOLER_URL;
  if (!configuredUrl) {
    const error = new Error('SUPABASE_POOLER_URL is not configured');
    error.name = 'POOLER_CONFIG_MISSING';
    throw error;
  }
  const url = validatePoolerUrl(configuredUrl);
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
