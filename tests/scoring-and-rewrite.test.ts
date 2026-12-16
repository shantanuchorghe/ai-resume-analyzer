import { describe, expect, it } from 'vitest';
import { parseJobDescription } from '@/lib/jobs/job-parser';
import { parseResumeDocument } from '@/lib/parsers/document-parser';
import { generateResumeRewrite } from '@/lib/rewrite/resume-rewriter';
import { analyzeCompatibility } from '@/lib/scoring/compatibility-engine';
import { extractSkills } from '@/lib/skills/extractor';

const sampleResumeText = `
Jordan Taylor
jordan.taylor@example.com | (415) 555-0199 | Austin, TX
https://github.com/jordantaylor | https://linkedin.com/in/jordantaylor

SUMMARY
Full-Stack Software Engineer with 4 years of experience building React, NextJS, NodeJS, and Mongo databases for high-throughput SaaS products.

TECHNICAL SKILLS
TypeScript, JavaScript, React.js, Next.js, Node.js, Express, MongoDB, Redis, Docker, REST APIs, Git, Vitest

EXPERIENCE
Senior Backend Engineer | CloudPulse Inc | 2022 - Present
- Built REST API microservices using NodeJS and MongoDB handling 50k requests per minute with 99.95% uptime.
- Integrated Groq API LLM pipelines for automated document summarization, cutting p95 inference latency by 38%.
- Worked on CI/CD pipelines using GitHub Actions and Docker containers.

PROJECTS
AI Resume Optimizer
- Developed PDF and DOCX parsing service with weighted scoring and automated recommendations.

EDUCATION
B.S. Computer Science, UT Austin (2020)
`;

const sampleJobText = `
Role: Senior Full-Stack Engineer (AI Platform)
Company: Horizon Labs

Responsibilities:
- Design and ship scalable full-stack web applications using React, Next.js, TypeScript, and Node.js.
- Build and optimize MongoDB schemas and Redis caching layers for low-latency AI inference workflows.
- Integrate LLM APIs (Groq or OpenAI) with strict schema validation and measurable latency targets.
- Collaborate cross-functionally to deploy containerized services with Docker and CI/CD.

Required Qualifications:
- 3+ years of experience in TypeScript, React, Next.js, Node.js, and MongoDB.
- Strong background in REST API design, Docker, and performance optimization.

Preferred:
- Experience with Kubernetes, GraphQL, and PostgreSQL.
`;

describe('Skill Extraction, Compatibility Scoring & Rewriting', () => {
  it('canonicalizes skill aliases and splits required vs preferred JD skills', async () => {
    const [parsedResume, parsedJob] = await Promise.all([
      parseResumeDocument({ text: sampleResumeText, fileName: 'jordan.txt' }),
      parseJobDescription({ rawText: sampleJobText, useLlm: false }),
    ]);

    const resumeSkills = await extractSkills(parsedResume.normalizedText, {
      useLlm: false,
    });

    const canonicalNames = resumeSkills.skills.map((s) => s.canonical);
    expect(canonicalNames).toContain('Next.js');
    expect(canonicalNames).toContain('Node.js');
    expect(canonicalNames).toContain('MongoDB');
    expect(canonicalNames).toContain('Groq API');
    expect(resumeSkills.yearsOfExperienceEstimate).toBe(4);

    const requiredCanon = parsedJob.requiredSkills.map((s) => s.canonical);
    const preferredCanon = parsedJob.preferredSkills.map((s) => s.canonical);
    expect(requiredCanon).toContain('TypeScript');
    expect(requiredCanon).toContain('MongoDB');
    expect(preferredCanon).toContain('Kubernetes');
    expect(preferredCanon).toContain('GraphQL');
    expect(parsedJob.minYearsExperience).toBe(3);

    const report = await analyzeCompatibility({
      resume: parsedResume,
      resumeSkills,
      job: parsedJob,
      useLlm: false,
      bypassCache: true,
    });

    expect(report.overallScore).toBeGreaterThanOrEqual(70);
    expect(['A', 'B']).toContain(report.grade);
    expect(report.matchedRequiredSkills).toContain('Next.js');
    expect(report.missingPreferredSkills).toContain('Kubernetes');
    expect(report.breakdown.requiredSkills.weight).toBeCloseTo(0.4, 2);

    const rewrite = await generateResumeRewrite({
      resume: parsedResume,
      job: parsedJob,
      report,
      tone: 'impact',
      useLlm: false,
      bypassCache: true,
    });

    expect(rewrite.sectionSuggestions.length).toBeGreaterThanOrEqual(2);
    expect(rewrite.structuredResume.contact.email).toBe('jordan.taylor@example.com');
    expect(rewrite.markdownPreview).toContain('## Technical Skills');
    expect(rewrite.markdownPreview).toContain('## Experience');
  });
});
