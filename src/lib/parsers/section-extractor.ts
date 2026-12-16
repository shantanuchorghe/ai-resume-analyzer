import type {
  ContactInfo,
  ParsedSection,
  ParsingAccuracyMetrics,
  ResumeSectionType,
} from '@/lib/types';

const SECTION_PATTERNS: Array<{ type: ResumeSectionType; patterns: RegExp[] }> = [
  {
    type: 'summary',
    patterns: [
      /^(?:professional\s+)?summary$/i,
      /^(?:career\s+)?objective$/i,
      /^(?:executive\s+)?profile$/i,
      /^about(?:\s+me)?$/i,
    ],
  },
  {
    type: 'experience',
    patterns: [
      /^(?:work\s+|professional\s+|relevant\s+)?experience$/i,
      /^employment(?:\s+history)?$/i,
      /^work\s+history$/i,
      /^internships?$/i,
    ],
  },
  {
    type: 'skills',
    patterns: [
      /^(?:technical\s+|core\s+|key\s+)?skills(?:\s*&\s*technologies)?$/i,
      /^(?:technical\s+)?competenc(?:ies|e)$/i,
      /^technologies(?:\s*&\s*tools)?$/i,
      /^tech\s+stack$/i,
    ],
  },
  {
    type: 'projects',
    patterns: [
      /^(?:key\s+|selected\s+|personal\s+|academic\s+)?projects$/i,
      /^open\s+source$/i,
    ],
  },
  {
    type: 'education',
    patterns: [
      /^education(?:\s*&\s*training)?$/i,
      /^academic\s+background$/i,
      /^qualifications$/i,
    ],
  },
  {
    type: 'certifications',
    patterns: [
      /^certifications?(?:\s*&\s*licenses?)?$/i,
      /^licenses?(?:\s*&\s*certifications?)?$/i,
      /^courses?(?:\s*&\s*certifications?)?$/i,
    ],
  },
  {
    type: 'achievements',
    patterns: [
      /^(?:awards|honors|achievements|accomplishments|publications)$/i,
      /^awards\s*&\s*(?:honors|achievements)$/i,
    ],
  },
];

function classifyHeading(rawLine: string): ResumeSectionType | null {
  const cleaned = rawLine
    .replace(/^#+\s*/, '')
    .replace(/[:\-–—|]+$/, '')
    .trim();

  if (!cleaned || cleaned.length > 60 || cleaned.split(/\s+/).length > 6) {
    return null;
  }

  for (const entry of SECTION_PATTERNS) {
    if (entry.patterns.some((p) => p.test(cleaned))) {
      return entry.type;
    }
  }

  // Detect ALL-CAPS short headings that don't match known dictionaries
  if (
    cleaned === cleaned.toUpperCase() &&
    /[A-Z]{3,}/.test(cleaned) &&
    cleaned.split(/\s+/).length <= 4 &&
    !/@/.test(cleaned)
  ) {
    return 'other';
  }

  return null;
}

export function extractContactInfo(text: string): ContactInfo {
  const topBlock = text.split('\n').slice(0, 12).join('\n');

  const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = topBlock.match(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]?\d{4}/
  );

  const linkMatches =
    text.match(
      /(?:https?:\/\/|www\.)[^\s|,)]+|(?:linkedin\.com\/in\/|github\.com\/)[a-zA-Z0-9_-]+/gi
    ) ?? [];
  const links = Array.from(new Set(linkMatches.map((l) => l.replace(/[.,;]+$/, ''))));

  // Heuristic for candidate name: first non-empty line in top block that isn't email/url/phone/heading
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let name: string | undefined;
  for (const line of lines.slice(0, 5)) {
    if (
      line.length >= 3 &&
      line.length <= 50 &&
      !/@/.test(line) &&
      !/https?:|www\.|linkedin\.com|github\.com/i.test(line) &&
      !/\d{3,}/.test(line) &&
      !classifyHeading(line)
    ) {
      name = line.replace(/[|•·].*$/, '').trim();
      if (name.split(/\s+/).length <= 5) {
        break;
      }
      name = undefined;
    }
  }

  // Location heuristic: city, state/country pattern in top block
  const locationMatch = topBlock.match(
    /\b([A-Z][a-zA-Z.\s]{2,25},\s*(?:[A-Z]{2}|[A-Z][a-zA-Z\s]{2,20}))\b/
  );

  return {
    name,
    email: emailMatch?.[0],
    phone: phoneMatch?.[0]?.trim(),
    location: locationMatch?.[1]?.trim(),
    links,
  };
}

