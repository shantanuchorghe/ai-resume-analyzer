import mammoth from 'mammoth';
import { extractText, extractTextItems } from 'unpdf';
import { getCaches } from '@/lib/cache/lru';
import { getConfig } from '@/lib/config';
import {
  computeParsingAccuracy,
  extractContactInfo,
  extractSections,
} from '@/lib/parsers/section-extractor';
import type { ParsedResume, SupportedFileType } from '@/lib/types';
import { cleanText, sha256 } from '@/lib/utils/hash';
import { ApiError } from '@/lib/utils/http';

export interface ParseInput {
  buffer?: Buffer;
  text?: string;
  fileName?: string;
  mimeType?: string;
  bypassCache?: boolean;
}

function inferFileType(fileName: string, mimeType?: string, buffer?: Buffer): SupportedFileType {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    return 'pdf';
  }
  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (lower.endsWith('.txt') || mimeType?.startsWith('text/')) {
    return 'txt';
  }

  // Fallback to magic bytes
  if (buffer && buffer.length >= 4) {
    if (buffer.subarray(0, 4).toString('ascii') === '%PDF') return 'pdf';
    if (buffer[0] === 0x50 && buffer[1] === 0x4b) return 'docx'; // ZIP signature
  }

  throw new ApiError(
    415,
    'UNSUPPORTED_FILE_TYPE',
    'Only PDF, DOCX, and TXT resume files are supported.'
  );
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  if (buffer.subarray(0, 4).toString('ascii') !== '%PDF') {
    throw new ApiError(400, 'INVALID_PDF', 'Uploaded file is not a valid PDF document.');
  }

  const data = new Uint8Array(buffer);

  try {
    // Reconstruct visual lines using (x, y) coordinates for high section-detection accuracy
    const { items } = await extractTextItems(data);
    const pageTexts: string[] = [];

    for (const pageItems of items) {
      const lineBuckets = new Map<number, Array<{ x: number; str: string }>>();
      for (const item of pageItems) {
        if (!item.str) continue;
        // Group items within ~2.5pt vertical tolerance onto the same visual line
        const yBucket = Math.round(item.y / 2.5) * 2.5;
        const bucket = lineBuckets.get(yBucket);
        if (bucket) {
          bucket.push({ x: item.x, str: item.str });
        } else {
          lineBuckets.set(yBucket, [{ x: item.x, str: item.str }]);
        }
      }

      const sortedY = Array.from(lineBuckets.keys()).sort((a, b) => b - a);
      const lines = sortedY
        .map((y) =>
          (lineBuckets.get(y) ?? [])
            .sort((a, b) => a.x - b.x)
            .map((i) => i.str)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
        )
        .filter(Boolean);

      if (lines.length > 0) {
        pageTexts.push(lines.join('\n'));
      }
    }

    if (pageTexts.length > 0) {
      return pageTexts.join('\n\n');
    }
  } catch {
    // Fallback to flat text extraction below
  }

  const fallback = await extractText(data, { mergePages: true });
  return fallback.text || '';
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new ApiError(400, 'INVALID_DOCX', 'Uploaded file is not a valid DOCX archive.');
  }

  const result = await mammoth.extractRawText({ buffer });
  return result.value || '';
}

export async function parseResumeDocument(input: ParseInput): Promise<ParsedResume> {
  const startedAt = performance.now();
  const { maxUploadBytes } = getConfig();

  if (!input.buffer && !input.text) {
    throw new ApiError(400, 'EMPTY_INPUT', 'Either a resume file or raw text must be provided.');
  }

  if (input.buffer && input.buffer.length > maxUploadBytes) {
    throw new ApiError(
      413,
      'FILE_TOO_LARGE',
      `Resume file exceeds maximum allowed size of ${Math.round(maxUploadBytes / (1024 * 1024))} MB.`
    );
  }

  const fileName = input.fileName || 'resume.txt';
  const fileType: SupportedFileType = input.buffer
    ? inferFileType(fileName, input.mimeType, input.buffer)
    : 'txt';
  const fileSizeBytes = input.buffer
    ? input.buffer.length
    : Buffer.byteLength(input.text || '', 'utf8');

  const contentHash = sha256(
    input.buffer ? Buffer.concat([Buffer.from(fileType), input.buffer]) : `txt:${input.text}`
  );

  const cache = getCaches().parsedResumes;
  if (!input.bypassCache) {
    const cached = cache.get(contentHash) as ParsedResume | undefined;
    if (cached) {
      return {
        ...cached,
        fileName,
        parseMs: Math.max(1, Math.round(performance.now() - startedAt)),
        cacheHit: true,
      };
    }
  }

  let rawText = '';
  if (input.text !== undefined) {
    rawText = input.text;
  } else if (input.buffer) {
    if (fileType === 'pdf') {
      rawText = await extractPdfText(input.buffer);
    } else if (fileType === 'docx') {
      rawText = await extractDocxText(input.buffer);
    } else {
      rawText = input.buffer.toString('utf8');
    }
  }

  const normalizedText = cleanText(rawText);
  if (!normalizedText || normalizedText.length < 20) {
    throw new ApiError(
      422,
      'UNPARSEABLE_RESUME',
      'Could not extract meaningful text from the uploaded document. If it is a scanned PDF, please provide a text-based PDF or DOCX.'
    );
  }

  const contact = extractContactInfo(normalizedText);
  const sections = extractSections(normalizedText);
  const accuracy = computeParsingAccuracy(normalizedText, contact, sections);
  const parseMs = Math.max(1, Math.round(performance.now() - startedAt));

  const parsed: ParsedResume = {
    contentHash,
    fileName,
    fileType,
    fileSizeBytes,
    rawText,
    normalizedText,
    contact,
    sections,
    accuracy,
    parseMs,
    cacheHit: false,
  };

  cache.set(contentHash, parsed);
  return parsed;
}
