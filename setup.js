#!/usr/bin/env node
/**
 * setup.js — one-shot installer for multi-service-app.
 *   node setup.js
 *   node setup.js --start
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const ROOT = __dirname;
const BACKEND = path.join(ROOT, 'backend');
const FRONTEND = path.join(ROOT, 'frontend');

const IS_WIN = process.platform === 'win32';
// Trên Windows, npm là npm.cmd — spawnSync không tự resolve nếu không dùng shell.
const NPM = IS_WIN ? 'npm.cmd' : 'npm';

const c = {
  reset: '\x1b[0m', bold: '\x1b[1m',
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m',
};
const log = (m) => console.log(m);
const step = (m) => log(`\n${c.cyan}${c.bold}▶ ${m}${c.reset}`);
const ok = (m) => log(`  ${c.green}✔${c.reset} ${m}`);
const warn = (m) => log(`  ${c.yellow}!${c.reset} ${m}`);
const err = (m) => log(`  ${c.red}✖${c.reset} ${m}`);

// 1) Environment
step('Kiểm tra môi trường');
const major = Number(process.versions.node.split('.')[0]);
if (major < 18) { err(`Cần Node.js >= 18. Bạn đang dùng ${process.version}.`); process.exit(1); }
ok(`Node.js ${process.version}`);

const npmCheck = spawnSync(NPM, ['-v'], { encoding: 'utf8', shell: true });
if (npmCheck.status !== 0 || !npmCheck.stdout) {
  err('Không tìm thấy npm trong PATH.');
  err('Trên Windows: cài Node.js từ https://nodejs.org (kèm npm), sau đó MỞ TERMINAL MỚI.');
  err('Kiểm tra thủ công: chạy  npm -v  trong PowerShell.');
  if (npmCheck.error) err(`Chi tiết: ${npmCheck.error.message}`);
  process.exit(1);
}
ok(`npm ${npmCheck.stdout.trim()}`);

// 2) .env
function generateEnv(examplePath, envPath, label) {
  if (fs.existsSync(envPath)) { warn(`${label}/.env đã tồn tại — bỏ qua.`); return; }
  if (!fs.existsSync(examplePath)) { warn(`${label}/.env.example không tồn tại — bỏ qua.`); return; }
  let content = fs.readFileSync(examplePath, 'utf8');
  content = content
    .replace(/CHANGE_ME_ACCESS_SECRET/g, crypto.randomBytes(48).toString('hex'))
    .replace(/CHANGE_ME_REFRESH_SECRET/g, crypto.randomBytes(48).toString('hex'))
    .replace(/CHANGE_ME_32_CHAR_ENCRYPTION_KEY/g, crypto.randomBytes(16).toString('hex'));
  fs.writeFileSync(envPath, content);
  ok(`Đã tạo ${label}/.env với secrets ngẫu nhiên.`);
}
step('Tạo file .env (nếu thiếu)');
generateEnv(path.join(BACKEND, '.env.example'), path.join(BACKEND, '.env'), 'backend');
generateEnv(path.join(FRONTEND, '.env.example'), path.join(FRONTEND, '.env'), 'frontend');

// 3) Install
function run(cmd, args, cwd) {
  log(`  ${c.bold}$${c.reset} (${path.relative(ROOT, cwd) || '.'}) ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: true });
  if (res.status !== 0) { err(`Lệnh thất bại: ${cmd} ${args.join(' ')}`); process.exit(res.status || 1); }
}
step('Cài đặt dependencies — backend'); run(NPM, ['install'], BACKEND); ok('Xong backend');
step('Cài đặt dependencies — frontend'); run(NPM, ['install'], FRONTEND); ok('Xong frontend');
step('Cài đặt dev-deps ở root (concurrently)'); run(NPM, ['install'], ROOT); ok('Xong root');

log(`\n${c.green}${c.bold}✔ Hoàn tất cài đặt!${c.reset}`);
log(`
Cách chạy:
  Cả hai (khuyến nghị):   npm run dev
  Chỉ backend:            npm run dev:backend
  Chỉ frontend:           npm run dev:frontend

Backend:  http://localhost:5000
Frontend: http://localhost:5173  (nếu 5173 bận, Vite có thể tự chuyển sang 5174)
Health:   http://localhost:5000/health

Yêu cầu: MongoDB đang chạy ở địa chỉ trong backend/.env (MONGODB_URI).
Docker:  docker run -d --name mongo -p 27017:27017 mongo:7
`);

if (process.argv.includes('--start')) {
  step('Khởi động backend + frontend (Ctrl+C để dừng)');
  const child = spawn(NPM, ['run', 'dev'], { cwd: ROOT, stdio: 'inherit', shell: true });
  child.on('exit', (code) => process.exit(code || 0));
}
