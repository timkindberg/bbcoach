import { handleCreate } from '../../src/server/teamApi.js';
import { getDb } from '../_db.js';

export function POST(request: Request) {
  return handleCreate(request, getDb());
}
