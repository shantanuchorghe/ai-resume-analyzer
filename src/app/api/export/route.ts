import mongoose from 'mongoose';
import { z } from 'zod';
import { RewriteModel } from '@/lib/db/models/Rewrite';
import { connectToDatabase } from '@/lib/db/mongodb';
import { buildExportResponse } from '@/lib/export/export-response';
import type { StructuredResumeExport } from '@/lib/types';
import { ApiError, handleApiError } from '@/lib/utils/http';

const StructuredResumeSchema = z.object({
  contact: z.object({
    name: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    location: z.string().optional(),
    links: z.array(z.string()).default([]),
  }),
  summary: z.string().default(''),
  skills: z.array(z.string()).default([]),
  experience: z
    .array(
      z.object({
        heading: z.string(),
        bullets: z.array(z.string()),
      })
    )
    .default([]),
  projects: z
    .array(
      z.object({
        heading: z.string(),
        bullets: z.array(z.string()),
      })
    )
    .default([]),
  education: z.array(z.string()).default([]),
  certifications: z.array(z.string()).default([]),
});

const ExportRequestSchema = z.object({
  format: z.enum(['pdf', 'docx']),
  rewriteId: z.string().optional(),
  structuredResume: StructuredResumeSchema.optional(),
  fileName: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = ExportRequestSchema.parse(await req.json());

    let resumeData: StructuredResumeExport | undefined = body.structuredResume;
    let defaultName = body.fileName || 'tailored-resume';

    if (!resumeData && body.rewriteId) {
      if (!mongoose.Types.ObjectId.isValid(body.rewriteId)) {
        throw new ApiError(400, 'INVALID_ID', 'Invalid rewriteId format.');
      }
      await connectToDatabase();
      const doc = await RewriteModel.findById(body.rewriteId).lean();
      if (!doc) {
        throw new ApiError(404, 'REWRITE_NOT_FOUND', 'Rewrite not found.');
      }
      resumeData = doc.structuredResume;
      defaultName = body.fileName || `resume-${doc.targetRole}`;
    }

    if (!resumeData) {
      throw new ApiError(
        400,
        'MISSING_EXPORT_DATA',
        'Provide either rewriteId or structuredResume.'
      );
    }

    return await buildExportResponse(resumeData, body.format, defaultName);
  } catch (error) {
    return handleApiError(error);
  }
}
