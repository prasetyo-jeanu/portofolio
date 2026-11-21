import fs from 'node:fs';
import path from 'node:path';
import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { getDb, closeDb } from '../src/db';
import { tags, projectTags, freelanceProjects } from '../src/db/schema';
import { slugify } from '../src/lib/slug';
import {
  STANDARDIZED_TECH_STACK_TAGS,
  normalizePortfolioTags,
  normalizeTechStackTag,
} from '../src/lib/tech-stack-config';

async function main() {
  console.log('[tags-migration] Starting standardization of tech stack tags...');
  const db = getDb();
  const now = new Date();

  // 1. Update project seed JSON files
  console.log('\n[1/4] Standardizing seed JSON files...');
  const seedDir = path.resolve('src/seed/projects');
  if (fs.existsSync(seedDir)) {
    for (const folder of fs.readdirSync(seedDir)) {
      const pPath = path.join(seedDir, folder, 'project.json');
      if (!fs.existsSync(pPath)) continue;
      const content = JSON.parse(fs.readFileSync(pPath, 'utf-8'));
      if (Array.isArray(content.tech_stack_tags)) {
        const normalized = normalizePortfolioTags(content.tech_stack_tags);
        if (JSON.stringify(normalized) !== JSON.stringify(content.tech_stack_tags)) {
          content.tech_stack_tags = normalized;
          fs.writeFileSync(pPath, JSON.stringify(content, null, 2) + '\n', 'utf-8');
          console.log(`  Updated seed: ${folder} -> [${normalized.join(', ')}]`);
        }
      }
    }
  }

  // 2. Ensure all 44 canonical tags exist in DB with correct casing and slug
  console.log('\n[2/4] Ensuring all 44 canonical tags exist in MySQL `tags` table...');
  const canonicalTagMap = new Map<string, number>(); // name -> tag.id

  for (const name of STANDARDIZED_TECH_STACK_TAGS) {
    const slug = slugify(name);
    if (!slug) continue;

    const existing = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1);
    if (existing.length > 0) {
      if (existing[0].name !== name || existing[0].kind !== 'tech') {
        await db
          .update(tags)
          .set({ name, kind: 'tech' })
          .where(eq(tags.id, existing[0].id));
        console.log(`  Updated tag: ${existing[0].name} -> ${name} (id: ${existing[0].id})`);
      }
      canonicalTagMap.set(name, existing[0].id);
    } else {
      const [insertRes] = await db
        .insert(tags)
        .values({ name, slug, kind: 'tech', createdAt: now });
      canonicalTagMap.set(name, insertRes.insertId);
      console.log(`  Inserted new canonical tag: ${name} (id: ${insertRes.insertId})`);
    }
  }

  // 3. Re-link project_tags for legacy tags and remove non-standard tags
  console.log('\n[3/4] Re-linking project_tags to canonical tags...');
  const allTags = await db.select().from(tags);
  const allProjectTags = await db.select().from(projectTags);

  for (const pt of allProjectTags) {
    const tagRow = allTags.find((t) => t.id === pt.tagId);
    if (!tagRow) continue;

    // Check if tag is non-canonical or synonym
    const canonicalName = normalizeTechStackTag(tagRow.name);
    if (canonicalName && canonicalTagMap.has(canonicalName)) {
      const canonicalId = canonicalTagMap.get(canonicalName)!;
      if (canonicalId !== pt.tagId) {
        console.log(
          `  Project ${pt.projectId}: re-linking tag "${tagRow.name}" (id: ${pt.tagId}) -> "${canonicalName}" (id: ${canonicalId})`,
        );
        // Delete old link
        await db
          .delete(projectTags)
          .where(and(eq(projectTags.projectId, pt.projectId), eq(projectTags.tagId, pt.tagId)));
        // Insert new link (ignore if already linked)
        await db
          .insert(projectTags)
          .ignore()
          .values({ projectId: pt.projectId, tagId: canonicalId });
      }
    } else if (tagRow.kind === 'tech' && !STANDARDIZED_TECH_STACK_TAGS.includes(tagRow.name as any)) {
      console.log(`  Project ${pt.projectId}: removing non-standard tech tag "${tagRow.name}" (id: ${pt.tagId})`);
      await db
        .delete(projectTags)
        .where(and(eq(projectTags.projectId, pt.projectId), eq(projectTags.tagId, pt.tagId)));
    }
  }

  // Delete deprecated / orphaned non-canonical tech tags from `tags` table
  const canonicalIds = Array.from(canonicalTagMap.values());
  const obsoleteTags = allTags.filter((t) => t.kind === 'tech' && !canonicalIds.includes(t.id));
  for (const obs of obsoleteTags) {
    console.log(`  Deleting obsolete tech tag from DB: "${obs.name}" (id: ${obs.id}, slug: ${obs.slug})`);
    await db.delete(projectTags).where(eq(projectTags.tagId, obs.id));
    await db.delete(tags).where(eq(tags.id, obs.id));
  }

  // 4. Standardize freelance_projects tech_stack_json
  console.log('\n[4/4] Standardizing freelance_projects tech_stack_json...');
  const allFreelance = await db.select().from(freelanceProjects);
  for (const fp of allFreelance) {
    let rawList: string[] = [];
    try {
      rawList = JSON.parse(fp.techStackJson);
    } catch {
      rawList = [];
    }

    const normalized = normalizePortfolioTags(rawList);
    const newJson = JSON.stringify(normalized);
    if (newJson !== fp.techStackJson) {
      await db
        .update(freelanceProjects)
        .set({ techStackJson: newJson, updatedAt: now })
        .where(eq(freelanceProjects.id, fp.id));
      console.log(`  Freelance project ${fp.id}: ${fp.techStackJson} -> ${newJson}`);
    }
  }

  console.log('\n[tags-migration] All tech stack tags standardized successfully!');
  await closeDb();
}

main().catch(async (err) => {
  console.error('[tags-migration] Error:', err);
  await closeDb();
  process.exit(1);
});
