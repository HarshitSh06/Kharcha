import type { NextRequest } from 'next/server';
import { safeEqual } from './crypto';
import { getIngestToken } from './ai/service';

export async function authorizeIngest(req: NextRequest): Promise<boolean> {
  const header = req.headers.get('authorization');
  const presented = (header?.toLowerCase().startsWith('bearer ') ? header.slice(7) : req.headers.get('x-api-key'))?.trim();
  if (!presented) return false;
  const token = await getIngestToken();
  return !!token && safeEqual(presented, token);
}
