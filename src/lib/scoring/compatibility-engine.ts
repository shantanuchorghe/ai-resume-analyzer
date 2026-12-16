import { z } from 'zod';
import { groqCompleteJson, isGroqConfigured } from '@/lib/ai/groq-client';
import { getCaches } from '@/lib/cache/lru';
import type {
  CompatibilityReport,
  CompatibilityWeights,
  ExtractedSkill,
  ParsedJobDescription,
  ParsedResume,
  Recommendation,
  SemanticAlignmentResult,
  SkillExtractionResult,
  SkillMatchDetail,
} from '@/lib/types';
import { sha256 } from '@/lib/utils/hash';

export const DEFAULT_WEIGHTS: CompatibilityWeights = {
  requiredSkills: 0.4,
  preferredSkills: 0.1,
  semanticAlignment: 0.25,
  experienceAndSeniority: 0.15,
  atsFormatting: 0.1,
};

const LlmSemanticSchema = z.object({
  overallAlignmentScore: z.number().min(0).max(100),
  experienceRelevanceScore: z.number().min(0).max(100),
  responsibilityCoverage: z
    .array(
      z.object({
        responsibility: z.string(),
        covered: z.boolean(),
        evidence: z.string(),
      })
    )
    .default([]),
  strengths: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  transferableSkills: z
    .array(
      z.object({
        resumeSkill: z.string(),
        mapsToJobSkill: z.string(),
        rationale: z.string(),
      })
    )
    .default([]),
  recommendations: z
    .array(
      z.object({
        priority: z.enum(['high', 'medium', 'low']),
        category: z.enum(['skills', 'impact', 'keywords', 'structure', 'tailoring']),
        section: z
          .enum([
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
          .default('experience'),
        title: z.string(),
        description: z.string(),
        actionableExample: z.string().optional(),
        estimatedScoreLift: z.number().min(1).max(25).default(5),
      })
    )
    .default([]),
});

function tokenizeMeaningful(text: string): Set<string> {
  const stopWords = new Set([
    'with', 'and', 'the', 'for', 'that', 'this', 'from', 'into', 'your',
    'have', 'will', 'using', 'work', 'team', 'years', 'experience', 'build',
    'built', 'develop', 'developed', 'including', 'across', 'such', 'high',
  ]);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));
  return new Set(tokens);
}

function computeTokenOverlapScore(a: string, b: string): number {
  const setA = tokenizeMeaningful(a);
  const setB = tokenizeMeaningful(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setB) {
    if (setA.has(token)) intersection++;
  }
  return Math.round((intersection / setB.size) * 100);
}

function normalizeWeights(custom?: Partial<CompatibilityWeights>): CompatibilityWeights {
  const merged = { ...DEFAULT_WEIGHTS, ...custom };
  const total =
    merged.requiredSkills +
    merged.preferredSkills +
    merged.semanticAlignment +
    merged.experienceAndSeniority +
    merged.atsFormatting;

  if (total <= 0) return DEFAULT_WEIGHTS;
  return {
    requiredSkills: merged.requiredSkills / total,
    preferredSkills: merged.preferredSkills / total,
    semanticAlignment: merged.semanticAlignment / total,
    experienceAndSeniority: merged.experienceAndSeniority / total,
    atsFormatting: merged.atsFormatting / total,
  };
}

function computeSkillMatches(
  resumeSkills: ExtractedSkill[],
  resumeText: string,
  job: ParsedJobDescription
) {
  const resumeByCanon = new Map<string, ExtractedSkill>(
    resumeSkills.map((s) => [s.canonical.toLowerCase(), s])
  );
  const lowerText = resumeText.toLowerCase();

  const evaluateList = (
    list: ExtractedSkill[],
    importance: 'required' | 'preferred'
  ): SkillMatchDetail[] =>
    list.map((skill) => {
      const key = skill.canonical.toLowerCase();
      const exact = resumeByCanon.get(key);
      if (exact) {
        return {
          skill: skill.name,
          canonical: skill.canonical,
          category: skill.category,
          matchType: exact.name.toLowerCase() === skill.name.toLowerCase() ? 'exact' : 'alias',
          importance,
          evidence: `Mentioned ${exact.mentions}x in resume`,
        };
      }

      if (lowerText.includes(key)) {
        return {
          skill: skill.name,
          canonical: skill.canonical,
          category: skill.category,
          matchType: 'alias',
          importance,
          evidence: 'Found via normalized text match',
        };
      }

      return {
        skill: skill.name,
        canonical: skill.canonical,
        category: skill.category,
        matchType: 'missing',
        importance,
      };
    });

  const requiredDetails = evaluateList(job.requiredSkills, 'required');
  const preferredDetails = evaluateList(job.preferredSkills, 'preferred');

  return {
    allDetails: [...requiredDetails, ...preferredDetails],
    requiredDetails,
    preferredDetails,
  };
}

