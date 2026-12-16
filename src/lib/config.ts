export interface AppConfig {
  mongodbUri: string | undefined;
  groqApiKey: string | undefined;
  groqModelFast: string;
  groqModelQuality: string;
  maxUploadBytes: number;
  cacheTtlMs: number;
  targets: {
    parseMaxMs: number;
    analysisMaxMs: number;
    rewriteMaxMs: number;
    minParsingAccuracy: number;
  };
}

export function getConfig(): AppConfig {
  return {
    mongodbUri: process.env.MONGODB_URI?.trim() || undefined,
    groqApiKey: process.env.GROQ_API_KEY?.trim() || undefined,
    groqModelFast: process.env.GROQ_MODEL_FAST?.trim() || 'llama-3.1-8b-instant',
    groqModelQuality: process.env.GROQ_MODEL_QUALITY?.trim() || 'llama-3.3-70b-versatile',
    maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES) || 5 * 1024 * 1024,
    cacheTtlMs: Number(process.env.CACHE_TTL_MS) || 30 * 60 * 1000,
    targets: {
      parseMaxMs: 500,
      analysisMaxMs: 3000,
      rewriteMaxMs: 4500,
      minParsingAccuracy: 0.85,
    },
  };
}
