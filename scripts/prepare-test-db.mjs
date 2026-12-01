import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
if (process.env.NODE_ENV === 'production')
  throw new Error('Không dùng script kiểm thử trong production.');
const base = new URL(process.env.DATABASE_URL);
base.pathname = '/cinestar_test';
const testUrl = base.toString();
const sql = `CREATE DATABASE IF NOT EXISTS cinestar_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON cinestar_test.* TO 'cinestar'@'127.0.0.1'; GRANT ALL ON cinestar_test.* TO 'cinestar'@'localhost';`;
const local = '/usr/local/mysql/bin/mysql';
if (fs.existsSync(local) && fs.existsSync('/private/tmp/cinestar-mysql.sock')) {
  const r = spawnSync(
    local,
    ['--no-defaults', '--socket=/private/tmp/cinestar-mysql.sock', '-u', 'root'],
    {
      input: sql,
      encoding: 'utf8',
      env: { ...process.env, MYSQL_PWD: process.env.DB_ROOT_PASSWORD },
    },
  );
  if (r.status !== 0) throw new Error('Không thể tạo test database: ' + r.stderr);
} else {
  const r = spawnSync(
    'docker',
    ['compose', 'exec', '-T', 'db', 'sh', '-c', 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'],
    {
      input:
        "CREATE DATABASE IF NOT EXISTS cinestar_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON cinestar_test.* TO 'cinestar'@'%';",
      encoding: 'utf8',
    },
  );
  if (r.status !== 0) throw new Error('Không thể tạo test database.');
}
const env = {
  ...process.env,
  DATABASE_URL: testUrl,
  NODE_ENV: 'development',
  APP_URL: 'http://localhost:2007',
};
fs.writeFileSync(
  '.env.test',
  `DATABASE_URL="${testUrl}"\nAPP_URL=http://localhost:2007\nAUTH_SECRET=${process.env.AUTH_SECRET}\nTICKET_SECRET=${process.env.TICKET_SECRET}\nSEED_PASSWORD=${process.env.SEED_PASSWORD}\nMOCK_PAYMENT_ENABLED=true\n`,
);
for (const args of [
  ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
  ['node_modules/tsx/dist/cli.mjs', 'prisma/seed.ts'],
]) {
  const r = spawnSync(process.execPath, args, { env, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
console.log('Test DB riêng đã sẵn sàng.');
