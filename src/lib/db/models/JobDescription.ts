import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { ExtractedSkill } from '@/lib/types';

export interface JobDescriptionDocument extends Document {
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
  createdAt: Date;
  updatedAt: Date;
}

const SkillSubSchema = new Schema<ExtractedSkill>(
  {
    name: { type: String, required: true },
    canonical: { type: String, required: true },
    category: { type: String, required: true },
    source: { type: String, required: true },
    mentions: { type: Number, default: 1 },
  },
  { _id: false }
);

const JobDescriptionSchema = new Schema<JobDescriptionDocument>(
  {
    contentHash: { type: String, required: true, index: true },
    title: { type: String, required: true },
    company: { type: String },
    rawText: { type: String, required: true },
    normalizedText: { type: String, required: true },
    requiredSkills: { type: [SkillSubSchema], default: [] },
    preferredSkills: { type: [SkillSubSchema], default: [] },
    responsibilities: { type: [String], default: [] },
    seniorityLevel: { type: String, default: 'mid' },
    minYearsExperience: { type: Number, default: null },
    educationRequirements: { type: [String], default: [] },
    domainKeywords: { type: [String], default: [] },
    parseMs: { type: Number, required: true },
  },
  { timestamps: true }
);

export const JobDescriptionModel: Model<JobDescriptionDocument> =
  mongoose.models.JobDescription ||
  mongoose.model<JobDescriptionDocument>('JobDescription', JobDescriptionSchema);
