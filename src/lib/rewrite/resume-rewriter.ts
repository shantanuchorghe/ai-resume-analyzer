import { z } from 'zod';
import { groqCompleteJson, isGroqConfigured } from '@/lib/ai/groq-client';
import { getCaches } from '@/lib/cache/lru';
import type {
  CompatibilityReport,
  ParsedJobDescription,
  ParsedResume,
  ResumeSectionType,
  RewriteResult,
  RewriteTone,
  SectionSuggestion,
  StructuredResumeExport,
} from '@/lib/types';
import { sha256 } from '@/lib/utils/hash';

const LlmRewriteSchema = z.object({
  sectionSuggestions: z
    .array(
      z.object({
        section: z.enum([
          'contact',
          'summary',
          'experience',
          'education',
          'skills',
          'projects',
          'certifications',
          'achievements',
          'other',
        ]),
        heading: z.string(),
        originalContent: z.string(),
        rewrittenContent: z.string(),
        rewrittenBullets: z.array(z.string()).default([]),
        rationale: z.string(),
        keywordsAdded: z.array(z.string()).default([]),
      })
    )
    .default([]),
  structuredResume: z.object({
    summary: z.string().default(''),
    skills: z.array(z.string()).default([]),
    experience: z
      .array(
        z.object({
          heading: z.string(),
          bullets: z.array(z.string()),
        })
      )
      .default([]),
    projects: z
      .array(
        z.object({
          heading: z.string(),
          bullets: z.array(z.string()),
        })
      )
      .default([]),
    education: z.array(z.string()).default([]),
    certifications: z.array(z.string()).default([]),
  }),
});

export function buildMarkdownPreview(structured: StructuredResumeExport): string {
  const lines: string[] = [];
  if (structured.contact.name) {
    lines.push(`# ${structured.contact.name}`);
  }
  const contactLine = [
    structured.contact.email,
    structured.contact.phone,
    structured.contact.location,
    ...structured.contact.links,
  ]
    .filter(Boolean)
    .join(' | ');
  if (contactLine) {
    lines.push(contactLine);
  }

  if (structured.summary) {
    lines.push('', '## Summary', structured.summary);
  }

  if (structured.skills.length > 0) {
    lines.push('', '## Technical Skills', structured.skills.join(', '));
  }

  if (structured.experience.length > 0) {
    lines.push('', '## Experience');
    for (const exp of structured.experience) {
      lines.push(`### ${exp.heading}`);
      for (const b of exp.bullets) {
        lines.push(`- ${b}`);
      }
    }
  }

  if (structured.projects.length > 0) {
    lines.push('', '## Projects');
    for (const proj of structured.projects) {
      lines.push(`### ${proj.heading}`);
      for (const b of proj.bullets) {
        lines.push(`- ${b}`);
      }
    }
  }

  if (structured.education.length > 0) {
    lines.push('', '## Education');
    for (const ed of structured.education) {
      lines.push(`- ${ed}`);
    }
  }

  if (structured.certifications.length > 0) {
    lines.push('', '## Certifications');
    for (const cert of structured.certifications) {
      lines.push(`- ${cert}`);
    }
  }

  return lines.join('\n').trim();
}

function buildDeterministicRewrite(
  resume: ParsedResume,
  job: ParsedJobDescription,
  report: CompatibilityReport,
  tone: RewriteTone
): RewriteResult {
  const startedAt = performance.now();
  const findSection = (type: ResumeSectionType) =>
    resume.sections.find((s) => s.type === type);

  const summarySec = findSection('summary');
  const expSec = findSection('experience');
  const projSec = findSection('projects');
  const skillsSec = findSection('skills');
  const eduSec = findSection('education');
  const certSec = findSection('certifications');

  const topMatched = report.matchedRequiredSkills.slice(0, 6);
  const tailoredSummary = summarySec?.content
    ? `${summarySec.content} Focused on delivering ${job.title} outcomes with ${topMatched.join(', ')}.`
    : `Results-driven engineer targeting ${job.title} roles, bringing hands-on experience in ${topMatched.join(', ') || 'full-stack software engineering'} and measurable production delivery.`;

  const suggestions: SectionSuggestion[] = [
    {
      section: 'summary',
      heading: summarySec?.heading ?? 'Professional Summary',
      originalContent: summarySec?.content ?? '(No summary section present)',
      rewrittenContent: tailoredSummary,
      rewrittenBullets: [],
      rationale: `Tailored opening summary to foreground ${job.title} keywords and core matched skills.`,
      keywordsAdded: topMatched.slice(0, 4),
      accepted: true,
    },
  ];

  const enhanceBullet = (bullet: string): string => {
    const trimmed = bullet.replace(/^[-*•]\s+/, '').trim();
    if (/^(worked on|helped with|responsible for)\s+/i.test(trimmed)) {
      return trimmed.replace(
        /^(worked on|helped with|responsible for)\s+/i,
        'Engineered and delivered '
      );
    }
    return trimmed;
  };

  if (expSec) {
    const rewrittenBullets = expSec.items.slice(0, 12).map(enhanceBullet);
    suggestions.push({
      section: 'experience',
      heading: expSec.heading,
      originalContent: expSec.content,
      rewrittenContent: rewrittenBullets.map((b) => `- ${b}`).join('\n'),
      rewrittenBullets,
      rationale: `Strengthened action verbs in ${tone} tone while preserving factual claims.`,
      keywordsAdded: [],
      accepted: true,
    });
  }

  const combinedSkills = Array.from(
    new Set([
      ...report.matchedRequiredSkills,
      ...report.matchedPreferredSkills,
      ...(skillsSec?.items
        .flatMap((i) => i.split(/[,|•]/))
        .map((s) => s.trim())
        .filter((s) => s.length > 1 && s.length < 40) ?? []),
    ])
  ).slice(0, 24);

  const structuredResume: StructuredResumeExport = {
    contact: resume.contact,
    summary: tailoredSummary,
    skills: combinedSkills,
    experience: expSec
      ? [
          {
            heading: expSec.heading,
            bullets: expSec.items.slice(0, 12).map(enhanceBullet),
          },
        ]
      : [],
    projects: projSec
      ? [
          {
            heading: projSec.heading,
            bullets: projSec.items.slice(0, 8).map(enhanceBullet),
          },
        ]
      : [],
    education: eduSec?.items ?? [],
    certifications: certSec?.items ?? [],
  };

  return {
    tone,
    targetRole: job.title,
    sectionSuggestions: suggestions,
    structuredResume,
    markdownPreview: buildMarkdownPreview(structuredResume),
    llmUsed: false,
    inferenceMs: Math.max(1, Math.round(performance.now() - startedAt)),
  };
}

