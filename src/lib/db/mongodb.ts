import mongoose from 'mongoose';
import { getConfig } from '@/lib/config';
import { ApiError } from '@/lib/utils/http';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

const globalForMongoose = globalThis as unknown as {
  __mongooseCache?: MongooseCache;
};

const cached: MongooseCache = globalForMongoose.__mongooseCache ?? {
  conn: null,
  promise: null,
};

globalForMongoose.__mongooseCache = cached;

export function isMongoConfigured(): boolean {
  return Boolean(getConfig().mongodbUri);
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  const { mongodbUri } = getConfig();
  if (!mongodbUri) {
    throw new ApiError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'MONGODB_URI environment variable is not set.'
    );
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(mongodbUri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 5000,
      })
      .then((m) => m);
  }

  try {
    cached.conn = await cached.promise;
    return cached.conn;
  } catch (err) {
    cached.promise = null;
    throw new ApiError(
      503,
      'DATABASE_CONNECTION_FAILED',
      err instanceof Error ? err.message : 'Failed to connect to MongoDB'
    );
  }
}

export async function tryConnectDatabase(): Promise<typeof mongoose | null> {
  if (!isMongoConfigured()) return null;
  try {
    return await connectToDatabase();
  } catch {
    return null;
  }
}
