import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
if (process.platform !== 'darwin') {
  console.error(
    'Bootstrap MySQL native chỉ dành cho macOS. Windows dùng Docker Compose theo docs/WINDOWS.md.',
  );
  process.exit(1);
}
const env = Object.fromEntries(
  fs
    .readFileSync('.env', 'utf8')
    .split('\n')
    .filter((v) => v.includes('='))
    .map((v) => {
      const i = v.indexOf('=');
      return [v.slice(0, i), v.slice(i + 1).replace(/^"|"$/g, '')];
    }),
);
const marker = '.runtime/db-configured';
const sql = `CREATE DATABASE IF NOT EXISTS cinestar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER IF NOT EXISTS 'cinestar'@'127.0.0.1' IDENTIFIED BY '${env.DB_PASSWORD}'; CREATE USER IF NOT EXISTS 'cinestar'@'localhost' IDENTIFIED BY '${env.DB_PASSWORD}'; GRANT ALL ON cinestar.* TO 'cinestar'@'127.0.0.1'; GRANT ALL ON cinestar.* TO 'cinestar'@'localhost'; ALTER USER 'root'@'localhost' IDENTIFIED BY '${env.DB_ROOT_PASSWORD}';`;
const r = spawnSync(
  '/usr/local/mysql/bin/mysql',
  ['--no-defaults', '--socket=/private/tmp/cinestar-mysql.sock', '-u', 'root'],
  {
    input: sql,
    encoding: 'utf8',
    env: { ...process.env, ...(fs.existsSync(marker) ? { MYSQL_PWD: env.DB_ROOT_PASSWORD } : {}) },
  },
);
if (r.status !== 0) {
  console.error(
    'Không thể cấu hình MySQL. Kiểm tra kết nối và cấu hình trong .env; không in lỗi SQL có thể chứa bí mật.',
  );
  process.exit(1);
}
fs.writeFileSync(marker, 'configured\n');
console.log('MySQL CineStar đã cấu hình trên 127.0.0.1:3308.');
