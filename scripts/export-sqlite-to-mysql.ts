import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Database } from 'bun:sqlite';

interface ColumnDef {
  name: string;
  type: 'int' | 'string' | 'boolean' | 'datetime';
  nullable?: boolean;
}

const TABLE_SCHEMAS: Record<string, ColumnDef[]> = {
  users: [
    { name: 'id', type: 'int' },
    { name: 'email', type: 'string' },
    { name: 'name', type: 'string' },
    { name: 'password_hash', type: 'string' },
    { name: 'created_at', type: 'datetime' },
    { name: 'updated_at', type: 'datetime' },
  ],
  media: [
    { name: 'id', type: 'int' },
    { name: 'filename', type: 'string' },
    { name: 'storage_path', type: 'string' },
    { name: 'public_url', type: 'string' },
    { name: 'mime_type', type: 'string' },
    { name: 'size_bytes', type: 'int' },
    { name: 'width', type: 'int', nullable: true },
    { name: 'height', type: 'int', nullable: true },
    { name: 'alt_id', type: 'string' },
    { name: 'alt_en', type: 'string' },
    { name: 'created_at', type: 'datetime' },
  ],
  posts: [
    { name: 'id', type: 'int' },
    { name: 'category', type: 'string' },
    { name: 'featured', type: 'boolean' },
    { name: 'cover_media_id', type: 'int', nullable: true },
    { name: 'deleted_at', type: 'datetime', nullable: true },
    { name: 'created_at', type: 'datetime' },
    { name: 'updated_at', type: 'datetime' },
  ],
  post_translations: [
    { name: 'id', type: 'int' },
    { name: 'post_id', type: 'int' },
    { name: 'locale', type: 'string' },
    { name: 'title', type: 'string' },
    { name: 'slug', type: 'string' },
    { name: 'summary', type: 'string' },
    { name: 'content_mdx', type: 'string' },
    { name: 'seo_title', type: 'string', nullable: true },
    { name: 'seo_description', type: 'string', nullable: true },
    { name: 'og_image_url', type: 'string', nullable: true },
    { name: 'status', type: 'string' },
    { name: 'reading_time_minutes', type: 'int' },
    { name: 'published_at', type: 'datetime', nullable: true },
    { name: 'created_at', type: 'datetime' },
    { name: 'updated_at', type: 'datetime' },
  ],
  projects: [
    { name: 'id', type: 'int' },
    { name: 'category', type: 'string' },
    { name: 'featured', type: 'boolean' },
    { name: 'is_confidential', type: 'boolean' },
    { name: 'demo_url', type: 'string', nullable: true },
    { name: 'repo_url', type: 'string', nullable: true },
    { name: 'cover_media_id', type: 'int', nullable: true },
    { name: 'gallery_json', type: 'string' },
    { name: 'sort_order', type: 'int' },
    { name: 'deleted_at', type: 'datetime', nullable: true },
    { name: 'created_at', type: 'datetime' },
    { name: 'updated_at', type: 'datetime' },
  ],
  project_translations: [
    { name: 'id', type: 'int' },
    { name: 'project_id', type: 'int' },
    { name: 'locale', type: 'string' },
    { name: 'title', type: 'string' },
    { name: 'slug', type: 'string' },
    { name: 'role', type: 'string' },
    { name: 'summary', type: 'string' },
    { name: 'content_mdx', type: 'string' },
    { name: 'seo_title', type: 'string', nullable: true },
    { name: 'seo_description', type: 'string', nullable: true },
    { name: 'og_image_url', type: 'string', nullable: true },
    { name: 'status', type: 'string' },
    { name: 'published_at', type: 'datetime', nullable: true },
    { name: 'created_at', type: 'datetime' },
    { name: 'updated_at', type: 'datetime' },
  ],
  freelance_projects: [
    { name: 'id', type: 'int' },
    { name: 'category', type: 'string' },
    { name: 'featured', type: 'boolean' },
    { name: 'is_confidential', type: 'boolean' },
    { name: 'demo_url', type: 'string', nullable: true },
    { name: 'repo_url', type: 'string', nullable: true },
    { name: 'cover_media_id', type: 'int', nullable: true },
    { name: 'tech_stack_json', type: 'string' },
    { name: 'sort_order', type: 'int' },
    { name: 'deleted_at', type: 'datetime', nullable: true },
    { name: 'created_at', type: 'datetime' },
    { name: 'updated_at', type: 'datetime' },
  ],
  freelance_project_translations: [
    { name: 'id', type: 'int' },
    { name: 'freelance_project_id', type: 'int' },
    { name: 'locale', type: 'string' },
    { name: 'title', type: 'string' },
    { name: 'slug', type: 'string' },
    { name: 'summary', type: 'string' },
    { name: 'contribution', type: 'string' },
    { name: 'approach', type: 'string' },
    { name: 'impact', type: 'string' },
    { name: 'status', type: 'string' },
    { name: 'published_at', type: 'datetime', nullable: true },
    { name: 'created_at', type: 'datetime' },
    { name: 'updated_at', type: 'datetime' },
  ],
  tags: [
    { name: 'id', type: 'int' },
    { name: 'name', type: 'string' },
    { name: 'slug', type: 'string' },
    { name: 'kind', type: 'string' },
    { name: 'created_at', type: 'datetime' },
  ],
  post_tags: [
    { name: 'post_id', type: 'int' },
    { name: 'tag_id', type: 'int' },
  ],
  project_tags: [
    { name: 'project_id', type: 'int' },
    { name: 'tag_id', type: 'int' },
  ],
  site_settings: [
    { name: 'key', type: 'string' },
    { name: 'value', type: 'string' },
    { name: 'updated_at', type: 'datetime' },
  ],
  url_redirects: [
    { name: 'id', type: 'int' },
    { name: 'locale', type: 'string' },
    { name: 'content_type', type: 'string' },
    { name: 'from_path', type: 'string' },
    { name: 'to_path', type: 'string' },
    { name: 'status_code', type: 'int' },
    { name: 'created_at', type: 'datetime' },
  ],
  publishing_jobs: [
    { name: 'id', type: 'int' },
    { name: 'status', type: 'string' },
    { name: 'trigger_source', type: 'string' },
    { name: 'triggered_by_user_id', type: 'int', nullable: true },
    { name: 'summary', type: 'string', nullable: true },
    { name: 'logs', type: 'string' },
    { name: 'error_message', type: 'string', nullable: true },
    { name: 'started_at', type: 'datetime' },
    { name: 'finished_at', type: 'datetime', nullable: true },
  ],
  sessions: [
    { name: 'id', type: 'string' },
    { name: 'user_id', type: 'int' },
    { name: 'expires_at', type: 'datetime' },
    { name: 'ip_address', type: 'string', nullable: true },
    { name: 'user_agent', type: 'string', nullable: true },
    { name: 'created_at', type: 'datetime' },
  ],
};

