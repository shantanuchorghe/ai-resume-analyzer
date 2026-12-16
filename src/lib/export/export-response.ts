import { NextResponse } from 'next/server';
import {
  exportResumeToDocx,
  exportResumeToPdf,
} from '@/lib/export/resume-exporter';
import { recordTelemetry } from '@/lib/telemetry/recorder';
import type { StructuredResumeExport } from '@/lib/types';

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_');
}

export async function buildExportResponse(
  resume: StructuredResumeExport,
  format: 'pdf' | 'docx',
  baseFileName: string
) {
  const startedAt = performance.now();
  const safeBase = sanitizeFileName(
    baseFileName.replace(/\.(pdf|docx)$/i, '') || 'tailored-resume'
  );

  if (format === 'pdf') {
    const buffer = await exportResumeToPdf(resume);
    await recordTelemetry({
      operation: 'export',
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      cacheHit: false,
      llmUsed: false,
      fileType: 'pdf',
      success: true,
    });
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeBase}.pdf"`,
        'Content-Length': String(buffer.length),
      },
    });
  }

  const buffer = await exportResumeToDocx(resume);
  await recordTelemetry({
    operation: 'export',
    durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    cacheHit: false,
    llmUsed: false,
    fileType: 'docx',
    success: true,
  });
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${safeBase}.docx"`,
      'Content-Length': String(buffer.length),
    },
  });
}
