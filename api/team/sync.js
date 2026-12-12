import { handleSync } from '../../src/server/teamApi.js';
import { getDb } from '../_db.js';
export function POST(request) {
    return handleSync(request, getDb());
}
