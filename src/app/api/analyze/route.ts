import mongoose from 'mongoose';
import { z } from 'zod';
import { AnalysisModel } from '@/lib/db/models/Analysis';
import { JobDescriptionModel } from '@/lib/db/models/JobDescription';
import { ResumeModel } from '@/lib/db/models/Resume';
import { connectToDatabase, tryConnectDatabase } from '@/lib/db/mongodb';
import { parseJobDescription } from '@/lib/jobs/job-parser';
import { parseResumeDocument } from '@/lib/parsers/document-parser';
import { analyzeCompatibility } from '@/lib/scoring/compatibility-engine';
import { extractSkills } from '@/lib/skills/extractor';
import { recordTelemetry } from '@/lib/telemetry/recorder';
import type {
  ParsedJobDescription,
  ParsedResume,
  SkillExtractionResult,
} from '@/lib/types';
import { sha256 } from '@/lib/utils/hash';
import { ApiError, handleApiError, ok } from '@/lib/utils/http';

const WeightsSchema = z
  .object({
    requiredSkills: z.number().min(0).max(1).optional(),
    preferredSkills: z.number().min(0).max(1).optional(),
    semanticAlignment: z.number().min(0).max(1).optional(),
    experienceAndSeniority: z.number().min(0).max(1).optional(),
    atsFormatting: z.number().min(0).max(1).optional(),
  })
  .optional();

