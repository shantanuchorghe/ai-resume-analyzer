import mongoose from 'mongoose';
import { isGroqConfigured } from '@/lib/ai/groq-client';
import { getCaches } from '@/lib/cache/lru';
import { getConfig } from '@/lib/config';
import { isMongoConfigured, tryConnectDatabase } from '@/lib/db/mongodb';
import { ok } from '@/lib/utils/http';

export async function GET() {
  const config = getConfig();
  const db = await tryConnectDatabase();
  const caches = getCaches();

  return ok({
    status: 'ok',
    timestamp: new Date().toISOString(),
    services: {
      mongodb: {
        configured: isMongoConfigured(),
        connected: Boolean(db && mongoose.connection.readyState === 1),
      },
      groq: {
        configured: isGroqConfigured(),
        fastModel: config.groqModelFast,
        qualityModel: config.groqModelQuality,
      },
    },
    caches: {
      parsedResumes: caches.parsedResumes.size(),
      parsedJobs: caches.parsedJobs.size(),
      semanticMatches: caches.semanticMatches.size(),
      rewrites: caches.rewrites.size(),
    },
    targets: config.targets,
  });
}
