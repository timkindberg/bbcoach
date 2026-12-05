import { createClient, type Client } from '@libsql/client';

let client: Client | null | undefined;

export function getDb(): Client | null {
  if (client !== undefined) return client;
  const url = process.env.TURSO_DATABASE_URL;
  client = url ? createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN }) : null;
  return client;
}
