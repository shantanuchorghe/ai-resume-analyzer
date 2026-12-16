import { describe, expect, it } from 'vitest';
import { POST as analyzePost } from '@/app/api/analyze/route';
import { POST as exportPost } from '@/app/api/export/route';
import { GET as healthGet } from '@/app/api/health/route';
import { GET as metricsGet } from '@/app/api/metrics/route';
import { POST as parsePost } from '@/app/api/resumes/parse/route';
import { POST as rewritePost } from '@/app/api/rewrite/route';

const resumeText = `
Priya Sharma
priya.sharma@example.com | +1 650-555-0142 | Seattle, WA
https://github.com/priyasharma

SUMMARY
Backend Engineer with 3 years of experience in Node.js, TypeScript, MongoDB, and Next.js APIs.

SKILLS
TypeScript, Node.js, Next.js, React, MongoDB, Redis, Docker, Groq API

EXPERIENCE
Software Engineer - FinScale (2022 - Present)
- Developed high-throughput Node.js APIs backed by MongoDB and Redis serving 100k+ daily requests.
- Reduced API p95 response time by 40% via query indexing and in-memory caching.

EDUCATION
B.Tech in Computer Science (2021)
`;

const jobDescription = `
Backend / Full-Stack Engineer
Responsibilities:
- Build Next.js API routes and Node.js backend services with MongoDB and Redis.
- Integrate Groq API for fast LLM inference and structured JSON extraction.
Required:
- 2+ years experience with TypeScript, Node.js, Next.js, MongoDB, and Docker.
Preferred:
- Experience with Kubernetes and AWS.
`;

describe('Next.js API Route Handlers (End-to-End without external DB/LLM)', () => {
  it('returns health status and configuration summary', async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.status).toBe('ok');
  });

  it('parses, analyzes, rewrites, exports PDF/DOCX, and records telemetry', async () => {
    // 1. Parse resume
    const parseReq = new Request('http://localhost/api/resumes/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: resumeText,
        fileName: 'priya.txt',
        save: false,
      }),
    });
    const parseRes = await parsePost(parseReq);
    expect(parseRes.status).toBe(201);
    const parseJson = await parseRes.json();
    expect(parseJson.success).toBe(true);
    expect(parseJson.data.resume.accuracy.overallAccuracy).toBeGreaterThanOrEqual(0.8);

    // 2. Analyze compatibility
    const analyzeReq = new Request('http://localhost/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resumeText,
        jobDescription,
        useLlm: false,
        save: false,
      }),
    });
    const analyzeRes = await analyzePost(analyzeReq);
    expect(analyzeRes.status).toBe(200);
    const analyzeJson = await analyzeRes.json();
    expect(analyzeJson.success).toBe(true);
    expect(analyzeJson.data.report.overallScore).toBeGreaterThan(65);

    // 3. Generate rewrite
    const rewriteReq = new Request('http://localhost/api/rewrite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resumeText,
        jobDescription,
        tone: 'technical',
        useLlm: false,
        save: false,
      }),
    });
    const rewriteRes = await rewritePost(rewriteReq);
    expect(rewriteRes.status).toBe(201);
    const rewriteJson = await rewriteRes.json();
    expect(rewriteJson.success).toBe(true);

    const structuredResume = rewriteJson.data.rewrite.structuredResume;

    // 4. Export PDF & DOCX
    const pdfRes = await exportPost(
      new Request('http://localhost/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: 'pdf',
          structuredResume,
          fileName: 'priya-optimized',
        }),
      })
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toBe('application/pdf');
    expect(pdfRes.headers.get('content-disposition')).toContain('priya-optimized.pdf');

    const docxRes = await exportPost(
      new Request('http://localhost/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: 'docx',
          structuredResume,
          fileName: 'priya-optimized',
        }),
      })
    );
    expect(docxRes.status).toBe(200);
    expect(docxRes.headers.get('content-type')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );

    // 5. Metrics telemetry
    const metricsRes = await metricsGet();
    expect(metricsRes.status).toBe(200);
    const metricsJson = await metricsRes.json();
    expect(metricsJson.data.totalEvents).toBeGreaterThanOrEqual(5);
    expect(metricsJson.data.operations.parse.count).toBeGreaterThanOrEqual(1);
    expect(metricsJson.data.operations.analyze.count).toBeGreaterThanOrEqual(1);
    expect(metricsJson.data.operations.export.count).toBeGreaterThanOrEqual(2);
  });
});
