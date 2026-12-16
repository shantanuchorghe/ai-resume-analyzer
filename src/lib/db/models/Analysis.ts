import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { CompatibilityReport } from '@/lib/types';

export interface AnalysisDocument extends Document {
  resumeId?: Types.ObjectId;
  jobDescriptionId?: Types.ObjectId;
  cacheKey: string;
  resumeFileName: string;
  jobTitle: string;
  report: CompatibilityReport;
  createdAt: Date;
  updatedAt: Date;
}

const AnalysisSchema = new Schema<AnalysisDocument>(
  {
    resumeId: { type: Schema.Types.ObjectId, ref: 'Resume', index: true },
    jobDescriptionId: { type: Schema.Types.ObjectId, ref: 'JobDescription', index: true },
    cacheKey: { type: String, required: true, index: true },
    resumeFileName: { type: String, required: true },
    jobTitle: { type: String, required: true },
    report: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

export const AnalysisModel: Model<AnalysisDocument> =
  mongoose.models.Analysis || mongoose.model<AnalysisDocument>('Analysis', AnalysisSchema);