// Dependency order for table insertion
const TABLE_ORDER = [
  'users',
  'media',
  'tags',
  'posts',
  'post_translations',
  'post_tags',
  'projects',
  'project_translations',
  'project_tags',
  'freelance_projects',
  'freelance_project_translations',
  'site_settings',
  'url_redirects',
  'publishing_jobs',
  'sessions',
];

function toMysqlDatetime(val: any): string | null {
  if (val === null || val === undefined || val === '') return null;
  let d: Date;
  if (typeof val === 'number') {
    d = new Date(val);
  } else {
    const num = Number(val);
    if (!isNaN(num) && String(val).trim() !== '' && !String(val).includes('-') && !String(val).includes('T')) {
      d = new Date(num);
    } else {
      d = new Date(val);
    }
  }
  if (isNaN(d.getTime())) return null;
  return d.toISOString().replace('T', ' ').replace('Z', '');
}

function escapeSqlString(val: string): string {
  return `'${val
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\0/g, '\\0')
    .replace(/\x08/g, '\\b')
    .replace(/\t/g, '\\t')
    .replace(/\x1a/g, '\\Z')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')}'`;
}

function formatValue(val: any, col: ColumnDef): string {
  if (val === null || val === undefined) {
    return 'NULL';
  }
  switch (col.type) {
    case 'int':
      return isNaN(Number(val)) ? 'NULL' : String(Math.floor(Number(val)));
    case 'boolean':
      return Boolean(val) ? '1' : '0';
    case 'datetime': {
      const dt = toMysqlDatetime(val);
      return dt === null ? 'NULL' : `'${dt}'`;
    }
    case 'string':
      return escapeSqlString(String(val));
    default:
      return escapeSqlString(String(val));
  }
}

