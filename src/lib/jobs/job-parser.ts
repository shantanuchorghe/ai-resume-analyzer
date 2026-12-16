import { z } from 'zod';
import { groqCompleteJson, isGroqConfigured } from '@/lib/ai/groq-client';
import { getCaches } from '@/lib/cache/lru';
import {
  estimateYearsOfExperience,
  extractDeterministicSkills,
} from '@/lib/skills/extractor';
import { canonicalizeSkillName } from '@/lib/skills/taxonomy';
import type { ExtractedSkill, ParsedJobDescription } from '@/lib/types';
import { cleanText, sha256 } from '@/lib/utils/hash';
import { ApiError } from '@/lib/utils/http';

const LlmJobSchema = z.object({
  title: z.string().optional(),
  company: z.string().optional(),
  requiredSkills: z.array(z.string()).default([]),
  preferredSkills: z.array(z.string()).default([]),
  responsibilities: z.array(z.string()).default([]),
  seniorityLevel: z.string().default('mid'),
  minYearsExperience: z.number().nullable().default(null),
  educationRequirements: z.array(z.string()).default([]),
  domainKeywords: z.array(z.string()).default([]),
});

function inferTitle(text: string): string {
  const firstLines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of firstLines.slice(0, 4)) {
    const titleMatch = line.match(/^(?:role|position|job\s*title|title)\s*:\s*(.+)$/i);
    if (titleMatch?.[1]) return titleMatch[1].trim();
    if (line.length <= 80 && !line.endsWith('.')) return line;
  }
  return 'Target Role';
}

function splitRequiredVsPreferred(
  text: string,
  allSkills: ExtractedSkill[]
): { required: ExtractedSkill[]; preferred: ExtractedSkill[] } {
  const preferredSplit = text.split(
    /\b(?:preferred|nice\s+to\s+have|bonus|plus|good\s+to\s+have)\b/i
  );

  if (preferredSplit.length < 2) {
    return { required: allSkills, preferred: [] };
  }

  const preferredSection = preferredSplit.slice(1).join('\n').toLowerCase();
  const requiredSection = preferredSplit[0].toLowerCase();

  const required: ExtractedSkill[] = [];
  const preferred: ExtractedSkill[] = [];

  for (const skill of allSkills) {
    const token = skill.canonical.toLowerCase();
    const inRequired = requiredSection.includes(token);
    const inPreferred = preferredSection.includes(token);

    if (inPreferred && !inRequired) {
      preferred.push(skill);
    } else {
      required.push(skill);
    }
  }

  return { required, preferred };
}

function extractResponsibilitiesDeterministic(text: string): string[] {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const bullets = lines
    .filter((l) => /^[-*•]\s+/.test(l))
    .map((l) => l.replace(/^[-*•]\s+/, '').trim())
    .filter((l) => l.length >= 20);

  if (bullets.length > 0) {
    return bullets.slice(0, 12);
  }

  return lines
    .filter((l) => l.length >= 30 && l.length <= 220)
    .slice(0, 8);
}

function inferSeniority(text: string): string {
  if (/\b(?:staff|principal|distinguished|architect)\b/i.test(text)) return 'staff';
  if (/\b(?:senior|sr\.?|lead)\b/i.test(text)) return 'senior';
  if (/\b(?:junior|jr\.?|entry[\s-]?level|intern|graduate)\b/i.test(text)) return 'junior';
  return 'mid';
}

function mapSkillNames(names: string[]): ExtractedSkill[] {
  const seen = new Set<string>();
  const out: ExtractedSkill[] = [];

  for (const name of names) {
    const clean = name.trim();
    if (!clean) continue;
    const canon = canonicalizeSkillName(clean);
    const key = canon.canonical.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: clean,
      canonical: canon.canonical,
      category: canon.category,
      source: canon.known ? 'hybrid' : 'llm',
      mentions: 1,
    });
  }
  return out;
}

