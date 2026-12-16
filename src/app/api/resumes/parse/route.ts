import { ResumeModel } from '@/lib/db/models/Resume';
import { tryConnectDatabase } from '@/lib/db/mongodb';
import { parseResumeFromRequest } from '@/lib/services/request-parsers';
import { recordTelemetry } from '@/lib/telemetry/recorder';
import { handleApiError, ok } from '@/lib/utils/http';

export async function POST(req: Request) {
  const startedAt = performance.now();
  try {
    const { parsed, skills, save } = await parseResumeFromRequest(req);

    let savedId: string | undefined;
    if (save) {
      const db = await tryConnectDatabase();
      if (db) {
        const doc = await ResumeModel.findOneAndUpdate(
          { contentHash: parsed.contentHash },
          {
            $set: {
              fileName: parsed.fileName,
              fileType: parsed.fileType,
              fileSizeBytes: parsed.fileSizeBytes,
              rawText: parsed.rawText,
              normalizedText: parsed.normalizedText,
              contact: parsed.contact,
              sections: parsed.sections,
              extractedSkills: skills.skills,
              senioritySignals: skills.senioritySignals,
              yearsOfExperienceEstimate: skills.yearsOfExperienceEstimate,
              accuracy: parsed.accuracy,
              parseMs: parsed.parseMs,
            },
          },
          { upsert: true, new: true }
        );
        savedId = String(doc._id);
      }
    }

    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
    await recordTelemetry({
      operation: 'parse',
      durationMs,
      parseMs: parsed.parseMs,
      parsingAccuracy: parsed.accuracy.overallAccuracy,
      cacheHit: parsed.cacheHit,
      llmUsed: skills.skills.some((s) => s.source === 'llm' || s.source === 'hybrid'),
      fileType: parsed.fileType,
      success: true,
    });

    return ok(
      {
        id: savedId ?? null,
        persisted: Boolean(savedId),
        resume: parsed,
        skills,
      },
      201
    );
  } catch (error) {
    await recordTelemetry({
      operation: 'parse',
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      cacheHit: false,
      llmUsed: false,
      success: false,
    });
    return handleApiError(error);
  }
}
