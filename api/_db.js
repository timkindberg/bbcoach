// The web client talks to Turso over HTTP: no native binary to bundle in the serverless function.
import { createClient } from '@libsql/client/web';
let client;
export function getDb() {
    if (client !== undefined)
        return client;
    const url = process.env.TURSO_DATABASE_URL;
    client = url ? createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN }) : null;
    return client;
}
