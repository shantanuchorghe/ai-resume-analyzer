import { z } from 'zod';
import { groqCompleteJson, isGroqConfigured } from '@/lib/ai/groq-client';
import {
  ALIAS_TO_SKILL,
  canonicalizeSkillName,
  SKILL_TAXONOMY,
} from '@/lib/skills/taxonomy';
import type {
  ExtractedSkill,
  SkillCategory,
  SkillExtractionResult,
} from '@/lib/types';

const CATEGORY_KEYS: SkillCategory[] = [
  'languages',
  'frameworks',
  'databases',
  'cloudDevOps',
  'aiData',
  'tools',
  'softSkills',
  'domain',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Precompile alias matchers once for sub-10ms extraction
const COMPILED_MATCHERS = SKILL_TAXONOMY.map((def) => {
  const patterns = [def.canonical, ...def.aliases].map((alias) => {
    const escaped = escapeRegex(alias);
    // Use non-alphanumeric boundary so "C++" / "C#" / "Node.js" match cleanly
    return new RegExp(`(?:^|[^a-zA-Z0-9+#.])${escaped}(?=$|[^a-zA-Z0-9+#])`, 'gi');
  });
  return { def, patterns };
});

export function extractDeterministicSkills(text: string): ExtractedSkill[] {
  const results = new Map<string, ExtractedSkill>();

  for (const { def, patterns } of COMPILED_MATCHERS) {
    let mentions = 0;
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      const matches = text.match(pattern);
      if (matches) {
        mentions += matches.length;
      }
    }

    if (mentions > 0) {
      results.set(def.canonical.toLowerCase(), {
        name: def.canonical,
        canonical: def.canonical,
        category: def.category,
        source: 'dictionary',
        mentions,
      });
    }
  }

  return Array.from(results.values()).sort((a, b) => b.mentions - a.mentions);
}

export function estimateYearsOfExperience(text: string): number | null {
  const explicit = text.match(/(\d{1,2})\+?\s*(?:years?|yrs?)\s+(?:of\s+)?experience/i);
  if (explicit?.[1]) {
    const yrs = Number(explicit[1]);
    if (yrs >= 0 && yrs <= 45) return yrs;
  }

  // Fallback: scan year ranges like "2020 - 2024" or "2021 - Present"
  const currentYear = new Date().getFullYear();
  const rangeRegex = /\b(20\d{2}|19\d{2})\s*[-–—to]+\s*(20\d{2}|19\d{2}|present|current)\b/gi;
  let earliest = Infinity;
  let latest = 0;

  let match: RegExpExecArray | null;
  while ((match = rangeRegex.exec(text)) !== null) {
    const start = Number(match[1]);
    const end = /present|current/i.test(match[2]) ? currentYear : Number(match[2]);
    if (start >= 1980 && end >= start && end <= currentYear + 1) {
      earliest = Math.min(earliest, start);
      latest = Math.max(latest, end);
    }
  }

  if (earliest !== Infinity && latest >= earliest) {
    return Math.max(1, Math.min(40, latest - earliest));
  }

  return null;
}

export function extractSenioritySignals(text: string): string[] {
  const signals: Array<{ label: string; regex: RegExp }> = [
    { label: 'Principal / Staff', regex: /\b(?:principal|staff)\s+(?:engineer|developer|architect)\b/i },
    { label: 'Senior', regex: /\b(?:senior|sr\.?|lead)\s+(?:engineer|developer|architect|software)\b/i },
    { label: 'Tech Lead / Manager', regex: /\b(?:tech\s+lead|engineering\s+manager|team\s+lead)\b/i },
    { label: 'Mid-Level', regex: /\b(?:software\s+engineer|full[\s-]?stack|backend|frontend)\b/i },
    { label: 'Junior / Intern', regex: /\b(?:junior|jr\.?|intern|entry[\s-]?level|associate)\b/i },
  ];

  return signals.filter((s) => s.regex.test(text)).map((s) => s.label);
}

const LlmSkillSchema = z.object({
  additionalSkills: z
    .array(
      z.object({
        name: z.string().min(1),
        category: z
          .enum([
            'languages',
            'frameworks',
            'databases',
            'cloudDevOps',
            'aiData',
            'tools',
            'softSkills',
            'domain',
          ])
          .default('domain'),
      })
    )
    .default([]),
});

function buildByCategory(skills: ExtractedSkill[]): Record<SkillCategory, string[]> {
  const grouped = Object.fromEntries(
    CATEGORY_KEYS.map((k) => [k, [] as string[]])
  ) as Record<SkillCategory, string[]>;

  for (const s of skills) {
    grouped[s.category].push(s.canonical);
  }
  return grouped;
}

export async function extractSkills(
  text: string,
  options?: { useLlm?: boolean }
): Promise<SkillExtractionResult> {
  const startedAt = performance.now();
  const baseSkills = extractDeterministicSkills(text);
  const mergedMap = new Map<string, ExtractedSkill>(
    baseSkills.map((s) => [s.canonical.toLowerCase(), s])
  );

  if (options?.useLlm && isGroqConfigured()) {
    try {
      const knownNames = baseSkills.map((s) => s.canonical).join(', ');
      const trimmedText = text.slice(0, 4500);
      const llmRes = await groqCompleteJson({
        tier: 'fast',
        temperature: 0.1,
        maxTokens: 600,
        schema: LlmSkillSchema,
        systemPrompt:
          'Extract specialized technical, domain, and architectural skills from the text that are NOT already in the provided known list. Return JSON: {"additionalSkills":[{"name":"...","category":"languages|frameworks|databases|cloudDevOps|aiData|tools|softSkills|domain"}]}. Maximum 15 concise items.',
        userPrompt: `Already extracted: [${knownNames}]\n\nText:\n${trimmedText}`,
      });

      for (const item of llmRes.data.additionalSkills) {
        const canon = canonicalizeSkillName(item.name);
        const key = canon.canonical.toLowerCase();
        const existing = mergedMap.get(key);
        if (existing) {
          existing.source = 'hybrid';
        } else if (!ALIAS_TO_SKILL.has(key)) {
          mergedMap.set(key, {
            name: item.name.trim(),
            canonical: canon.canonical,
            category: canon.known ? canon.category : item.category,
            source: 'llm',
            mentions: 1,
          });
        }
      }
    } catch {
      // Fallback cleanly to deterministic extraction on LLM errors
    }
  }

  const skills = Array.from(mergedMap.values());
  return {
    skills,
    byCategory: buildByCategory(skills),
    senioritySignals: extractSenioritySignals(text),
    yearsOfExperienceEstimate: estimateYearsOfExperience(text),
    extractionMs: Math.max(1, Math.round(performance.now() - startedAt)),
  };
}