export async function parseJobDescription(input: {
  rawText: string;
  title?: string;
  company?: string;
  useLlm?: boolean;
  bypassCache?: boolean;
}): Promise<ParsedJobDescription> {
  const startedAt = performance.now();
  const normalizedText = cleanText(input.rawText);

  if (!normalizedText || normalizedText.length < 30) {
    throw new ApiError(
      400,
      'INVALID_JOB_DESCRIPTION',
      'Job description text must be at least 30 characters.'
    );
  }

  const contentHash = sha256(
    `${input.title ?? ''}|${input.company ?? ''}|${normalizedText}`
  );
  const cache = getCaches().parsedJobs;

  if (!input.bypassCache) {
    const cached = cache.get(contentHash) as ParsedJobDescription | undefined;
    if (cached) {
      return {
        ...cached,
        parseMs: Math.max(1, Math.round(performance.now() - startedAt)),
        cacheHit: true,
      };
    }
  }

  const deterministicSkills = extractDeterministicSkills(normalizedText);
  const split = splitRequiredVsPreferred(normalizedText, deterministicSkills);
  let requiredSkills = split.required;
  let preferredSkills = split.preferred;
  let responsibilities = extractResponsibilitiesDeterministic(normalizedText);
  let title = input.title?.trim() || inferTitle(normalizedText);
  let company = input.company?.trim();
  let seniorityLevel = inferSeniority(normalizedText);
  let minYearsExperience = estimateYearsOfExperience(normalizedText);
  let educationRequirements: string[] = [];
  let domainKeywords: string[] = [];

  if (input.useLlm !== false && isGroqConfigured()) {
    try {
      const llmRes = await groqCompleteJson({
        tier: 'fast',
        temperature: 0.1,
        maxTokens: 900,
        schema: LlmJobSchema,
        systemPrompt:
          'Parse the job description into concise structured JSON with keys: title, company, requiredSkills (array of skill strings), preferredSkills (array of skill strings), responsibilities (max 8 short strings), seniorityLevel ("junior"|"mid"|"senior"|"staff"), minYearsExperience (number|null), educationRequirements (array), domainKeywords (array).',
        userPrompt: normalizedText.slice(0, 5000),
      });

      const d = llmRes.data;
      if (!input.title && d.title) title = d.title;
      if (!company && d.company) company = d.company;
      if (d.seniorityLevel) seniorityLevel = d.seniorityLevel;
      if (d.minYearsExperience !== null) minYearsExperience = d.minYearsExperience;
      if (d.responsibilities.length > 0) responsibilities = d.responsibilities.slice(0, 10);
      educationRequirements = d.educationRequirements;
      domainKeywords = d.domainKeywords;

      const llmReq = mapSkillNames(d.requiredSkills);
      const llmPref = mapSkillNames(d.preferredSkills);
      if (llmReq.length > 0) {
        const mergedReq = new Map<string, ExtractedSkill>(
          requiredSkills.map((s) => [s.canonical.toLowerCase(), s])
        );
        for (const s of llmReq) {
          if (!mergedReq.has(s.canonical.toLowerCase())) {
            mergedReq.set(s.canonical.toLowerCase(), s);
          }
        }
        requiredSkills = Array.from(mergedReq.values());
      }
      if (llmPref.length > 0) {
        const reqKeys = new Set(requiredSkills.map((s) => s.canonical.toLowerCase()));
        const mergedPref = new Map<string, ExtractedSkill>(
          preferredSkills.map((s) => [s.canonical.toLowerCase(), s])
        );
        for (const s of llmPref) {
          const k = s.canonical.toLowerCase();
          if (!reqKeys.has(k) && !mergedPref.has(k)) {
            mergedPref.set(k, s);
          }
        }
        preferredSkills = Array.from(mergedPref.values());
      }
    } catch {
      // Deterministic parse already populated; fall back gracefully
    }
  }

  const parsed: ParsedJobDescription = {
    contentHash,
    title,
    company,
    rawText: input.rawText,
    normalizedText,
    requiredSkills,
    preferredSkills,
    responsibilities,
    seniorityLevel,
    minYearsExperience,
    educationRequirements,
    domainKeywords,
    parseMs: Math.max(1, Math.round(performance.now() - startedAt)),
    cacheHit: false,
  };

  cache.set(contentHash, parsed);
  return parsed;
}
