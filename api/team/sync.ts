import { handleSync } from '../../src/server/teamApi';
import { getDb } from '../_db';

export function POST(request: Request) {
  return handleSync(request, getDb());
}
