const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const file = path.join(__dirname, '.env');
if (fs.existsSync(file)) {
  process.loadEnvFile(file);
} else if (!process.env.JWT_SECRET && process.env.NODE_ENV !== 'production') {
  const template = fs.readFileSync(path.join(__dirname, '.env.example'), 'utf8');
  const config = template.replace('JWT_SECRET=change-me', 'JWT_SECRET=' + randomBytes(32).toString('hex'));
  fs.writeFileSync(file, config, { flag: 'wx', mode: 0o600 });
  process.loadEnvFile(file);
  console.log('Created backend/.env for local development.');
}

const secret = process.env.JWT_SECRET?.trim();
if (!secret || secret === 'change-me') {
  throw new Error('Set a private, random JWT_SECRET in backend/.env or the environment.');
}
if (process.env.AI_SUMMARY_MODE === 'gemini' && !process.env.GEMINI_API_KEY?.trim()) {
  throw new Error('Set GEMINI_API_KEY or use AI_SUMMARY_MODE=mock.');
}
if (process.env.AI_SUMMARY_MODE === 'openrouter' && !process.env.OPENROUTER_API_KEY?.trim()) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set OPENROUTER_API_KEY or use AI_SUMMARY_MODE=mock.');
  }
  console.warn('OPENROUTER_API_KEY missing. Using local demo summaries.');
  process.env.AI_SUMMARY_MODE = 'mock';
}
