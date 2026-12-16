export type SupportedFileType = 'pdf' | 'docx' | 'txt';

export type ResumeSectionType =
  | 'contact'
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'projects'
  | 'certifications'
  | 'achievements'
  | 'other';

export interface ParsedSection {
  type: ResumeSectionType;
  heading: string;
  content: string;
  items: string[];
  confidence: number;
}

export interface ContactInfo {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  links: string[];
}

export interface ParsingAccuracyMetrics {
  overallAccuracy: number; // 0..1
  textIntegrityScore: number; // 0..1
  sectionDetectionScore: number; // 0..1
  contactCompletenessScore: number; // 0..1
  wordCount: number;
  characterCount: number;
  lineCount: number;
  detectedSectionCount: number;
  warnings: string[];
}

export interface ParsedResume {
  contentHash: string;
  fileName: string;
  fileType: SupportedFileType;
  fileSizeBytes: number;
  rawText: string;
  normalizedText: string;
  contact: ContactInfo;
  sections: ParsedSection[];
  accuracy: ParsingAccuracyMetrics;
  parseMs: number;
  cacheHit: boolean;
}

export type SkillCategory =
  | 'languages'
  | 'frameworks'
  | 'databases'
  | 'cloudDevOps'
  | 'aiData'
  | 'tools'
  | 'softSkills'
  | 'domain';

export interface ExtractedSkill {
  name: string;
  canonical: string;
  category: SkillCategory;
  source: 'dictionary' | 'llm' | 'hybrid';
  mentions: number;
}

export interface SkillExtractionResult {
  skills: ExtractedSkill[];
  byCategory: Record<SkillCategory, string[]>;
  senioritySignals: string[];
  yearsOfExperienceEstimate: number | null;
  extractionMs: number;
}

export interface ParsedJobDescription {
  contentHash: string;
  title: string;
  company?: string;
  rawText: string;
  normalizedText: string;
  requiredSkills: ExtractedSkill[];
  preferredSkills: ExtractedSkill[];
  responsibilities: string[];
  seniorityLevel: string;
  minYearsExperience: number | null;
  educationRequirements: string[];
  domainKeywords: string[];
  parseMs: number;
  cacheHit: boolean;
}

export interface CompatibilityWeights {
  requiredSkills: number;
  preferredSkills: number;
  semanticAlignment: number;
  experienceAndSeniority: number;
  atsFormatting: number;
}

export interface CategoryScore {
  score: number; // 0..100
  weight: number; // 0..1
  weightedContribution: number;
  rationale: string;
}

export interface SkillMatchDetail {
  skill: string;
  canonical: string;
  category: SkillCategory;
  matchType: 'exact' | 'alias' | 'semantic' | 'missing';
  importance: 'required' | 'preferred';
  evidence?: string;
}

export interface SemanticAlignmentResult {
  overallAlignmentScore: number; // 0..100
  experienceRelevanceScore: number; // 0..100
  responsibilityCoverage: Array<{
    responsibility: string;
    covered: boolean;
    evidence: string;
  }>;
  strengths: string[];
  gaps: string[];
  transferableSkills: Array<{
    resumeSkill: string;
    mapsToJobSkill: string;
    rationale: string;
  }>;
  llmUsed: boolean;
  llmInferenceMs: number;
  tokensUsed?: number;
}

export interface Recommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  category: 'skills' | 'impact' | 'keywords' | 'structure' | 'tailoring';
  section: ResumeSectionType;
  title: string;
  description: string;
  actionableExample?: string;
  estimatedScoreLift: number;
}

export interface CompatibilityReport {
  overallScore: number; // 0..100
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  weights: CompatibilityWeights;
  breakdown: {
    requiredSkills: CategoryScore;
    preferredSkills: CategoryScore;
    semanticAlignment: CategoryScore;
    experienceAndSeniority: CategoryScore;
    atsFormatting: CategoryScore;
  };
  skillMatches: SkillMatchDetail[];
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  matchedPreferredSkills: string[];
  missingPreferredSkills: string[];
  semanticAlignment: SemanticAlignmentResult;
  recommendations: Recommendation[];
  timings: {
    resumeParseMs: number;
    jobParseMs: number;
    skillExtractionMs: number;
    semanticMatchMs: number;
    scoringMs: number;
    totalMs: number;
    cacheHit: boolean;
  };
}

export type RewriteTone = 'impact' | 'concise' | 'executive' | 'technical';

export interface SectionSuggestion {
  section: ResumeSectionType;
  heading: string;
  originalContent: string;
  rewrittenContent: string;
  rewrittenBullets: string[];
  rationale: string;
  keywordsAdded: string[];
  accepted: boolean;
}

export interface StructuredResumeExport {
  contact: ContactInfo;
  summary: string;
  skills: string[];
  experience: Array<{
    heading: string;
    bullets: string[];
  }>;
  projects: Array<{
    heading: string;
    bullets: string[];
  }>;
  education: string[];
  certifications: string[];
}

export interface RewriteResult {
  tone: RewriteTone;
  targetRole: string;
  sectionSuggestions: SectionSuggestion[];
  structuredResume: StructuredResumeExport;
  markdownPreview: string;
  llmUsed: boolean;
  inferenceMs: number;
  tokensUsed?: number;
}
