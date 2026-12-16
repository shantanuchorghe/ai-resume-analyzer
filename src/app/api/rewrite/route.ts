import mongoose from 'mongoose';
import { z } from 'zod';
import { AnalysisModel } from '@/lib/db/models/Analysis';
import { JobDescriptionModel } from '@/lib/db/models/JobDescription';
import { ResumeModel } from '@/lib/db/models/Resume';
import { RewriteModel } from '@/lib/db/models/Rewrite';
import { connectToDatabase, tryConnectDatabase } from '@/lib/db/mongodb';
import { parseJobDescription } from '@/lib/jobs/job-parser';
import { parseResumeDocument } from '@/lib/parsers/document-parser';
import { generateResumeRewrite } from '@/lib/rewrite/resume-rewriter';
import { analyzeCompatibility } from '@/lib/scoring/compatibility-engine';
import { extractSkills } from '@/lib/skills/extractor';
import { recordTelemetry } from '@/lib/telemetry/recorder';
import type {
  CompatibilityReport,
  ParsedJobDescription,
  ParsedResume,
} from '@/lib/types';
import { ApiError, handleApiError, ok } from '@/lib/utils/http';

const RewriteRequestSchema = z.object({
  analysisId: z.string().optional(),
  resumeId: z.string().optional(),
  jobId: z.string().optional(),
  resumeText: z.string().optional(),
  jobDescription: z.string().optional(),
  jobTitle: z.string().optional(),
  tone: z.enum(['impact', 'concise', 'executive', 'technical']).optional().default('impact'),
  targetSections: z
    .array(
      z.enum([
        'contact',
        'summary',
        'experience',
        'education',
        'skills',
        'projects',
        'certifications',
        'achievements',
        'other',
      ])
    )
    .optional(),
  useLlm: z.boolean().optional().default(true),
  save: z.boolean().optional().default(true),
  bypassCache: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  const startedAt = performance.now();
  try {
    const body = RewriteRequestSchema.parse(await req.json());

    let parsedResume: ParsedResume;
    let parsedJob: ParsedJobDescription;
    let report: CompatibilityReport;
    let analysisId = body.analysisId;
    let resumeId = body.resumeId;
    let jobId = body.jobId;

    if (analysisId) {
      if (!mongoose.Types.ObjectId.isValid(analysisId)) {
        throw new ApiError(400, 'INVALID_ANALYSIS_ID', 'Invalid analysisId.');
      }
      await connectToDatabase();
      const analysis = await AnalysisModel.findById(analysisId).lean();
      if (!analysis) {
        throw new ApiError(404, 'ANALYSIS_NOT_FOUND', 'Analysis not found.');
      }
      if (!analysis.resumeId || !analysis.jobDescriptionId) {
        throw new ApiError(
          422,
          'INCOMPLETE_ANALYSIS',
          'Analysis record is missing linked resume or job description.'
        );
      }

      const [rDoc, jDoc] = await Promise.all([
        ResumeModel.findById(analysis.resumeId).lean(),
        JobDescriptionModel.findById(analysis.jobDescriptionId).lean(),
      ]);

      if (!rDoc || !jDoc) {
        throw new ApiError(
          404,
          'LINKED_RESOURCE_NOT_FOUND',
          'Linked resume or job description no longer exists.'
        );
      }

      resumeId = String(rDoc._id);
      jobId = String(jDoc._id);
      parsedResume = {
        contentHash: rDoc.contentHash,
        fileName: rDoc.fileName,
        fileType: rDoc.fileType,
        fileSizeBytes: rDoc.fileSizeBytes,
        rawText: rDoc.rawText,
        normalizedText: rDoc.normalizedText,
        contact: rDoc.contact,
        sections: rDoc.sections,
        accuracy: rDoc.accuracy,
        parseMs: rDoc.parseMs,
        cacheHit: true,
      };
      parsedJob = {
        contentHash: jDoc.contentHash,
        title: jDoc.title,
        company: jDoc.company,
        rawText: jDoc.rawText,
        normalizedText: jDoc.normalizedText,
        requiredSkills: jDoc.requiredSkills,
        preferredSkills: jDoc.preferredSkills,
        responsibilities: jDoc.responsibilities,
        seniorityLevel: jDoc.seniorityLevel,
        minYearsExperience: jDoc.minYearsExperience,
        educationRequirements: jDoc.educationRequirements,
        domainKeywords: jDoc.domainKeywords,
        parseMs: jDoc.parseMs,
        cacheHit: true,
      };
      report = analysis.report;
    } else {
      if (!body.resumeText || !body.jobDescription) {
        throw new ApiError(
          400,
          'MISSING_INPUT',
          'Provide analysisId OR both resumeText and jobDescription.'
        );
      }
      const [r, j] = await Promise.all([
        parseResumeDocument({ text: body.resumeText, fileName: 'resume.txt' }),
        parseJobDescription({
          rawText: body.jobDescription,
          title: body.jobTitle,
          useLlm: body.useLlm,
        }),
      ]);
      parsedResume = r;
      parsedJob = j;
      const skills = await extractSkills(parsedResume.normalizedText, {
        useLlm: body.useLlm,
      });
      report = await analyzeCompatibility({
        resume: parsedResume,
        resumeSkills: skills,
        job: parsedJob,
        useLlm: false, // fast baseline for rewrite context
      });
    }

    const rewrite = await generateResumeRewrite({
      resume: parsedResume,
      job: parsedJob,
      report,
      tone: body.tone,
      targetSections: body.targetSections,
      useLlm: body.useLlm,
      bypassCache: body.bypassCache,
    });

    let savedRewriteId: string | null = null;
    if (body.save) {
      const db = await tryConnectDatabase();
      if (db) {
        const doc = await RewriteModel.create({
          analysisId: analysisId || undefined,
          resumeId: resumeId || undefined,
          jobDescriptionId: jobId || undefined,
          ...rewrite,
        });
        savedRewriteId = String(doc._id);
      }
    }

    await recordTelemetry({
      operation: 'rewrite',
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      llmInferenceMs: rewrite.inferenceMs,
      cacheHit: false,
      llmUsed: rewrite.llmUsed,
      tokensUsed: rewrite.tokensUsed,
      success: true,
    });

    return ok(
      {
        rewriteId: savedRewriteId,
        persisted: Boolean(savedRewriteId),
        rewrite,
      },
      201
    );
  } catch (error) {
    await recordTelemetry({
      operation: 'rewrite',
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      cacheHit: false,
      llmUsed: false,
      success: false,
    });
    return handleApiError(error);
  }
}