export async function generateResumeRewrite(input: {
  resume: ParsedResume;
  job: ParsedJobDescription;
  report: CompatibilityReport;
  tone?: RewriteTone;
  targetSections?: ResumeSectionType[];
  useLlm?: boolean;
  bypassCache?: boolean;
}): Promise<RewriteResult> {
  const tone: RewriteTone = input.tone ?? 'impact';
  const targetSections = input.targetSections ?? [
    'summary',
    'experience',
    'skills',
    'projects',
  ];

  const cacheKey = sha256(
    `${input.resume.contentHash}:${input.job.contentHash}:${tone}:${targetSections.join(',')}:${input.useLlm !== false}`
  );
  const cache = getCaches().rewrites;

  if (!input.bypassCache) {
    const cached = cache.get(cacheKey) as RewriteResult | undefined;
    if (cached) {
      return cached;
    }
  }

  if (input.useLlm === false || !isGroqConfigured()) {
    const fallback = buildDeterministicRewrite(
      input.resume,
      input.job,
      input.report,
      tone
    );
    cache.set(cacheKey, fallback);
    return fallback;
  }

  try {
    const relevantSections = input.resume.sections.filter(
      (s) => targetSections.includes(s.type) || s.type === 'education' || s.type === 'certifications'
    );

    const llmRes = await groqCompleteJson({
      tier: 'quality',
      temperature: 0.25,
      maxTokens: 2400,
      timeoutMs: 16000,
      schema: LlmRewriteSchema,
      systemPrompt: `You are an expert resume writer optimizing a resume for ATS compatibility and hiring manager impact in a "${tone}" tone.
Rules:
1. Never invent employers, degrees, dates, or fake metrics. Only refine phrasing, STAR/XYZ framing, clarity, and natural keyword alignment.
2. Provide section-level suggestions for: ${targetSections.join(', ')}.
3. Produce a clean, complete structuredResume object ready for PDF/DOCX export.
4. Return strictly valid JSON matching the schema.`,
      userPrompt: JSON.stringify({
        targetRole: input.job.title,
        company: input.job.company,
        tone,
        missingRequiredSkills: input.report.missingRequiredSkills.slice(0, 10),
        matchedSkills: input.report.matchedRequiredSkills.slice(0, 15),
        keyResponsibilities: input.job.responsibilities.slice(0, 6),
        recommendations: input.report.recommendations.slice(0, 5).map((r) => r.title),
        resumeSections: relevantSections.map((s) => ({
          type: s.type,
          heading: s.heading,
          content: s.content.slice(0, 1800),
        })),
      }),
    });

    const structuredResume: StructuredResumeExport = {
      contact: input.resume.contact,
      ...llmRes.data.structuredResume,
    };

    const result: RewriteResult = {
      tone,
      targetRole: input.job.title,
      sectionSuggestions: llmRes.data.sectionSuggestions.map((s) => ({
        ...s,
        accepted: true,
      })),
      structuredResume,
      markdownPreview: buildMarkdownPreview(structuredResume),
      llmUsed: true,
      inferenceMs: llmRes.inferenceMs,
      tokensUsed: llmRes.tokensUsed,
    };

    cache.set(cacheKey, result);
    return result;
  } catch {
    const fallback = buildDeterministicRewrite(
      input.resume,
      input.job,
      input.report,
      tone
    );
    return fallback;
  }
}
