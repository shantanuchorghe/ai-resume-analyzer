import type { SkillCategory } from '@/lib/types';

export interface SkillDefinition {
  canonical: string;
  category: SkillCategory;
  aliases: string[];
}

export const SKILL_TAXONOMY: SkillDefinition[] = [
  // Languages
  { canonical: 'TypeScript', category: 'languages', aliases: ['typescript', 'ts'] },
  { canonical: 'JavaScript', category: 'languages', aliases: ['javascript', 'js', 'ecmascript', 'es6'] },
  { canonical: 'Python', category: 'languages', aliases: ['python', 'python3', 'py'] },
  { canonical: 'Java', category: 'languages', aliases: ['java'] },
  { canonical: 'Go', category: 'languages', aliases: ['golang', 'go'] },
  { canonical: 'Rust', category: 'languages', aliases: ['rust'] },
  { canonical: 'C++', category: 'languages', aliases: ['c++', 'cpp'] },
  { canonical: 'C#', category: 'languages', aliases: ['c#', 'csharp', 'c-sharp'] },
  { canonical: 'SQL', category: 'languages', aliases: ['sql', 't-sql', 'pl/sql'] },
  { canonical: 'HTML', category: 'languages', aliases: ['html', 'html5'] },
  { canonical: 'CSS', category: 'languages', aliases: ['css', 'css3', 'scss', 'sass'] },
  { canonical: 'Bash', category: 'languages', aliases: ['bash', 'shell scripting', 'shell'] },

  // Frameworks & Libraries
  { canonical: 'React', category: 'frameworks', aliases: ['react', 'react.js', 'reactjs'] },
  { canonical: 'Next.js', category: 'frameworks', aliases: ['next.js', 'nextjs', 'next'] },
  { canonical: 'Node.js', category: 'frameworks', aliases: ['node.js', 'nodejs', 'node'] },
  { canonical: 'Express.js', category: 'frameworks', aliases: ['express', 'express.js', 'expressjs'] },
  { canonical: 'NestJS', category: 'frameworks', aliases: ['nestjs', 'nest.js'] },
  { canonical: 'FastAPI', category: 'frameworks', aliases: ['fastapi'] },
  { canonical: 'Django', category: 'frameworks', aliases: ['django'] },
  { canonical: 'Flask', category: 'frameworks', aliases: ['flask'] },
  { canonical: 'Spring Boot', category: 'frameworks', aliases: ['spring boot', 'springboot'] },
  { canonical: 'Vue.js', category: 'frameworks', aliases: ['vue', 'vue.js', 'vuejs'] },
  { canonical: 'Angular', category: 'frameworks', aliases: ['angular', 'angularjs'] },
  { canonical: 'Tailwind CSS', category: 'frameworks', aliases: ['tailwind', 'tailwindcss', 'tailwind css'] },
  { canonical: 'GraphQL', category: 'frameworks', aliases: ['graphql'] },
  { canonical: 'REST API', category: 'frameworks', aliases: ['rest', 'rest api', 'restful', 'restful apis'] },
  { canonical: 'tRPC', category: 'frameworks', aliases: ['trpc'] },
  { canonical: 'Redux', category: 'frameworks', aliases: ['redux', 'redux toolkit'] },

  // Databases
  { canonical: 'MongoDB', category: 'databases', aliases: ['mongodb', 'mongo', 'mongoose'] },
  { canonical: 'PostgreSQL', category: 'databases', aliases: ['postgresql', 'postgres', 'psql'] },
  { canonical: 'MySQL', category: 'databases', aliases: ['mysql'] },
  { canonical: 'Redis', category: 'databases', aliases: ['redis'] },
  { canonical: 'Elasticsearch', category: 'databases', aliases: ['elasticsearch', 'elastic'] },
  { canonical: 'DynamoDB', category: 'databases', aliases: ['dynamodb'] },
  { canonical: 'SQLite', category: 'databases', aliases: ['sqlite'] },
  { canonical: 'Prisma', category: 'databases', aliases: ['prisma'] },
  { canonical: 'Pinecone', category: 'databases', aliases: ['pinecone'] },
  { canonical: 'pgvector', category: 'databases', aliases: ['pgvector'] },

  // Cloud & DevOps
  { canonical: 'AWS', category: 'cloudDevOps', aliases: ['aws', 'amazon web services', 'ec2', 's3', 'lambda'] },
  { canonical: 'Google Cloud', category: 'cloudDevOps', aliases: ['gcp', 'google cloud', 'google cloud platform'] },
  { canonical: 'Azure', category: 'cloudDevOps', aliases: ['azure', 'microsoft azure'] },
  { canonical: 'Docker', category: 'cloudDevOps', aliases: ['docker', 'containerization'] },
  { canonical: 'Kubernetes', category: 'cloudDevOps', aliases: ['kubernetes', 'k8s'] },
  { canonical: 'Terraform', category: 'cloudDevOps', aliases: ['terraform'] },
  { canonical: 'CI/CD', category: 'cloudDevOps', aliases: ['ci/cd', 'cicd', 'github actions', 'jenkins', 'gitlab ci'] },
  { canonical: 'Vercel', category: 'cloudDevOps', aliases: ['vercel'] },
  { canonical: 'Nginx', category: 'cloudDevOps', aliases: ['nginx'] },
  { canonical: 'Linux', category: 'cloudDevOps', aliases: ['linux', 'ubuntu'] },

  // AI & Data
  { canonical: 'LLM Integration', category: 'aiData', aliases: ['llm', 'llms', 'large language models', 'generative ai', 'genai'] },
  { canonical: 'Groq API', category: 'aiData', aliases: ['groq', 'groq api'] },
  { canonical: 'OpenAI API', category: 'aiData', aliases: ['openai', 'openai api', 'gpt-4', 'chatgpt api'] },
  { canonical: 'LangChain', category: 'aiData', aliases: ['langchain'] },
  { canonical: 'RAG', category: 'aiData', aliases: ['rag', 'retrieval augmented generation', 'retrieval-augmented generation'] },
  { canonical: 'Prompt Engineering', category: 'aiData', aliases: ['prompt engineering', 'prompt optimization'] },
  { canonical: 'NLP', category: 'aiData', aliases: ['nlp', 'natural language processing'] },
  { canonical: 'Machine Learning', category: 'aiData', aliases: ['machine learning', 'ml', 'scikit-learn'] },
  { canonical: 'PyTorch', category: 'aiData', aliases: ['pytorch'] },
  { canonical: 'TensorFlow', category: 'aiData', aliases: ['tensorflow'] },
  { canonical: 'Vector Embeddings', category: 'aiData', aliases: ['embeddings', 'vector embeddings', 'semantic search'] },

  // Tools & Testing
  { canonical: 'Git', category: 'tools', aliases: ['git', 'github', 'gitlab'] },
  { canonical: 'Jest', category: 'tools', aliases: ['jest'] },
  { canonical: 'Vitest', category: 'tools', aliases: ['vitest'] },
  { canonical: 'Playwright', category: 'tools', aliases: ['playwright'] },
  { canonical: 'Cypress', category: 'tools', aliases: ['cypress'] },
  { canonical: 'Postman', category: 'tools', aliases: ['postman'] },
  { canonical: 'Kafka', category: 'tools', aliases: ['kafka', 'apache kafka'] },
  { canonical: 'RabbitMQ', category: 'tools', aliases: ['rabbitmq'] },
  { canonical: 'Zod', category: 'tools', aliases: ['zod'] },

  // Soft Skills & Practices
  { canonical: 'System Design', category: 'domain', aliases: ['system design', 'distributed systems', 'microservices', 'scalable architecture'] },
  { canonical: 'Performance Optimization', category: 'domain', aliases: ['performance optimization', 'latency optimization', 'caching'] },
  { canonical: 'Agile / Scrum', category: 'softSkills', aliases: ['agile', 'scrum', 'kanban'] },
  { canonical: 'Technical Leadership', category: 'softSkills', aliases: ['mentorship', 'mentoring', 'technical leadership', 'code review'] },
  { canonical: 'Cross-Functional Collaboration', category: 'softSkills', aliases: ['cross-functional', 'stakeholder management', 'collaboration'] },
];

export const ALIAS_TO_SKILL = new Map<string, SkillDefinition>();
for (const def of SKILL_TAXONOMY) {
  ALIAS_TO_SKILL.set(def.canonical.toLowerCase(), def);
  for (const alias of def.aliases) {
    ALIAS_TO_SKILL.set(alias.toLowerCase(), def);
  }
}

export function canonicalizeSkillName(rawSkill: string): {
  canonical: string;
  category: SkillCategory;
  known: boolean;
} {
  const key = rawSkill.trim().toLowerCase();
  const hit = ALIAS_TO_SKILL.get(key);
  if (hit) {
    return { canonical: hit.canonical, category: hit.category, known: true };
  }
  return {
    canonical: rawSkill.trim(),
    category: 'domain',
    known: false,
  };
}
