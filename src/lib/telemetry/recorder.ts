import { TelemetryModel, type TelemetryOperation } from '@/lib/db/models/Telemetry';
import { tryConnectDatabase } from '@/lib/db/mongodb';
import { getConfig } from '@/lib/config';

export interface TelemetryRecordInput {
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
}

interface StoredMetric extends TelemetryRecordInput {
  createdAt: string;
}

const globalTelemetry = globalThis as unknown as {
  __telemetryBuffer?: StoredMetric[];
};

const buffer: StoredMetric[] = globalTelemetry.__telemetryBuffer ?? [];
globalTelemetry.__telemetryBuffer = buffer;

const MAX_BUFFER = 500;

export async function recordTelemetry(input: TelemetryRecordInput): Promise<void> {
  buffer.push({
    ...input,
    createdAt: new Date().toISOString(),
  });
  if (buffer.length > MAX_BUFFER) {
    buffer.shift();
  }

  try {
    const db = await tryConnectDatabase();
    if (db) {
      await TelemetryModel.create(input);
    }
  } catch {
    // Telemetry persistence must never fail the main request path
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Math.round(sorted[idx]);
}

function summarizeOperation(records: StoredMetric[], op: TelemetryOperation) {
  const items = records.filter((r) => r.operation === op && r.success);
  if (items.length === 0) {
    return {
      count: 0,
      avgDurationMs: 0,
      p95DurationMs: 0,
      cacheHitRate: 0,
      avgLlmInferenceMs: 0,
    };
  }

  const durations = items.map((i) => i.durationMs).sort((a, b) => a - b);
  const avgDurationMs = Math.round(
    durations.reduce((sum, v) => sum + v, 0) / items.length
  );
  const cacheHits = items.filter((i) => i.cacheHit).length;
  const llmItems = items.filter((i) => typeof i.llmInferenceMs === 'number' && i.llmInferenceMs > 0);
  const avgLlmInferenceMs =
    llmItems.length > 0
      ? Math.round(
          llmItems.reduce((sum, i) => sum + (i.llmInferenceMs ?? 0), 0) /
            llmItems.length
        )
      : 0;

  return {
    count: items.length,
    avgDurationMs,
    p95DurationMs: percentile(durations, 0.95),
    cacheHitRate: Number((cacheHits / items.length).toFixed(3)),
    avgLlmInferenceMs,
  };
}

export async function getTelemetrySummary() {
  let records: StoredMetric[] = [...buffer];

  const db = await tryConnectDatabase();
  if (db) {
    const dbRows = await TelemetryModel.find()
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    if (dbRows.length > 0) {
      records = dbRows.map((row) => ({
        operation: row.operation,
        durationMs: row.durationMs,
        parseMs: row.parseMs,
        llmInferenceMs: row.llmInferenceMs,
        parsingAccuracy: row.parsingAccuracy,
        cacheHit: row.cacheHit,
        llmUsed: row.llmUsed,
        tokensUsed: row.tokensUsed,
        fileType: row.fileType,
        success: row.success,
        createdAt: new Date(row.createdAt).toISOString(),
      }));
    }
  }

  const parseAccuracies = records
    .filter((r) => typeof r.parsingAccuracy === 'number')
    .map((r) => r.parsingAccuracy as number);

  const avgParsingAccuracy =
    parseAccuracies.length > 0
      ? Number(
          (
            parseAccuracies.reduce((sum, v) => sum + v, 0) /
            parseAccuracies.length
          ).toFixed(3)
        )
      : 0;

  const { targets } = getConfig();
  const parseStats = summarizeOperation(records, 'parse');
  const analyzeStats = summarizeOperation(records, 'analyze');
  const rewriteStats = summarizeOperation(records, 'rewrite');
  const exportStats = summarizeOperation(records, 'export');

  return {
    totalEvents: records.length,
    avgParsingAccuracy,
    targets,
    targetCompliance: {
      parseLatencyMet:
        parseStats.count === 0 || parseStats.p95DurationMs <= targets.parseMaxMs,
      analysisLatencyMet:
        analyzeStats.count === 0 ||
        analyzeStats.p95DurationMs <= targets.analysisMaxMs,
      rewriteLatencyMet:
        rewriteStats.count === 0 ||
        rewriteStats.p95DurationMs <= targets.rewriteMaxMs,
      parsingAccuracyMet:
        parseAccuracies.length === 0 ||
        avgParsingAccuracy >= targets.minParsingAccuracy,
    },
    operations: {
      parse: parseStats,
      analyze: analyzeStats,
      rewrite: rewriteStats,
      export: exportStats,
    },
  };
}
