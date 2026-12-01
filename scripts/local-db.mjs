import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
if (process.platform !== 'darwin') {
  console.error(
    'db:local là tiện ích MySQL native cho macOS. Windows dùng Docker Compose theo docs/WINDOWS.md.',
  );
  process.exit(1);
}
const root = process.cwd();
if (!fs.existsSync('.runtime/mysql/auto.cnf')) {
  console.error(
    'Khởi tạo MySQL bằng hướng dẫn docs/INSTALLATION.md hoặc dùng docker compose up -d db.',
  );
  process.exit(1);
}
const child = spawn(
  '/usr/local/mysql/bin/mysqld',
  [
    '--no-defaults',
    `--datadir=${path.join(root, '.runtime/mysql')}`,
    '--bind-address=127.0.0.1',
    '--port=3308',
    '--socket=/private/tmp/cinestar-mysql.sock',
    `--pid-file=${path.join(root, '.runtime/mysql.pid')}`,
    `--log-error=${path.join(root, '.runtime/mysql.log')}`,
    '--mysqlx=0',
  ],
  { stdio: 'inherit' },
);
child.on('exit', (code) => process.exit(code || 0));
