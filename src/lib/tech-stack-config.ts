/**
 * Standardized Tech Stack Tags Configuration
 *
 * All tech stack tags across main projects and freelance projects are standardized
 * to this exact canonical list.
 */
export const STANDARDIZED_TECH_STACK_TAGS = [
  'AWS',
  'Bootstrap',
  'CI/CD',
  'CodeIgniter',
  'Docker',
  'Express',
  'FastAPI',
  'Fastify',
  'Gemini API',
  'Git',
  'Javascript',
  'jQuery',
  'Kafka',
  'LangChain',
  'Laravel',
  'Livewire',
  'Lumen',
  'MongoDB',
  'MUI',
  'MySQL',
  'Nextjs',
  'Nodejs',
  'Nuxtjs',
  'OpenRouter API',
  'pgvector',
  'PhoneGap',
  'PHP',
  'PostgreSQL',
  'Prisma',
  'Puppeteer',
  'Python',
  'Qdrant',
  'React',
  'React Native',
  'Redis',
  'Scrapy',
  'SEO',
  'SPA',
  'Supabase',
  'Tailwind',
  'TypeScript',
  'Vuejs',
  'Vuetify',
  'WSO2 ESB',
] as const;

export type StandardizedTechTag = (typeof STANDARDIZED_TECH_STACK_TAGS)[number];

/**
 * Mapping of lowercase/synonym variants to their canonical tag name.
 */
export const TAG_SYNONYMS: Record<string, StandardizedTechTag> = {
  // Direct lowercase mappings for all 44 canonical tags
  aws: 'AWS',
  bootstrap: 'Bootstrap',
  'bootstrap css': 'Bootstrap',
  'ci/cd': 'CI/CD',
  'ci-cd': 'CI/CD',
  cicd: 'CI/CD',
  codeigniter: 'CodeIgniter',
  docker: 'Docker',
  express: 'Express',
  fastapi: 'FastAPI',
  fastify: 'Fastify',
  'gemini api': 'Gemini API',
  gemini: 'Gemini API',
  git: 'Git',
  javascript: 'Javascript',
  jquery: 'jQuery',
  kafka: 'Kafka',
  langchain: 'LangChain',
  laravel: 'Laravel',
  livewire: 'Livewire',
  lumen: 'Lumen',
  mongodb: 'MongoDB',
  mui: 'MUI',
  mysql: 'MySQL',
  nextjs: 'Nextjs',
  'next.js': 'Nextjs',
  nodejs: 'Nodejs',
  'node.js': 'Nodejs',
  node: 'Nodejs',
  nuxtjs: 'Nuxtjs',
  'nuxt.js': 'Nuxtjs',
  'openrouter api': 'OpenRouter API',
  openrouter: 'OpenRouter API',
  pgvector: 'pgvector',
  phonegap: 'PhoneGap',
  php: 'PHP',
  postgresql: 'PostgreSQL',
  postgres: 'PostgreSQL',
  prisma: 'Prisma',
  puppeteer: 'Puppeteer',
  python: 'Python',
  scrapy: 'Scrapy',
  'python scrapy': 'Scrapy',
  'python-scrapy': 'Scrapy',
  qdrant: 'Qdrant',
  react: 'React',
  reactjs: 'React',
  'react.js': 'React',
  'react native': 'React Native',
  'react-native': 'React Native',
  redis: 'Redis',
  seo: 'SEO',
  'technical seo': 'SEO',
  'technical-seo': 'SEO',
  spa: 'SPA',
  supabase: 'Supabase',
  tailwind: 'Tailwind',
  'tailwind css': 'Tailwind',
  tailwindcss: 'Tailwind',
  typescript: 'TypeScript',
  vuejs: 'Vuejs',
  'vue.js': 'Vuejs',
  vue: 'Vuejs',
  vuetify: 'Vuetify',
  'wso2 esb': 'WSO2 ESB',
  wso2: 'WSO2 ESB',
};

/**
 * Normalizes a single tag input to its canonical name if recognized, or null if invalid.
 */
export function normalizeTechStackTag(rawTag: string): StandardizedTechTag | null {
  const cleaned = rawTag
    .trim()
    .replace(/^Teknologi:\s*/i, '')
    .replace(/\.+$/, '')
    .replace(/\.js\b/gi, 'js')
    .toLowerCase();

  if (!cleaned) return null;

  return TAG_SYNONYMS[cleaned] ?? null;
}

/**
 * Normalizes and deduplicates a list of tech stack tags against the canonical list.
 */
export function normalizePortfolioTags(rawTags: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const raw of rawTags) {
    if (!raw) continue;
    const token = raw.trim();
    if (!token) continue;

    const canonical = normalizeTechStackTag(token);
    if (!canonical) continue;

    const key = canonical.toLowerCase();
    if (seen.has(key)) continue;

    seen.add(key);
    normalized.push(canonical);
  }

  return normalized;
}
