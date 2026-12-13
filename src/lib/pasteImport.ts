import { ingest, type IngestResult, type IngestVia } from './ingest';
import { transcribeScreenshot } from './ai/service';

const IMG = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Shared by the Quick Paste modal and the PWA share-target: accepts pasted text and/or a screenshot. */
export async function importFromForm(form: FormData, via?: IngestVia): Promise<IngestResult> {
  const text = String(form.get('text') ?? form.get('title') ?? '').trim();
  const file = form.get('screenshot');

  if (file instanceof File && file.size > 0) {
    if (!IMG.has(file.type)) return { status: 'FAILED', detail: 'Screenshot must be a JPEG, PNG or WebP image', logId: '' };
    if (file.size > 8_000_000) return { status: 'FAILED', detail: 'Screenshot is larger than 8 MB', logId: '' };
    const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
    let transcript: string;
    try {
      transcript = await transcribeScreenshot({ mimeType: file.type, base64 });
    } catch (e) {
      return { status: 'FAILED', detail: e instanceof Error ? e.message : 'Could not read the screenshot', logId: '' };
    }
    if (!transcript) return { status: 'IGNORED', detail: 'No payment message found in that screenshot', logId: '' };
    return ingest({ rawText: transcript, via: via ?? 'SCREENSHOT' });
  }
  if (!text) return { status: 'FAILED', detail: 'Paste a UPI message or choose a screenshot', logId: '' };
  return ingest({ rawText: text, via: via ?? 'PASTE' });
}
