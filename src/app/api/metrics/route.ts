import { getTelemetrySummary } from '@/lib/telemetry/recorder';
import { handleApiError, ok } from '@/lib/utils/http';

export async function GET() {
  try {
    const summary = await getTelemetrySummary();
    return ok(summary);
  } catch (error) {
    return handleApiError(error);
  }
}
