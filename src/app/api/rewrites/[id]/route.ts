import mongoose from 'mongoose';
import { z } from 'zod';
import { RewriteModel } from '@/lib/db/models/Rewrite';
import { connectToDatabase } from '@/lib/db/mongodb';
import { buildMarkdownPreview } from '@/lib/rewrite/resume-rewriter';
import { ApiError, handleApiError, ok } from '@/lib/utils/http';

const PatchRewriteSchema = z.object({
  sectionSuggestions: z
    .array(
      z.object({
        section: z.enum([
          'contact',
          'summary',
          'experience',
          'education',
          'skills',
          'projects',
          'certifications',
          'achievements',
          'other',
        ]),
        heading: z.string(),
        originalContent: z.string(),
        rewrittenContent: z.string(),
        rewrittenBullets: z.array(z.string()).default([]),
        rationale: z.string(),
        keywordsAdded: z.array(z.string()).default([]),
        accepted: z.boolean(),
      })
    )
    .optional(),
  structuredResume: z
    .object({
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
    })
    .optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, 'INVALID_ID', 'Invalid rewrite ID format.');
    }

    await connectToDatabase();
    const doc = await RewriteModel.findById(id).lean();
    if (!doc) {
      throw new ApiError(404, 'REWRITE_NOT_FOUND', 'Rewrite not found.');
    }
    return ok(doc);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, 'INVALID_ID', 'Invalid rewrite ID format.');
    }

    const body = PatchRewriteSchema.parse(await req.json());
    await connectToDatabase();
    const existing = await RewriteModel.findById(id);
    if (!existing) {
      throw new ApiError(404, 'REWRITE_NOT_FOUND', 'Rewrite not found.');
    }

    if (body.sectionSuggestions) {
      existing.sectionSuggestions = body.sectionSuggestions;
    }
    if (body.structuredResume) {
      existing.structuredResume = body.structuredResume;
      existing.markdownPreview = buildMarkdownPreview(body.structuredResume);
    }

    await existing.save();
    return ok(existing.toObject());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, 'INVALID_ID', 'Invalid rewrite ID format.');
    }

    await connectToDatabase();
    const deleted = await RewriteModel.findByIdAndDelete(id).lean();
    if (!deleted) {
      throw new ApiError(404, 'REWRITE_NOT_FOUND', 'Rewrite not found.');
    }
    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
