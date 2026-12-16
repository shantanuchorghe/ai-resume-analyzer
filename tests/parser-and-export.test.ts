import { describe, expect, it } from 'vitest';
import {
  exportResumeToDocx,
  exportResumeToPdf,
} from '@/lib/export/resume-exporter';
import { parseResumeDocument } from '@/lib/parsers/document-parser';
import type { StructuredResumeExport } from '@/lib/types';

const sampleStructuredResume: StructuredResumeExport = {
  contact: {
    name: 'Alex Rivera',
    email: 'alex.rivera@example.com',
    phone: '+1 (555) 234-5678',
    location: 'San Francisco, CA',
    links: ['https://github.com/alexrivera', 'https://linkedin.com/in/alexrivera'],
  },
  summary:
    'Senior Full-Stack Engineer with 5+ years building scalable Next.js, Node.js, MongoDB, and LLM-powered document pipelines.',
  skills: [
    'TypeScript',
    'React',
    'Next.js',
    'Node.js',
    'MongoDB',
    'Groq API',
    'Docker',
    'Redis',
  ],
  experience: [
    {
      heading: 'Senior Software Engineer - Acme AI (2022 - Present)',
      bullets: [
        'Architected an AI resume analysis platform using Next.js, Node.js, MongoDB, and Groq API serving 25k monthly users.',
        'Reduced PDF/DOCX parsing and inference latency by 48% through parallel extraction and SHA-256 LRU caching.',
      ],
    },
  ],
  projects: [
    {
      heading: 'Semantic Matcher Engine',
      bullets: [
        'Implemented weighted skill compatibility scoring and ATS export workflows in TypeScript.',
      ],
    },
  ],
  education: ['B.S. in Computer Science, University of California (2019)'],
  certifications: ['AWS Certified Developer - Associate'],
};

describe('PDF and DOCX Export + Parsing Pipeline', () => {
  it('exports a valid PDF and parses it back with high accuracy and low latency', async () => {
    const pdfBuffer = await exportResumeToPdf(sampleStructuredResume);
    expect(pdfBuffer.subarray(0, 4).toString('ascii')).toBe('%PDF');

    const parsed = await parseResumeDocument({
      buffer: pdfBuffer,
      fileName: 'alex-rivera.pdf',
      mimeType: 'application/pdf',
      bypassCache: true,
    });

    expect(parsed.fileType).toBe('pdf');
    expect(parsed.contact.email).toBe('alex.rivera@example.com');
    expect(parsed.sections.some((s) => s.type === 'experience')).toBe(true);
    expect(parsed.sections.some((s) => s.type === 'skills')).toBe(true);
    expect(parsed.sections.some((s) => s.type === 'education')).toBe(true);
    expect(parsed.accuracy.overallAccuracy).toBeGreaterThanOrEqual(0.85);
    expect(parsed.parseMs).toBeLessThan(1500);
  });

  it('exports a valid DOCX and parses it back with cache hit on repeat', async () => {
    const docxBuffer = await exportResumeToDocx(sampleStructuredResume);
    expect(docxBuffer[0]).toBe(0x50);
    expect(docxBuffer[1]).toBe(0x4b);

    const first = await parseResumeDocument({
      buffer: docxBuffer,
      fileName: 'alex-rivera.docx',
      bypassCache: true,
    });

    expect(first.fileType).toBe('docx');
    expect(first.contact.name).toContain('Alex Rivera');
    expect(first.contact.email).toBe('alex.rivera@example.com');
    expect(first.accuracy.overallAccuracy).toBeGreaterThanOrEqual(0.85);

    const second = await parseResumeDocument({
      buffer: docxBuffer,
      fileName: 'alex-rivera.docx',
    });
    expect(second.cacheHit).toBe(true);
    expect(second.contentHash).toBe(first.contentHash);
  });

  it('rejects corrupted PDF buffers with ApiError', async () => {
    await expect(
      parseResumeDocument({
        buffer: Buffer.from('not-a-pdf-content'),
        fileName: 'broken.pdf',
        mimeType: 'application/pdf',
      })
    ).rejects.toThrow(/valid PDF/i);
  });
});
