import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import dotenv from 'dotenv';

function executeTriggerSql(sql: string) {
  const url = new URL(process.env.DATABASE_URL!);
  if (url.pathname !== '/cinestar_test') throw new Error('Trigger SQL requires cinestar_test.');
  const local = '/usr/local/mysql/bin/mysql';
  const client = existsSync(local)
    ? local
    : spawnSync('mysql', ['--version'], { stdio: 'ignore' }).status === 0
      ? 'mysql'
      : null;
  const rootPassword =
    process.env.DB_ROOT_PASSWORD ||
    (existsSync('.env') ? dotenv.parse(readFileSync('.env')).DB_ROOT_PASSWORD : undefined);
  const env = { ...process.env, MYSQL_PWD: rootPassword };
  const socket = '/private/tmp/cinestar-mysql.sock';
  const args = client
    ? [
        '--no-defaults',
        ...(existsSync(socket) &&
        ['localhost', '127.0.0.1'].includes(url.hostname) &&
        url.port === '3308'
          ? ['--socket=' + socket]
          : ['--protocol=TCP', '--host=' + url.hostname, '--port=' + (url.port || '3306')]),
        '--user=root',
        'cinestar_test',
      ]
    : [
        'compose',
        'exec',
        '-T',
        'db',
        'sh',
        '-c',
        'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --user=root cinestar_test',
      ];
  try {
    // CREATE TRIGGER is unsupported by MySQL's prepared statement protocol used by Prisma.
    execFileSync(client || 'docker', args, {
      env,
      input: 'DELIMITER $$\n' + sql + '$$\n',
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 30000,
    });
  } catch {
    throw new Error('Test-only MySQL trigger command failed.');
  }
}

// Fault injection belongs only to tests. A real MySQL INSERT fails for this fixture booking.
export async function failTicketInsert(db: PrismaClient, bookingId: string) {
  if (new URL(process.env.DATABASE_URL!).pathname !== '/cinestar_test')
    throw new Error('Ticket fault injection requires cinestar_test.');
  if (!/^[a-zA-Z0-9-]+$/.test(bookingId)) throw new Error('Invalid fixture ID.');
  const current = await db.$queryRaw<Array<{ name: string }>>`SELECT DATABASE() AS name`;
  if (current[0].name !== 'cinestar_test') throw new Error('Unexpected test connection.');
  const name = 'fr19_' + randomUUID().replaceAll('-', '');
  executeTriggerSql(`CREATE TRIGGER cinestar_test.${name} BEFORE INSERT ON cinestar_test.tickets FOR EACH ROW
    BEGIN IF NEW.bookingId = '${bookingId}' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic FR19 ticket insert failure';
    END IF; END`);
  return () => executeTriggerSql(`DROP TRIGGER IF EXISTS cinestar_test.${name}`);
}
