import mongoose from 'mongoose';
import { JobDescriptionModel } from '@/lib/db/models/JobDescription';
import { connectToDatabase } from '@/lib/db/mongodb';
import { ApiError, handleApiError, ok } from '@/lib/utils/http';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, 'INVALID_ID', 'Invalid job ID format.');
    }

    await connectToDatabase();
    const job = await JobDescriptionModel.findById(id).lean();
    if (!job) {
      throw new ApiError(404, 'JOB_NOT_FOUND', 'Job description not found.');
    }
    return ok(job);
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
      throw new ApiError(400, 'INVALID_ID', 'Invalid job ID format.');
    }

    await connectToDatabase();
    const deleted = await JobDescriptionModel.findByIdAndDelete(id).lean();
    if (!deleted) {
      throw new ApiError(404, 'JOB_NOT_FOUND', 'Job description not found.');
    }
    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
