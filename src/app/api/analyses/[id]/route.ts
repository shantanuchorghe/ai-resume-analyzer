import mongoose from 'mongoose';
import { AnalysisModel } from '@/lib/db/models/Analysis';
import { connectToDatabase } from '@/lib/db/mongodb';
import { ApiError, handleApiError, ok } from '@/lib/utils/http';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, 'INVALID_ID', 'Invalid analysis ID format.');
    }

    await connectToDatabase();
    const analysis = await AnalysisModel.findById(id).lean();
    if (!analysis) {
      throw new ApiError(404, 'ANALYSIS_NOT_FOUND', 'Analysis not found.');
    }
    return ok(analysis);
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
      throw new ApiError(400, 'INVALID_ID', 'Invalid analysis ID format.');
    }

    await connectToDatabase();
    const deleted = await AnalysisModel.findByIdAndDelete(id).lean();
    if (!deleted) {
      throw new ApiError(404, 'ANALYSIS_NOT_FOUND', 'Analysis not found.');
    }
    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