function scoreExperienceAndSeniority(
  resumeSkills: SkillExtractionResult,
  job: ParsedJobDescription
): { score: number; rationale: string } {
  const candidateYears = resumeSkills.yearsOfExperienceEstimate;
  const requiredYears = job.minYearsExperience;

  let yearsScore = 75;
  let yearsNote = 'Years of experience not explicitly constrained.';

  if (requiredYears !== null && candidateYears !== null) {
    if (candidateYears >= requiredYears) {
      yearsScore = 100;
      yearsNote = `Candidate (~${candidateYears} yrs) meets/exceeds requirement (${requiredYears}+ yrs).`;
    } else {
      const ratio = Math.max(0, candidateYears / Math.max(1, requiredYears));
      yearsScore = Math.round(40 + ratio * 55);
      yearsNote = `Candidate (~${candidateYears} yrs) is slightly below target (${requiredYears}+ yrs).`;
    }
  } else if (requiredYears !== null && candidateYears === null) {
    yearsScore = 60;
    yearsNote = `Job requests ${requiredYears}+ years; total years unclear from resume dates.`;
  }

  const seniorityOrder: Record<string, number> = {
    junior: 1,
    mid: 2,
    senior: 3,
    staff: 4,
  };
  const jobRank = seniorityOrder[job.seniorityLevel.toLowerCase()] ?? 2;
  const candidateSignalText = resumeSkills.senioritySignals.join(' ').toLowerCase();
  let candidateRank = 2;
  if (candidateSignalText.includes('principal') || candidateSignalText.includes('staff')) {
    candidateRank = 4;
  } else if (candidateSignalText.includes('senior') || candidateSignalText.includes('lead')) {
    candidateRank = 3;
  } else if (candidateSignalText.includes('junior') || candidateSignalText.includes('intern')) {
    candidateRank = 1;
  }

  const seniorityScore =
    candidateRank >= jobRank ? 95 : Math.max(45, 95 - (jobRank - candidateRank) * 22);
  const finalScore = Math.round(yearsScore * 0.65 + seniorityScore * 0.35);

  return {
    score: finalScore,
    rationale: `${yearsNote} Target seniority: ${job.seniorityLevel}.`,
  };
}

function scoreAtsFormatting(resume: ParsedResume): { score: number; rationale: string } {
  const acc = resume.accuracy;
  const hasQuantifiedImpact = /\b\d+(?:\.\d+)?%|\$\d+|\b\d+x\b|\b\d+\s*(?:ms|s|users|requests|engineers)\b/i.test(
    resume.normalizedText
  );

  let score = Math.round(acc.overallAccuracy * 80);
  if (hasQuantifiedImpact) score += 20;
  else score += 5;

  score = Math.min(100, Math.max(0, score));
  const rationale = hasQuantifiedImpact
    ? `Strong parsing accuracy (${Math.round(acc.overallAccuracy * 100)}%) with quantified metrics detected.`
    : `Parsing accuracy ${Math.round(acc.overallAccuracy * 100)}%; adding quantified impact metrics will improve ATS/recruiter signal.`;

  return { score, rationale };
}

function computeGrade(score: number): CompatibilityReport['grade'] {
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 55) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}