function extractBulletsOrLines(content: string): string[] {
  const lines = content
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const items: string[] = [];
  for (const line of lines) {
    if (/^[-*•]\s+/.test(line)) {
      items.push(line.replace(/^[-*•]\s+/, '').trim());
    } else if (items.length > 0 && !/^[A-Z0-9].*(?:19|20)\d{2}|present/i.test(line) && line.length < 110) {
      // Continuation of wrapped bullet if previous was a bullet and current starts lowercase
      if (/^[a-z(]/.test(line)) {
        items[items.length - 1] = `${items[items.length - 1]} ${line}`;
      } else {
        items.push(line);
      }
    } else {
      items.push(line);
    }
  }
  return items;
}

export function extractSections(normalizedText: string): ParsedSection[] {
  const lines = normalizedText.split('\n');
  const sections: ParsedSection[] = [];

  let currentType: ResumeSectionType = 'contact';
  let currentHeading = 'Header / Contact';
  let currentLines: string[] = [];
  let currentConfidence = 0.85;

  const flush = () => {
    const content = currentLines.join('\n').trim();
    if (!content) return;
    sections.push({
      type: currentType,
      heading: currentHeading,
      content,
      items: extractBulletsOrLines(content),
      confidence: currentConfidence,
    });
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const detected = classifyHeading(trimmed);
    if (detected) {
      flush();
      currentType = detected;
      currentHeading = trimmed.replace(/^#+\s*/, '').replace(/[:\-–—|]+$/, '').trim();
      currentLines = [];
      currentConfidence = detected === 'other' ? 0.72 : 0.95;
    } else {
      currentLines.push(line);
    }
  }
  flush();

  return sections;
}

export function computeParsingAccuracy(
  normalizedText: string,
  contact: ContactInfo,
  sections: ParsedSection[]
): ParsingAccuracyMetrics {
  const warnings: string[] = [];
  const words = normalizedText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const characterCount = normalizedText.length;
  const lineCount = normalizedText ? normalizedText.split('\n').length : 0;

  // 1. Text integrity: ratio of valid printable ASCII/common punctuation vs replacement/garbled chars
  const garbledCount = (normalizedText.match(/[\uFFFD□◆]/g) ?? []).length;
  const alphaCount = (normalizedText.match(/[a-zA-Z0-9]/g) ?? []).length;
  const alphaRatio = characterCount > 0 ? alphaCount / characterCount : 0;

  let textIntegrityScore = 1.0;
  if (wordCount < 40) {
    textIntegrityScore -= 0.45;
    warnings.push('Extracted text is unusually short (< 40 words).');
  }
  if (garbledCount > 0) {
    textIntegrityScore -= Math.min(0.35, garbledCount * 0.03);
    warnings.push('Detected replacement or garbled characters during extraction.');
  }
  if (alphaRatio < 0.45 && characterCount > 0) {
    textIntegrityScore -= 0.25;
    warnings.push('Low alphanumeric density detected; check PDF encoding or scanned image.');
  }
  textIntegrityScore = Math.max(0, Math.min(1, Number(textIntegrityScore.toFixed(3))));

  // 2. Section detection completeness (core sections: experience, skills, education)
  const detectedTypes = new Set(sections.map((s) => s.type));
  const coreSections: ResumeSectionType[] = ['experience', 'skills', 'education'];
  const coreFound = coreSections.filter((t) => detectedTypes.has(t)).length;
  const bonusFound =
    (detectedTypes.has('summary') ? 0.1 : 0) +
    (detectedTypes.has('projects') ? 0.05 : 0);

  let sectionDetectionScore = (coreFound / coreSections.length) * 0.85 + bonusFound;
  if (coreFound < 2) {
    warnings.push('Fewer than 2 core resume sections (Experience, Skills, Education) were explicitly detected.');
  }
  sectionDetectionScore = Math.max(
    0,
    Math.min(1, Number(sectionDetectionScore.toFixed(3)))
  );

  // 3. Contact completeness
  let contactCompletenessScore = 0;
  if (contact.name) contactCompletenessScore += 0.35;
  if (contact.email) contactCompletenessScore += 0.35;
  if (contact.phone) contactCompletenessScore += 0.15;
  if (contact.links.length > 0) contactCompletenessScore += 0.15;
  contactCompletenessScore = Number(Math.min(1, contactCompletenessScore).toFixed(3));

  const overallAccuracy = Number(
    (
      textIntegrityScore * 0.45 +
      sectionDetectionScore * 0.35 +
      contactCompletenessScore * 0.2
    ).toFixed(3)
  );

  return {
    overallAccuracy,
    textIntegrityScore,
    sectionDetectionScore,
    contactCompletenessScore,
    wordCount,
    characterCount,
    lineCount,
    detectedSectionCount: sections.length,
    warnings,
  };
}
