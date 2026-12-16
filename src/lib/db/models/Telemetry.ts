import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type TelemetryOperation = 'parse' | 'analyze' | 'rewrite' | 'export';

export interface TelemetryDocument extends Document {
  operation: TelemetryOperation;
  durationMs: number;
  parseMs?: number;
  llmInferenceMs?: number;
  parsingAccuracy?: number;
  cacheHit: boolean;
  llmUsed: boolean;
  tokensUsed?: number;
  fileType?: string;
  success: boolean;
  createdAt: Date;
}

const TelemetrySchema = new Schema<TelemetryDocument>(
  {
    operation: {
      type: String,
      enum: ['parse', 'analyze', 'rewrite', 'export'],
      required: true,
      index: true,
    },
    durationMs: { type: Number, required: true },
    parseMs: { type: Number },
    llmInferenceMs: { type: Number },
    parsingAccuracy: { type: Number },
    cacheHit: { type: Boolean, default: false },
    llmUsed: { type: Boolean, default: false },
    tokensUsed: { type: Number },
    fileType: { type: String },
    success: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const TelemetryModel: Model<TelemetryDocument> =
  mongoose.models.Telemetry ||
  mongoose.model<TelemetryDocument>('Telemetry', TelemetrySchema);