function buildDeterministicRecommendations(
  missingRequired: string[],
  missingPreferred: string[],
  resume: ParsedResume,
  semantic: SemanticAlignmentResult
): Recommendation[] {
  const recs: Recommendation[] = [];

  if (missingRequired.length > 0) {
    recs.push({
      id: 'rec-missing-required',
      priority: 'high',
      category: 'skills',
      section: 'skills',
      title: `Address ${missingRequired.length} missing required skill(s)`,
      description: `The job description emphasizes ${missingRequired.slice(0, 6).join(', ')}. Highlight real project usage or add verified proficiency in your Skills and Experience sections.`,
      actionableExample: `Integrate ${missingRequired.slice(0, 3).join(', ')} into relevant project/work bullet points with measurable outcomes.`,
      estimatedScoreLift: Math.min(20, missingRequired.length * 4),
    });
  }

  const hasMetrics = /\b\d+(?:\.\d+)?%|\$\d+|\b\d+x\b|\b\d+\s*(?:ms|s|users|requests)\b/i.test(
    resume.normalizedText
  );
  if (!hasMetrics) {
    recs.push({
      id: 'rec-quantify-impact',
      priority: 'high',
      category: 'impact',
      section: 'experience',
      title: 'Quantify engineering & business impact in Experience bullets',
      description:
        'Resumes with concrete latency, throughput, accuracy, or revenue metrics score significantly higher in recruiter and semantic reviews.',
      actionableExample:
        'Change "Improved API speed" to "Optimized inference pipeline and caching, cutting p95 latency by 42% (from 1.9s to 1.1s)."',
      estimatedScoreLift: 10,
    });
  }

  if (!resume.sections.some((s) => s.type === 'summary')) {
    recs.push({
      id: 'rec-add-summary',
      priority: 'medium',
      category: 'structure',
      section: 'summary',
      title: 'Add a targeted 2-3 sentence Professional Summary',
      description:
        'A role-aligned summary at the top anchors semantic matching and immediately signals fit for the target position.',
      estimatedScoreLift: 6,
    });
  }

  if (missingPreferred.length > 0) {
    recs.push({
      id: 'rec-preferred-skills',
      priority: 'low',
      category: 'keywords',
      section: 'skills',
      title: 'Incorporate preferred / bonus technologies where applicable',
      description: `Consider highlighting experience with ${missingPreferred.slice(0, 4).join(', ')} if you have used them in side projects or production work.`,
      estimatedScoreLift: Math.min(8, missingPreferred.length * 2),
    });
  }

  if (semantic.gaps.length > 0) {
    recs.push({
      id: 'rec-responsibility-gaps',
      priority: 'medium',
      category: 'tailoring',
      section: 'experience',
      title: 'Align bullet points with core job responsibilities',
      description: semantic.gaps[0],
      estimatedScoreLift: 7,
    });
  }

  return recs;
}

