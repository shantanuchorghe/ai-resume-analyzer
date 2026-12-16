import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type {
  ContactInfo,
  ExtractedSkill,
  ParsedSection,
  ParsingAccuracyMetrics,
  SupportedFileType,
} from '@/lib/types';

export interface ResumeDocument extends Document {
  contentHash: string;
  fileName: string;
  fileType: SupportedFileType;
  fileSizeBytes: number;
  rawText: string;
  normalizedText: string;
  contact: ContactInfo;
  sections: ParsedSection[];
  extractedSkills: ExtractedSkill[];
  senioritySignals: string[];
  yearsOfExperienceEstimate: number | null;
  accuracy: ParsingAccuracyMetrics;
  parseMs: number;
  createdAt: Date;
  updatedAt: Date;
}

const ContactSchema = new Schema<ContactInfo>(
  {
    name: String,
    email: String,
    phone: String,
    location: String,
    links: { type: [String], default: [] },
  },
  { _id: false }
);

const SectionSchema = new Schema<ParsedSection>(
  {
    type: { type: String, required: true },
    heading: { type: String, required: true },
    content: { type: String, required: true },
    items: { type: [String], default: [] },
    confidence: { type: Number, required: true },
  },
  { _id: false }
);

const SkillSchema = new Schema<ExtractedSkill>(
  {
    name: { type: String, required: true },
    canonical: { type: String, required: true },
    category: { type: String, required: true },
    source: { type: String, required: true },
    mentions: { type: Number, default: 1 },
  },
  { _id: false }
);

const AccuracySchema = new Schema<ParsingAccuracyMetrics>(
  {
    overallAccuracy: { type: Number, required: true },
    textIntegrityScore: { type: Number, required: true },
    sectionDetectionScore: { type: Number, required: true },
    contactCompletenessScore: { type: Number, required: true },
    wordCount: { type: Number, required: true },
    characterCount: { type: Number, required: true },
    lineCount: { type: Number, required: true },
    detectedSectionCount: { type: Number, required: true },
    warnings: { type: [String], default: [] },
  },
  { _id: false }
);

const ResumeSchema = new Schema<ResumeDocument>(
  {
    contentHash: { type: String, required: true, index: true },
    fileName: { type: String, required: true },
    fileType: { type: String, enum: ['pdf', 'docx', 'txt'], required: true },
    fileSizeBytes: { type: Number, required: true },
    rawText: { type: String, required: true },
    normalizedText: { type: String, required: true },
    contact: { type: ContactSchema, required: true },
    sections: { type: [SectionSchema], default: [] },
    extractedSkills: { type: [SkillSchema], default: [] },
    senioritySignals: { type: [String], default: [] },
    yearsOfExperienceEstimate: { type: Number, default: null },
    accuracy: { type: AccuracySchema, required: true },
    parseMs: { type: Number, required: true },
  },
  { timestamps: true }
);

export const ResumeModel: Model<ResumeDocument> =
  mongoose.models.Resume || mongoose.model<ResumeDocument>('Resume', ResumeSchema);