export function generateSqlDump(sqlitePath: string, outputPath: string) {
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database not found at ${sqlitePath}`);
  }

  console.log(`[export-sql] Reading SQLite database from: ${sqlitePath}`);
  const sqlite = new Database(sqlitePath, { readonly: true });

  const existingTables = new Set(
    (
      sqlite
        .query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';")
        .all() as { name: string }[]
    ).map((t) => t.name)
  );

  const lines: string[] = [];

  // 1. Standard Header
  lines.push('-- =====================================================================');
  lines.push('-- Portfolio CMS: SQLite to MySQL Migration Backup');
  lines.push(`-- Generated At: ${new Date().toISOString()}`);
  lines.push(`-- Source SQLite: ${sqlitePath}`);
  lines.push('-- Target: MySQL 8.x / MariaDB 10.x / 11.x');
  lines.push('-- =====================================================================\n');
  lines.push('/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;');
  lines.push('/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;');
  lines.push('/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;');
  lines.push('/*!50503 SET NAMES utf8mb4 */;');
  lines.push('/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;');
  lines.push("/*!40103 SET TIME_ZONE='+00:00' */;");
  lines.push('/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;');
  lines.push('/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;');
  lines.push("/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;");
  lines.push('/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;\n');

  // 2. Schema DDL (CREATE TABLE IF NOT EXISTS)
  lines.push('-- ---------------------------------------------------------------------');
  lines.push('-- Schema Definition (DDL)');
  lines.push('-- ---------------------------------------------------------------------\n');

  lines.push(`
CREATE TABLE IF NOT EXISTS \`users\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`email\` varchar(255) NOT NULL,
  \`name\` varchar(255) NOT NULL,
  \`password_hash\` text NOT NULL,
  \`created_at\` datetime(3) NOT NULL,
  \`updated_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`users_email_unique\` (\`email\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`media\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`filename\` varchar(255) NOT NULL,
  \`storage_path\` varchar(255) NOT NULL,
  \`public_url\` varchar(512) NOT NULL,
  \`mime_type\` varchar(128) NOT NULL,
  \`size_bytes\` int NOT NULL,
  \`width\` int DEFAULT NULL,
  \`height\` int DEFAULT NULL,
  \`alt_id\` varchar(512) NOT NULL DEFAULT '',
  \`alt_en\` varchar(512) NOT NULL DEFAULT '',
  \`created_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`media_storage_path_unique\` (\`storage_path\`),
  KEY \`media_created_at_idx\` (\`created_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`tags\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`name\` varchar(255) NOT NULL,
  \`slug\` varchar(255) NOT NULL,
  \`kind\` enum('topic','tech') NOT NULL DEFAULT 'topic',
  \`created_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`tags_slug_unique\` (\`slug\`),
  KEY \`tags_kind_idx\` (\`kind\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`posts\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`category\` varchar(64) NOT NULL DEFAULT 'engineering',
  \`featured\` boolean NOT NULL DEFAULT false,
  \`cover_media_id\` int DEFAULT NULL,
  \`deleted_at\` datetime(3) DEFAULT NULL,
  \`created_at\` datetime(3) NOT NULL,
  \`updated_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`posts_deleted_at_idx\` (\`deleted_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`post_translations\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`post_id\` int NOT NULL,
  \`locale\` enum('id','en') NOT NULL,
  \`title\` varchar(255) NOT NULL,
  \`slug\` varchar(255) NOT NULL,
  \`summary\` text NOT NULL,
  \`content_mdx\` mediumtext NOT NULL,
  \`seo_title\` varchar(255) DEFAULT NULL,
  \`seo_description\` text DEFAULT NULL,
  \`og_image_url\` varchar(512) DEFAULT NULL,
  \`status\` enum('draft','published','archived') NOT NULL DEFAULT 'draft',
  \`reading_time_minutes\` int NOT NULL DEFAULT 1,
  \`published_at\` datetime(3) DEFAULT NULL,
  \`created_at\` datetime(3) NOT NULL,
  \`updated_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`post_translations_post_locale_uq\` (\`post_id\`,\`locale\`),
  UNIQUE KEY \`post_translations_locale_slug_uq\` (\`locale\`,\`slug\`),
  KEY \`post_translations_locale_status_pub_idx\` (\`locale\`,\`status\`,\`published_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`post_tags\` (
  \`post_id\` int NOT NULL,
  \`tag_id\` int NOT NULL,
  PRIMARY KEY (\`post_id\`,\`tag_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`projects\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`category\` varchar(64) NOT NULL DEFAULT 'fullstack',
  \`featured\` boolean NOT NULL DEFAULT false,
  \`is_confidential\` boolean NOT NULL DEFAULT false,
  \`demo_url\` varchar(512) DEFAULT NULL,
  \`repo_url\` varchar(512) DEFAULT NULL,
  \`cover_media_id\` int DEFAULT NULL,
  \`gallery_json\` text NOT NULL,
  \`sort_order\` int NOT NULL DEFAULT 0,
  \`deleted_at\` datetime(3) DEFAULT NULL,
  \`created_at\` datetime(3) NOT NULL,
  \`updated_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`projects_featured_sort_idx\` (\`featured\`,\`sort_order\`),
  KEY \`projects_deleted_at_idx\` (\`deleted_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`project_translations\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`project_id\` int NOT NULL,
  \`locale\` enum('id','en') NOT NULL,
  \`title\` varchar(255) NOT NULL,
  \`slug\` varchar(255) NOT NULL,
  \`role\` varchar(255) NOT NULL DEFAULT '',
  \`summary\` text NOT NULL,
  \`content_mdx\` mediumtext NOT NULL,
  \`seo_title\` varchar(255) DEFAULT NULL,
  \`seo_description\` text DEFAULT NULL,
  \`og_image_url\` varchar(512) DEFAULT NULL,
  \`status\` enum('draft','published','archived') NOT NULL DEFAULT 'draft',
  \`published_at\` datetime(3) DEFAULT NULL,
  \`created_at\` datetime(3) NOT NULL,
  \`updated_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`project_translations_project_locale_uq\` (\`project_id\`,\`locale\`),
  UNIQUE KEY \`project_translations_locale_slug_uq\` (\`locale\`,\`slug\`),
  KEY \`project_translations_locale_status_pub_idx\` (\`locale\`,\`status\`,\`published_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`project_tags\` (
  \`project_id\` int NOT NULL,
  \`tag_id\` int NOT NULL,
  PRIMARY KEY (\`project_id\`,\`tag_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`freelance_projects\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`category\` varchar(64) NOT NULL DEFAULT 'freelance',
  \`featured\` boolean NOT NULL DEFAULT false,
  \`is_confidential\` boolean NOT NULL DEFAULT false,
  \`demo_url\` varchar(512) DEFAULT NULL,
  \`repo_url\` varchar(512) DEFAULT NULL,
  \`cover_media_id\` int DEFAULT NULL,
  \`tech_stack_json\` text NOT NULL,
  \`sort_order\` int NOT NULL DEFAULT 0,
  \`deleted_at\` datetime(3) DEFAULT NULL,
  \`created_at\` datetime(3) NOT NULL,
  \`updated_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`freelance_projects_featured_sort_idx\` (\`featured\`,\`sort_order\`),
  KEY \`freelance_projects_deleted_at_idx\` (\`deleted_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`freelance_project_translations\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`freelance_project_id\` int NOT NULL,
  \`locale\` enum('id','en') NOT NULL,
  \`title\` varchar(255) NOT NULL,
  \`slug\` varchar(255) NOT NULL,
  \`summary\` text NOT NULL,
  \`contribution\` text NOT NULL,
  \`approach\` text NOT NULL,
  \`impact\` text NOT NULL,
  \`status\` enum('draft','published','archived') NOT NULL DEFAULT 'published',
  \`published_at\` datetime(3) DEFAULT NULL,
  \`created_at\` datetime(3) NOT NULL,
  \`updated_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`freelance_translations_project_locale_uq\` (\`freelance_project_id\`,\`locale\`),
  UNIQUE KEY \`freelance_translations_locale_slug_uq\` (\`locale\`,\`slug\`),
  KEY \`freelance_translations_locale_status_pub_idx\` (\`locale\`,\`status\`,\`published_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`site_settings\` (
  \`key\` varchar(191) NOT NULL,
  \`value\` mediumtext NOT NULL,
  \`updated_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`key\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`url_redirects\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`locale\` enum('id','en') NOT NULL,
  \`content_type\` enum('post','project') NOT NULL,
  \`from_path\` varchar(255) NOT NULL,
  \`to_path\` varchar(255) NOT NULL,
  \`status_code\` int NOT NULL DEFAULT 301,
  \`created_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`url_redirects_from_path_unique\` (\`from_path\`),
  KEY \`url_redirects_locale_idx\` (\`locale\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`publishing_jobs\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`status\` enum('running','success','failed','rolled_back') NOT NULL,
  \`trigger_source\` varchar(64) NOT NULL DEFAULT 'admin',
  \`triggered_by_user_id\` int DEFAULT NULL,
  \`summary\` text DEFAULT NULL,
  \`logs\` mediumtext NOT NULL,
  \`error_message\` text DEFAULT NULL,
  \`started_at\` datetime(3) NOT NULL,
  \`finished_at\` datetime(3) DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`publishing_jobs_status_started_idx\` (\`status\`,\`started_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sessions\` (
  \`id\` varchar(255) NOT NULL,
  \`user_id\` int NOT NULL,
  \`expires_at\` datetime(3) NOT NULL,
  \`ip_address\` varchar(64) DEFAULT NULL,
  \`user_agent\` text DEFAULT NULL,
  \`created_at\` datetime(3) NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`sessions_user_id_idx\` (\`user_id\`),
  KEY \`sessions_expires_at_idx\` (\`expires_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Drizzle Migration Registry table to prevent conflict with future drizzle migrations
CREATE TABLE IF NOT EXISTS \`__drizzle_migrations\` (
  \`id\` serial PRIMARY KEY,
  \`hash\` text NOT NULL,
  \`created_at\` bigint DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`.trim());

  // Record initial migration
  const migrationSqlPath = path.resolve(process.cwd(), 'drizzle/0000_medical_christian_walker.sql');
  if (fs.existsSync(migrationSqlPath)) {
    const rawSql = fs.readFileSync(migrationSqlPath, 'utf8');
    const hash = crypto.createHash('sha256').update(rawSql).digest('hex');
    const when = 1795246099462;
    lines.push('\n-- Mark initial migration as executed for Drizzle ORM');
    lines.push(`REPLACE INTO \`__drizzle_migrations\` (\`id\`, \`hash\`, \`created_at\`) VALUES (1, '${hash}', ${when});\n`);
  }

  // 3. Data Insertion (REPLACE INTO for idempotency and safe seed overwrite)
  lines.push('-- ---------------------------------------------------------------------');
  lines.push('-- Table Data Dump');
  lines.push('-- ---------------------------------------------------------------------\n');

  const stats: Record<string, number> = {};

  for (const tableName of TABLE_ORDER) {
    if (!existingTables.has(tableName)) {
      continue;
    }
    const cols = TABLE_SCHEMAS[tableName];
    if (!cols) continue;

    const rows = sqlite.query(`SELECT * FROM "${tableName}";`).all() as Record<string, any>[];
    stats[tableName] = rows.length;

    lines.push(`-- Data for table \`${tableName}\` (${rows.length} rows)`);
    if (rows.length === 0) {
      lines.push(`-- Table is empty\n`);
      continue;
    }

    const colNamesSql = cols.map((c) => `\`${c.name}\``).join(', ');

    // Write in chunks of 50 to avoid gigantic SQL statement size
    const chunkSize = 50;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const valuesSql = chunk
        .map((row) => {
          const rowVals = cols.map((col) => {
            // Field in SQLite might be in snake_case (e.g. password_hash, created_at)
            const val = row[col.name];
            return formatValue(val, col);
          });
          return `  (${rowVals.join(', ')})`;
        })
        .join(',\n');

      lines.push(`REPLACE INTO \`${tableName}\` (${colNamesSql}) VALUES\n${valuesSql};`);
    }
    lines.push('');
  }

  // 4. Standard Footer
  lines.push('-- ---------------------------------------------------------------------');
  lines.push('-- Re-enable checks');
  lines.push('-- ---------------------------------------------------------------------');
  lines.push('/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;');
  lines.push('/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;');
  lines.push('/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;');
  lines.push('/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;');
  lines.push('/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;');
  lines.push('/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;');
  lines.push('/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;');
  lines.push('/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;');
  lines.push('-- Dump completed successfully.');

  const sqlContent = lines.join('\n');
  fs.writeFileSync(outputPath, sqlContent, 'utf8');

  sqlite.close();

  console.log(`[export-sql] SQL dump created successfully at: ${outputPath}`);
  console.log(`[export-sql] Total size: ${(sqlContent.length / 1024).toFixed(2)} KB`);
  console.log('[export-sql] Summary of exported rows:');
  for (const [tbl, cnt] of Object.entries(stats)) {
    console.log(`  - ${tbl}: ${cnt} rows`);
  }

  return { outputPath, stats, sizeBytes: sqlContent.length };
}

if (import.meta.main) {
  const sqliteFile = process.argv[2] || process.env.DATABASE_PATH || './data/portfolio.db';
  const outputFile = process.argv[3] || './data/backup-sqlite-to-mysql.sql';
  try {
    generateSqlDump(sqliteFile, outputFile);
    // Also copy to root for quick access
    const rootCopy = path.resolve(process.cwd(), 'backup-portfolio-mysql.sql');
    fs.copyFileSync(outputFile, rootCopy);
    console.log(`[export-sql] Also copied to root: ${rootCopy}`);
  } catch (err) {
    console.error('[export-sql] Export failed:', err);
    process.exit(1);
  }
}
