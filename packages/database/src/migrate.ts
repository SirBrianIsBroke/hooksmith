import { readdir, readFile } from 'node:fs/promises';
import { sql } from './client.js';

const migrationsDirectory = new URL('../migrations/', import.meta.url);

const run = async () => {
  await sql`
    create table if not exists hooksmith_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )
  `;

  const appliedRows = await sql<{ name: string }[]>`select name from hooksmith_migrations`;
  const applied = new Set(appliedRows.map(({ name }) => name));
  const migrations = (await readdir(migrationsDirectory))
    .filter((name) => name.endsWith('.sql'))
    .sort();

  for (const name of migrations) {
    if (applied.has(name)) continue;
    const source = await readFile(new URL(name, migrationsDirectory), 'utf8');

    await sql.begin(async (transaction) => {
      await transaction.unsafe(source);
      await transaction`insert into hooksmith_migrations (name) values (${name})`;
    });
    process.stdout.write(`Applied ${name}.\n`);
  }
};

run()
  .then(async () => sql.end())
  .catch(async (error: unknown) => {
    console.error(error);
    await sql.end();
    process.exitCode = 1;
  });
