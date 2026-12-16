import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type {
  RewriteTone,
  SectionSuggestion,
  StructuredResumeExport,
} from '@/lib/types';

export interface RewriteDocument extends Document {
  analysisId?: Types.ObjectId;
  resumeId?: Types.ObjectId;
  jobDescriptionId?: Types.ObjectId;
  tone: RewriteTone;
  targetRole: string;
  sectionSuggestions: SectionSuggestion[];
  structuredResume: StructuredResumeExport;
  markdownPreview: string;
  llmUsed: boolean;
  inferenceMs: number;
  tokensUsed?: number;
  createdAt: Date;
  updatedAt: Date;
}

const RewriteSchema = new Schema<RewriteDocument>(
  {
    analysisId: { type: Schema.Types.ObjectId, ref: 'Analysis', index: true },
    resumeId: { type: Schema.Types.ObjectId, ref: 'Resume', index: true },
    jobDescriptionId: { type: Schema.Types.ObjectId, ref: 'JobDescription', index: true },
    tone: {
      type: String,
      enum: ['impact', 'concise', 'executive', 'technical'],
      default: 'impact',
    },
    targetRole: { type: String, required: true },
    sectionSuggestions: {
      type: [
        new Schema(
          {
            section: { type: String, required: true },
            heading: { type: String, required: true },
            originalContent: { type: String, required: true },
            rewrittenContent: { type: String, required: true },
            rewrittenBullets: { type: [String], default: [] },
            rationale: { type: String, required: true },
            keywordsAdded: { type: [String], default: [] },
            accepted: { type: Boolean, default: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    structuredResume: { type: Schema.Types.Mixed, required: true },
    markdownPreview: { type: String, required: true },
    llmUsed: { type: Boolean, default: false },
    inferenceMs: { type: Number, required: true },
    tokensUsed: { type: Number },
  },
  { timestamps: true }
);

export const RewriteModel: Model<RewriteDocument> =
  mongoose.models.Rewrite || mongoose.model<RewriteDocument>('Rewrite', RewriteSchema);
