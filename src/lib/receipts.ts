import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const DIR = () => path.resolve(process.env.RECEIPTS_DIR || './data/receipts');
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const FILE_RE = /^[a-f0-9-]{36}\.(?:jpg|png|webp)$/;

export async function saveReceipt(file: File): Promise<string> {
  const ext = EXT[file.type];
  if (!ext) throw new Error('Receipt must be a JPEG, PNG or WebP image');
  if (file.size > 6_000_000) throw new Error('Receipt image is larger than 6 MB');
  const name = `${randomUUID()}.${ext}`;
  await mkdir(DIR(), { recursive: true });
  await writeFile(path.join(DIR(), name), Buffer.from(await file.arrayBuffer()));
  return name;
}

export async function readReceipt(name: string): Promise<{ data: Buffer; type: string } | null> {
  if (!FILE_RE.test(name)) return null; // blocks path traversal
  try {
    const data = await readFile(path.join(DIR(), name));
    const ext = name.split('.').pop()!;
    return { data, type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}` };
  } catch {
    return null;
  }
}
