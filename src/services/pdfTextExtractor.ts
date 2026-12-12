import {
  getDocument,
  GlobalWorkerOptions,
  PasswordResponses,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfTextLine {
  y: number;
  items: PdfTextItem[];
  text: string;
}

export interface PdfPageItems {
  pageNumber: number;
  items: PdfTextItem[];
  lines: PdfTextLine[];
}

export class PdfPasswordRequiredError extends Error {
  reason: 'need_password' | 'incorrect_password';

  constructor(
    reason: 'need_password' | 'incorrect_password',
    message?: string,
  ) {
    super(
      message ??
        (reason === 'incorrect_password'
          ? 'Incorrect PDF password. Please check the password and try again.'
          : 'This PDF is password-protected. Enter the PDF password to extract transactions locally.'),
    );
    this.name = 'PdfPasswordRequiredError';
    this.reason = reason;
  }
}

let workerConfigured = false;

function ensurePdfWorkerConfigured(): void {
  if (workerConfigured || typeof window === 'undefined') {
    return;
  }
  try {
    GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
      import.meta.url,
    ).href;
    workerConfigured = true;
  } catch {
    // Fallback if worker URL resolution fails in constrained environments
  }
}

export function groupPdfItemsIntoLines(
  rawItems: PdfTextItem[],
  yTolerance = 2.5,
): PdfTextLine[] {
  if (rawItems.length === 0) return [];

  const sorted = rawItems.slice().sort((a, b) => {
    if (Math.abs(b.y - a.y) > yTolerance) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const lines: PdfTextLine[] = [];
  let currentY = sorted[0].y;
  let bucket: PdfTextItem[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i += 1) {
    const item = sorted[i];
    if (Math.abs(item.y - currentY) <= yTolerance) {
      bucket.push(item);
    } else {
      bucket.sort((a, b) => a.x - b.x);
      lines.push({
        y: currentY,
        items: bucket,
        text: bucket.map((c) => c.str).join(' '),
      });
      currentY = item.y;
      bucket = [item];
    }
  }

  if (bucket.length > 0) {
    bucket.sort((a, b) => a.x - b.x);
    lines.push({
      y: currentY,
      items: bucket,
      text: bucket.map((c) => c.str).join(' '),
    });
  }

  return lines;
}

export async function extractPdfPagesFromBuffer(
  buffer: ArrayBuffer | Uint8Array,
  password?: string,
): Promise<PdfPageItems[]> {
  ensurePdfWorkerConfigured();

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  const loadingTask = getDocument({
    data: bytes,
    password: password || undefined,
    useSystemFonts: true,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const pages: PdfPageItems[] = [];

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const items: PdfTextItem[] = [];

      for (const raw of textContent.items) {
        if (!('str' in raw)) continue;
        const item = raw as TextItem;
        const text = item.str.trim();
        if (!text) continue;

        items.push({
          str: text,
          x: Number(item.transform[4] ?? 0),
          y: Number(item.transform[5] ?? 0),
          width: Number(item.width ?? 0),
          height: Number(item.height ?? 0),
        });
      }

      pages.push({
        pageNumber: pageNum,
        items,
        lines: groupPdfItemsIntoLines(items),
      });
    }

    return pages;
  } catch (err: unknown) {
    const maybeErr = err as { name?: string; code?: number; message?: string };
    if (maybeErr?.name === 'PasswordException') {
      if (maybeErr.code === PasswordResponses.INCORRECT_PASSWORD) {
        throw new PdfPasswordRequiredError('incorrect_password');
      }
      throw new PdfPasswordRequiredError('need_password');
    }
    throw err instanceof Error
      ? err
      : new Error('Failed to extract text from PDF statement.');
  }
}
