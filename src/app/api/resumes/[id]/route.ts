import mongoose from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongodb';
import { ResumeModel } from '@/lib/db/models/Resume';
import { ApiError, handleApiError, ok } from '@/lib/utils/http';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, 'INVALID_ID', 'Invalid resume ID format.');
    }

    await connectToDatabase();
    const resume = await ResumeModel.findById(id).lean();
    if (!resume) {
      throw new ApiError(404, 'RESUME_NOT_FOUND', 'Resume not found.');
    }
    return ok(resume);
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
      throw new ApiError(400, 'INVALID_ID', 'Invalid resume ID format.');
    }

    await connectToDatabase();
    const deleted = await ResumeModel.findByIdAndDelete(id).lean();
    if (!deleted) {
      throw new ApiError(404, 'RESUME_NOT_FOUND', 'Resume not found.');
    }
    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
