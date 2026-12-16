import { z } from 'zod';
import { JobDescriptionModel } from '@/lib/db/models/JobDescription';
import { connectToDatabase, tryConnectDatabase } from '@/lib/db/mongodb';
import { parseJobDescription } from '@/lib/jobs/job-parser';
import { handleApiError, ok } from '@/lib/utils/http';

const CreateJobSchema = z.object({
  text: z.string().min(30),
  title: z.string().optional(),
  company: z.string().optional(),
  useLlm: z.boolean().optional().default(true),
  save: z.boolean().optional().default(true),
  bypassCache: z.boolean().optional().default(false),
});

export async function GET(req: Request) {
  try {
    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit')) || 20));
    const page = Math.max(1, Number(searchParams.get('page')) || 1);

    const [items, total] = await Promise.all([
      JobDescriptionModel.find()
        .select('-rawText')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      JobDescriptionModel.countDocuments(),
    ]);

    return ok({ items, total, page, limit });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const body = CreateJobSchema.parse(await req.json());
    const parsed = await parseJobDescription({
      rawText: body.text,
      title: body.title,
      company: body.company,
      useLlm: body.useLlm,
      bypassCache: body.bypassCache,
    });

    let savedId: string | null = null;
    if (body.save) {
      const db = await tryConnectDatabase();
      if (db) {
        const doc = await JobDescriptionModel.findOneAndUpdate(
          { contentHash: parsed.contentHash },
          { $set: parsed },
          { upsert: true, new: true }
        );
        savedId = String(doc._id);
      }
    }

    return ok(
      {
        id: savedId,
        persisted: Boolean(savedId),
        job: parsed,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