export async function analyzeCompatibility(input: {
  resume: ParsedResume;
  resumeSkills: SkillExtractionResult;
  job: ParsedJobDescription;
  weights?: Partial<CompatibilityWeights>;
  useLlm?: boolean;
  bypassCache?: boolean;
}): Promise<CompatibilityReport> {
  const totalStart = performance.now();
  const weights = normalizeWeights(input.weights);
  const cacheKey = sha256(
    `${input.resume.contentHash}:${input.job.contentHash}:${JSON.stringify(weights)}:${input.useLlm !== false}`
  );

  const semanticCache = getCaches().semanticMatches;
  const cachedSemantic = !input.bypassCache
    ? (semanticCache.get(cacheKey) as
        | { semantic: SemanticAlignmentResult; llmRecs: Recommendation[] }
        | undefined)
    : undefined;

  const { allDetails, requiredDetails, preferredDetails } = computeSkillMatches(
    input.resumeSkills.skills,
    input.resume.normalizedText,
    input.job
  );

  let semantic: SemanticAlignmentResult;
  let llmRecommendations: Recommendation[] = [];
  let semanticMatchMs = 0;

  if (cachedSemantic) {
    semantic = { ...cachedSemantic.semantic, llmInferenceMs: 0 };
    llmRecommendations = cachedSemantic.llmRecs;
  } else {
    const semStart = performance.now();

    // Deterministic baseline semantic score (always computed for speed & fallback)
    const tokenAlignment = computeTokenOverlapScore(
      input.resume.normalizedText,
      `${input.job.title} ${input.job.responsibilities.join(' ')} ${input.job.normalizedText}`
    );
    const baselineCoverage = input.job.responsibilities.slice(0, 6).map((resp) => {
      const overlap = computeTokenOverlapScore(input.resume.normalizedText, resp);
      return {
        responsibility: resp,
        covered: overlap >= 28,
        evidence:
          overlap >= 28
            ? `Token & skill alignment (${overlap}% overlap)`
            : 'Limited direct evidence found in resume text',
      };
    });

    const coveredCount = baselineCoverage.filter((c) => c.covered).length;
    const baselineOverall = Math.min(
      95,
      Math.max(
        20,
        Math.round(
          tokenAlignment * 0.55 +
            (baselineCoverage.length > 0
              ? (coveredCount / baselineCoverage.length) * 100 * 0.45
              : tokenAlignment * 0.45)
        )
      )
    );

    semantic = {
      overallAlignmentScore: baselineOverall,
      experienceRelevanceScore: baselineOverall,
      responsibilityCoverage: baselineCoverage,
      strengths: requiredDetails
        .filter((d) => d.matchType !== 'missing')
        .slice(0, 5)
        .map((d) => `Demonstrated ${d.canonical} (${d.evidence ?? 'matched'})`),
      gaps: requiredDetails
        .filter((d) => d.matchType === 'missing')
        .slice(0, 4)
        .map((d) => `Missing direct evidence for required skill: ${d.canonical}`),
      transferableSkills: [],
      llmUsed: false,
      llmInferenceMs: 0,
    };

    if (input.useLlm !== false && isGroqConfigured()) {
      try {
        const missingReq = requiredDetails
          .filter((d) => d.matchType === 'missing')
          .map((d) => d.canonical);

        const llmRes = await groqCompleteJson({
          tier: 'quality',
          temperature: 0.15,
          maxTokens: 1600,
          schema: LlmSemanticSchema,
          systemPrompt:
            'You are an expert ATS and senior technical recruiter. Compare the resume against the job description semantically (beyond exact keywords: evaluate architectural depth, ownership, impact, and transferable skills). Return valid JSON strictly matching the requested schema. Do NOT fabricate skills the candidate lacks.',
          userPrompt: JSON.stringify({
            jobTitle: input.job.title,
            seniority: input.job.seniorityLevel,
            requiredSkills: input.job.requiredSkills.map((s) => s.canonical),
            missingRequiredCandidates: missingReq,
            responsibilities: input.job.responsibilities.slice(0, 8),
            resumeSections: input.resume.sections.map((s) => ({
              type: s.type,
              heading: s.heading,
              content: s.content.slice(0, 1200),
            })),
          }),
        });

        const d = llmRes.data;
        semantic = {
          overallAlignmentScore: Math.round(d.overallAlignmentScore),
          experienceRelevanceScore: Math.round(d.experienceRelevanceScore),
          responsibilityCoverage: d.responsibilityCoverage,
          strengths: d.strengths,
          gaps: d.gaps,
          transferableSkills: d.transferableSkills,
          llmUsed: true,
          llmInferenceMs: llmRes.inferenceMs,
          tokensUsed: llmRes.tokensUsed,
        };

        llmRecommendations = d.recommendations.map((rec, idx) => ({
          id: `llm-rec-${idx + 1}`,
          ...rec,
        }));

        // Upgrade skill matches to 'semantic' when LLM identifies transferable coverage
        const transferableMap = new Map(
          d.transferableSkills.map((t) => [t.mapsToJobSkill.toLowerCase(), t])
        );
        for (const detail of allDetails) {
          if (detail.matchType === 'missing') {
            const tr = transferableMap.get(detail.canonical.toLowerCase());
            if (tr) {
              detail.matchType = 'semantic';
              detail.evidence = `Transferable via ${tr.resumeSkill}: ${tr.rationale}`;
            }
          }
        }
      } catch {
        // Retain deterministic semantic fallback
      }
    }

    semanticMatchMs = Math.max(1, Math.round(performance.now() - semStart));
    semanticCache.set(cacheKey, { semantic, llmRecs: llmRecommendations });
  }

  const scoreStart = performance.now();

  // Compute sub-scores (semantic match earns 70% credit vs exact/alias 100%)
  const calcSkillScore = (details: SkillMatchDetail[]) => {
    if (details.length === 0) return 100;
    const points = details.reduce((sum, d) => {
      if (d.matchType === 'exact' || d.matchType === 'alias') return sum + 1;
      if (d.matchType === 'semantic') return sum + 0.7;
      return sum;
    }, 0);
    return Math.round((points / details.length) * 100);
  };

  const reqScore = calcSkillScore(requiredDetails);
  const prefScore = calcSkillScore(preferredDetails);
  const expResult = scoreExperienceAndSeniority(input.resumeSkills, input.job);
  const atsResult = scoreAtsFormatting(input.resume);

  const breakdown = {
    requiredSkills: {
      score: reqScore,
      weight: weights.requiredSkills,
      weightedContribution: Number((reqScore * weights.requiredSkills).toFixed(2)),
      rationale: `${requiredDetails.filter((d) => d.matchType !== 'missing').length}/${requiredDetails.length} required skills matched.`,
    },
    preferredSkills: {
      score: prefScore,
      weight: weights.preferredSkills,
      weightedContribution: Number((prefScore * weights.preferredSkills).toFixed(2)),
      rationale:
        preferredDetails.length > 0
          ? `${preferredDetails.filter((d) => d.matchType !== 'missing').length}/${preferredDetails.length} preferred skills matched.`
          : 'No separate preferred skills listed in job description.',
    },
    semanticAlignment: {
      score: semantic.overallAlignmentScore,
      weight: weights.semanticAlignment,
      weightedContribution: Number(
        (semantic.overallAlignmentScore * weights.semanticAlignment).toFixed(2)
      ),
      rationale: semantic.llmUsed
        ? 'Evaluated via Groq LLM semantic responsibility & impact alignment.'
        : 'Evaluated via deterministic responsibility & contextual token alignment.',
    },
    experienceAndSeniority: {
      score: expResult.score,
      weight: weights.experienceAndSeniority,
      weightedContribution: Number(
        (expResult.score * weights.experienceAndSeniority).toFixed(2)
      ),
      rationale: expResult.rationale,
    },
    atsFormatting: {
      score: atsResult.score,
      weight: weights.atsFormatting,
      weightedContribution: Number(
        (atsResult.score * weights.atsFormatting).toFixed(2)
      ),
      rationale: atsResult.rationale,
    },
  };

  const overallScore = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        breakdown.requiredSkills.weightedContribution +
          breakdown.preferredSkills.weightedContribution +
          breakdown.semanticAlignment.weightedContribution +
          breakdown.experienceAndSeniority.weightedContribution +
          breakdown.atsFormatting.weightedContribution
      )
    )
  );

  const matchedRequiredSkills = requiredDetails
    .filter((d) => d.matchType !== 'missing')
    .map((d) => d.canonical);
  const missingRequiredSkills = requiredDetails
    .filter((d) => d.matchType === 'missing')
    .map((d) => d.canonical);
  const matchedPreferredSkills = preferredDetails
    .filter((d) => d.matchType !== 'missing')
    .map((d) => d.canonical);
  const missingPreferredSkills = preferredDetails
    .filter((d) => d.matchType === 'missing')
    .map((d) => d.canonical);

  const fallbackRecs = buildDeterministicRecommendations(
    missingRequiredSkills,
    missingPreferredSkills,
    input.resume,
    semantic
  );
  const recommendations =
    llmRecommendations.length > 0 ? llmRecommendations : fallbackRecs;

  const scoringMs = Math.max(1, Math.round(performance.now() - scoreStart));
  const totalMs = Math.max(1, Math.round(performance.now() - totalStart));

  return {
    overallScore,
    grade: computeGrade(overallScore),
    weights,
    breakdown,
    skillMatches: allDetails,
    matchedRequiredSkills,
    missingRequiredSkills,
    matchedPreferredSkills,
    missingPreferredSkills,
    semanticAlignment: semantic,
    recommendations,
    timings: {
      resumeParseMs: input.resume.parseMs,
      jobParseMs: input.job.parseMs,
      skillExtractionMs: input.resumeSkills.extractionMs,
      semanticMatchMs,
      scoringMs,
      totalMs,
      cacheHit: Boolean(cachedSemantic),
    },
  };
}
