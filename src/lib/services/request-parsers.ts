import { z } from 'zod';
import { parseResumeDocument } from '@/lib/parsers/document-parser';
import { extractSkills } from '@/lib/skills/extractor';
import type { ParsedResume, SkillExtractionResult } from '@/lib/types';
import { ApiError } from '@/lib/utils/http';

const JsonResumeSchema = z.object({
  text: z.string().min(20),
  fileName: z.string().optional().default('resume.txt'),
  useLlm: z.boolean().optional().default(false),
  save: z.boolean().optional().default(true),
  bypassCache: z.boolean().optional().default(false),
});

export async function parseResumeFromRequest(req: Request): Promise<{
  parsed: ParsedResume;
  skills: SkillExtractionResult;
  save: boolean;
}> {
  const contentType = req.headers.get('content-type') || '';

  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData();
    const file = formData.get('file');
    const rawText = formData.get('text');
    const useLlm = formData.get('useLlm') === 'true';
    const save = formData.get('save') !== 'false';
    const bypassCache = formData.get('bypassCache') === 'true';

    let parsed: ParsedResume;
    if (file instanceof File) {
      const arrayBuffer = await file.arrayBuffer();
      parsed = await parseResumeDocument({
        buffer: Buffer.from(arrayBuffer),
        fileName: file.name,
        mimeType: file.type,
        bypassCache,
      });
    } else if (typeof rawText === 'string' && rawText.trim().length > 0) {
      parsed = await parseResumeDocument({
        text: rawText,
        fileName: (formData.get('fileName') as string) || 'resume.txt',
        bypassCache,
      });
    } else {
      throw new ApiError(
        400,
        'MISSING_RESUME_FILE',
        'Provide a "file" (PDF/DOCX/TXT) or "text" field in multipart/form-data.'
      );
    }

    const skills = await extractSkills(parsed.normalizedText, { useLlm });
    return { parsed, skills, save };
  }

  const body = await req.json();
  const validated = JsonResumeSchema.parse(body);

  const parsed = await parseResumeDocument({
    text: validated.text,
    fileName: validated.fileName,
    bypassCache: validated.bypassCache,
  });
  const skills = await extractSkills(parsed.normalizedText, {
    useLlm: validated.useLlm,
  });

  return { parsed, skills, save: validated.save };
}
