import { Database } from 'bun:sqlite';
import mysql from 'mysql2/promise';
import fs from 'node:fs';
import path from 'node:path';

async function main() {
  const sqlitePath = process.argv[2] || './data/portfolio.db';
  if (!fs.existsSync(sqlitePath)) {
    console.error(`[copy-settings] SQLite database not found at ${sqlitePath}`);
    process.exit(1);
  }

  console.log(`[copy-settings] Reading site_settings from SQLite: ${sqlitePath}...`);
  const sqlite = new Database(sqlitePath, { readonly: true });
  const rows = sqlite.query('SELECT `key`, `value`, `updated_at` FROM site_settings ORDER BY `key`').all() as {
    key: string;
    value: string;
    updated_at: number | string;
  }[];

  console.log(`[copy-settings] Found ${rows.length} rows in SQLite site_settings.`);

  const toDate = (val: any): Date => {
    if (!val) return new Date();
    if (val instanceof Date) return val;
    if (typeof val === 'number') return new Date(val);
    const num = Number(val);
    if (!isNaN(num) && String(val).trim() !== '' && !String(val).includes('-') && !String(val).includes('T')) {
      return new Date(num);
    }
    const parsed = new Date(val);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
  };

  // 1. Generate standalone SQL file for site_settings
  const sqlDumpLines: string[] = [
    '-- =====================================================================',
    '-- Site Settings Dump from SQLite to MySQL',
    `-- Generated At: ${new Date().toISOString()}`,
    `-- Source SQLite: ${sqlitePath}`,
    '-- Target Table: site_settings',
    '-- =====================================================================\n',
    'SET NAMES utf8mb4;',
    'SET FOREIGN_KEY_CHECKS = 0;\n',
  ];

  for (const r of rows) {
    const dt = toDate(r.updated_at).toISOString().replace('T', ' ').replace('Z', '');
    const escapedVal = r.value
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\0/g, '\\0')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n');
    sqlDumpLines.push(`REPLACE INTO \`site_settings\` (\`key\`, \`value\`, \`updated_at\`) VALUES ('${r.key}', '${escapedVal}', '${dt}');`);
  }

  sqlDumpLines.push('\nSET FOREIGN_KEY_CHECKS = 1;');
  const sqlContent = sqlDumpLines.join('\n');
  const sqlPath = path.resolve(process.cwd(), 'data/site_settings_mysql.sql');
  fs.writeFileSync(sqlPath, sqlContent, 'utf8');
  console.log(`[copy-settings] Exported standalone SQL file: ${sqlPath}`);

  // 2. Connect to MySQL and directly copy the data
  const mysqlUrl = process.env.DATABASE_URL || 'mysql://root_r007i5:scr_root_pass_123@217.217.255.58:3307/portofolio';
  console.log(`[copy-settings] Connecting to MySQL target...`);
  
  const conn = await mysql.createConnection(mysqlUrl);
  console.log(`[copy-settings] Connected to MySQL successfully!`);

  let copied = 0;
  for (const r of rows) {
    const dt = toDate(r.updated_at);
    await conn.execute(
      'REPLACE INTO `site_settings` (`key`, `value`, `updated_at`) VALUES (?, ?, ?)',
      [r.key, r.value, dt]
    );
    copied++;
  }

  console.log(`[copy-settings] Successfully copied ${copied} site_settings rows to MySQL!`);

  // 3. Verify
  const [verifyRows] = await conn.query('SELECT `key`, LENGTH(`value`) as len, `updated_at` FROM `site_settings` ORDER BY `key`') as any[];
  console.log(`\n[copy-settings] Verification - MySQL site_settings now contains ${verifyRows.length} rows:`);
  for (const vr of verifyRows) {
    console.log(`  ✓ ${vr.key}: ${vr.len} bytes`);
  }

  await conn.end();
  sqlite.close();
}

main().catch((err) => {
  console.error('[copy-settings] Error:', err);
  process.exit(1);
});
