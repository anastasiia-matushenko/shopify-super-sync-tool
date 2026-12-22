import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const template = await readFile(
  new URL('../.env.example', import.meta.url),
  'utf8',
);
const config = template
  .replace(
    'ADMIN_PASSWORD=',
    `ADMIN_PASSWORD=${randomBytes(24).toString('base64url')}`,
  )
  .replace(
    'CREDENTIALS_ENCRYPTION_KEY=',
    `CREDENTIALS_ENCRYPTION_KEY=${randomBytes(32).toString('base64url')}`,
  );
try {
  await writeFile(new URL('../.env.local', import.meta.url), config, {
    flag: 'wx',
    mode: 0o600,
  });
  console.log(
    'Created .env.local. Read ADMIN_PASSWORD from that file when signing in.',
  );
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
    throw error;
  }

  console.log('.env.local already exists. Review it against .env.example.');
}
