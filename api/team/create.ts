import { handleCreate } from '../../src/server/teamApi';
import { getDb } from '../_db';

export function POST(request: Request) {
  return handleCreate(request, getDb());
}
