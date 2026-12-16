import { AnalysisModel } from '@/lib/db/models/Analysis';
import { connectToDatabase } from '@/lib/db/mongodb';
import { handleApiError, ok } from '@/lib/utils/http';

export async function GET(req: Request) {
  try {
    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit')) || 20));
    const page = Math.max(1, Number(searchParams.get('page')) || 1);

    const [items, total] = await Promise.all([
      AnalysisModel.find()
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AnalysisModel.countDocuments(),
    ]);

    return ok({ items, total, page, limit });
  } catch (error) {
    return handleApiError(error);
  }
}
