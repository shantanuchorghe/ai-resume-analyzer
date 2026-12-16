import { connectToDatabase } from '@/lib/db/mongodb';
import { ResumeModel } from '@/lib/db/models/Resume';
import { handleApiError, ok } from '@/lib/utils/http';
import { POST as parseResumePost } from '@/app/api/resumes/parse/route';

export async function GET(req: Request) {
  try {
    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit')) || 20));
    const page = Math.max(1, Number(searchParams.get('page')) || 1);

    const [items, total] = await Promise.all([
      ResumeModel.find()
        .select('-rawText')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ResumeModel.countDocuments(),
    ]);

    return ok({ items, total, page, limit });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  return parseResumePost(req);
}
