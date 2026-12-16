import mongoose from 'mongoose';
import { RewriteModel } from '@/lib/db/models/Rewrite';
import { connectToDatabase } from '@/lib/db/mongodb';
import { buildExportResponse } from '@/lib/export/export-response';
import { ApiError, handleApiError } from '@/lib/utils/http';

export async function GET(
  req: Request,
  context: { params: Promise<{ rewriteId: string }> }
) {
  try {
    const { rewriteId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(rewriteId)) {
      throw new ApiError(400, 'INVALID_ID', 'Invalid rewriteId format.');
    }

    const { searchParams } = new URL(req.url);
    const formatParam = (searchParams.get('format') || 'pdf').toLowerCase();
    if (formatParam !== 'pdf' && formatParam !== 'docx') {
      throw new ApiError(
        400,
        'INVALID_FORMAT',
        'Query parameter "format" must be "pdf" or "docx".'
      );
    }

    await connectToDatabase();
    const doc = await RewriteModel.findById(rewriteId).lean();
    if (!doc) {
      throw new ApiError(404, 'REWRITE_NOT_FOUND', 'Rewrite not found.');
    }

    return await buildExportResponse(
      doc.structuredResume,
      formatParam,
      `resume-${doc.targetRole}`
    );
  } catch (error) {
    return handleApiError(error);
  }
}