const AnalyzeJsonSchema = z.object({
  resumeId: z.string().optional(),
  resumeText: z.string().optional(),
  fileName: z.string().optional(),
  jobId: z.string().optional(),
  jobDescription: z.string().optional(),
  jobTitle: z.string().optional(),
  company: z.string().optional(),
  weights: WeightsSchema,
  useLlm: z.boolean().optional().default(true),
  save: z.boolean().optional().default(true),
  bypassCache: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  const startedAt = performance.now();
  try {
    const contentType = req.headers.get('content-type') || '';

    let resumeId: string | undefined;
    let jobId: string | undefined;
    let resumeBuffer: Buffer | undefined;
    let resumeFileName = 'resume.txt';
    let resumeMimeType: string | undefined;
    let resumeText: string | undefined;
    let jobDescription: string | undefined;
    let jobTitle: string | undefined;
    let company: string | undefined;
    let weights: z.infer<typeof WeightsSchema>;
    let useLlm = true;
    let save = true;
    let bypassCache = false;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      if (file instanceof File) {
        resumeBuffer = Buffer.from(await file.arrayBuffer());
        resumeFileName = file.name;
        resumeMimeType = file.type;
      }
      resumeId = (formData.get('resumeId') as string) || undefined;
      resumeText = (formData.get('resumeText') as string) || undefined;
      jobId = (formData.get('jobId') as string) || undefined;
      jobDescription = (formData.get('jobDescription') as string) || undefined;
      jobTitle = (formData.get('jobTitle') as string) || undefined;
      company = (formData.get('company') as string) || undefined;
      useLlm = formData.get('useLlm') !== 'false';
      save = formData.get('save') !== 'false';
      bypassCache = formData.get('bypassCache') === 'true';

      const weightsRaw = formData.get('weights');
      if (typeof weightsRaw === 'string' && weightsRaw.trim()) {
        weights = WeightsSchema.parse(JSON.parse(weightsRaw));
      }
    } else {
      const body = AnalyzeJsonSchema.parse(await req.json());
      resumeId = body.resumeId;
      resumeText = body.resumeText;
      resumeFileName = body.fileName ?? 'resume.txt';
      jobId = body.jobId;
      jobDescription = body.jobDescription;
      jobTitle = body.jobTitle;
      company = body.company;
      weights = body.weights;
      useLlm = body.useLlm;
      save = body.save;
      bypassCache = body.bypassCache;
    }

    if (!resumeId && !resumeBuffer && !resumeText) {
      throw new ApiError(
        400,
        'MISSING_RESUME',
        'Provide resumeId, resumeText, or a resume file.'
      );
    }
    if (!jobId && !jobDescription) {
      throw new ApiError(
        400,
        'MISSING_JOB_DESCRIPTION',
        'Provide jobId or jobDescription text.'
      );
    }

    const resolveResume = async (): Promise<{
      parsed: ParsedResume;
      skills: SkillExtractionResult;
      id?: string;
    }> => {
      if (resumeId) {
        if (!mongoose.Types.ObjectId.isValid(resumeId)) {
          throw new ApiError(400, 'INVALID_RESUME_ID', 'Invalid resumeId.');
        }
        await connectToDatabase();
        const doc = await ResumeModel.findById(resumeId).lean();
        if (!doc) {
          throw new ApiError(404, 'RESUME_NOT_FOUND', 'Resume not found.');
        }
        const parsed: ParsedResume = {
          contentHash: doc.contentHash,
          fileName: doc.fileName,
          fileType: doc.fileType,
          fileSizeBytes: doc.fileSizeBytes,
          rawText: doc.rawText,
          normalizedText: doc.normalizedText,
          contact: doc.contact,
          sections: doc.sections,
          accuracy: doc.accuracy,
          parseMs: doc.parseMs,
          cacheHit: true,
        };
        const skills = await extractSkills(parsed.normalizedText, { useLlm });
        return { parsed, skills, id: String(doc._id) };
      }

      const parsed = await parseResumeDocument({
        buffer: resumeBuffer,
        text: resumeText,
        fileName: resumeFileName,
        mimeType: resumeMimeType,
        bypassCache,
      });
      const skills = await extractSkills(parsed.normalizedText, { useLlm });
      return { parsed, skills };
    };

    const resolveJob = async (): Promise<{
      job: ParsedJobDescription;
      id?: string;
    }> => {
      if (jobId) {
        if (!mongoose.Types.ObjectId.isValid(jobId)) {
          throw new ApiError(400, 'INVALID_JOB_ID', 'Invalid jobId.');
        }
        await connectToDatabase();
        const doc = await JobDescriptionModel.findById(jobId).lean();
        if (!doc) {
          throw new ApiError(404, 'JOB_NOT_FOUND', 'Job description not found.');
        }
        return {
          id: String(doc._id),
          job: {
            contentHash: doc.contentHash,
            title: doc.title,
            company: doc.company,
            rawText: doc.rawText,
            normalizedText: doc.normalizedText,
            requiredSkills: doc.requiredSkills,
            preferredSkills: doc.preferredSkills,
            responsibilities: doc.responsibilities,
            seniorityLevel: doc.seniorityLevel,
            minYearsExperience: doc.minYearsExperience,
            educationRequirements: doc.educationRequirements,
            domainKeywords: doc.domainKeywords,
            parseMs: doc.parseMs,
            cacheHit: true,
          },
        };
      }

      const job = await parseJobDescription({
        rawText: jobDescription!,
        title: jobTitle,
        company,
        useLlm,
        bypassCache,
      });
      return { job };
    };

    // Execute resume & job parsing concurrently to minimize latency
    const [resumeBundle, jobBundle] = await Promise.all([
      resolveResume(),
      resolveJob(),
    ]);

    const report = await analyzeCompatibility({
      resume: resumeBundle.parsed,
      resumeSkills: resumeBundle.skills,
      job: jobBundle.job,
      weights,
      useLlm,
      bypassCache,
    });

    let savedAnalysisId: string | null = null;
    let savedResumeId = resumeBundle.id ?? null;
    let savedJobId = jobBundle.id ?? null;

    if (save) {
      const db = await tryConnectDatabase();
      if (db) {
        if (!savedResumeId) {
          const rDoc = await ResumeModel.findOneAndUpdate(
            { contentHash: resumeBundle.parsed.contentHash },
            {
              $set: {
                ...resumeBundle.parsed,
                extractedSkills: resumeBundle.skills.skills,
                senioritySignals: resumeBundle.skills.senioritySignals,
                yearsOfExperienceEstimate:
                  resumeBundle.skills.yearsOfExperienceEstimate,
              },
            },
            { upsert: true, new: true }
          );
          savedResumeId = String(rDoc._id);
        }

        if (!savedJobId) {
          const jDoc = await JobDescriptionModel.findOneAndUpdate(
            { contentHash: jobBundle.job.contentHash },
            { $set: jobBundle.job },
            { upsert: true, new: true }
          );
          savedJobId = String(jDoc._id);
        }

        const analysisDoc = await AnalysisModel.create({
          resumeId: savedResumeId,
          jobDescriptionId: savedJobId,
          cacheKey: sha256(
            `${resumeBundle.parsed.contentHash}:${jobBundle.job.contentHash}`
          ),
          resumeFileName: resumeBundle.parsed.fileName,
          jobTitle: jobBundle.job.title,
          report,
        });
        savedAnalysisId = String(analysisDoc._id);
      }
    }

    const totalRequestMs = Math.max(1, Math.round(performance.now() - startedAt));
    await recordTelemetry({
      operation: 'analyze',
      durationMs: totalRequestMs,
      parseMs: resumeBundle.parsed.parseMs,
      llmInferenceMs: report.semanticAlignment.llmInferenceMs,
      parsingAccuracy: resumeBundle.parsed.accuracy.overallAccuracy,
      cacheHit: report.timings.cacheHit,
      llmUsed: report.semanticAlignment.llmUsed,
      tokensUsed: report.semanticAlignment.tokensUsed,
      fileType: resumeBundle.parsed.fileType,
      success: true,
    });

    return ok({
      analysisId: savedAnalysisId,
      resumeId: savedResumeId,
      jobId: savedJobId,
      persisted: Boolean(savedAnalysisId),
      resumeSummary: {
        fileName: resumeBundle.parsed.fileName,
        fileType: resumeBundle.parsed.fileType,
        contact: resumeBundle.parsed.contact,
        accuracy: resumeBundle.parsed.accuracy,
        extractedSkills: resumeBundle.skills,
      },
      jobSummary: {
        title: jobBundle.job.title,
        company: jobBundle.job.company,
        seniorityLevel: jobBundle.job.seniorityLevel,
        minYearsExperience: jobBundle.job.minYearsExperience,
        requiredSkillsCount: jobBundle.job.requiredSkills.length,
        preferredSkillsCount: jobBundle.job.preferredSkills.length,
      },
      report,
    });
  } catch (error) {
    await recordTelemetry({
      operation: 'analyze',
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      cacheHit: false,
      llmUsed: false,
      success: false,
    });
    return handleApiError(error);
  }
}
