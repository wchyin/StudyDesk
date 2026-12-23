import { mkdirSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, createCipheriv } from 'node:crypto';
import { scan, readFileItem } from './files.js';

const library = scan();
const out = 'web/course-data';
const check = process.argv.includes('--check');
const current = new Set();
if (!check) mkdirSync(out, { recursive: true });
for (const item of Object.values(library.files)) {
  const content = readFileItem(item);
  if (check) continue;
  // Pages static assets are publicly addressable. Ship only ciphertext there.
  // Each key is kept in the server-only Functions bundle.
  const key = randomBytes(32),
    iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(content, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  const asset = randomBytes(16).toString('hex') + '.bin';
  writeFileSync(join(out, asset), data);
  current.add(asset);
  Object.assign(item, { asset, key: key.toString('base64'), iv: iv.toString('base64') });
}
if (!check) {
  writeFileSync('server/generated.js', 'export default ' + JSON.stringify(library) + ';\n', {
    mode: 0o600,
  });
  for (const name of readdirSync(out)) {
    if (/^[0-9a-f]{32}\.bin$/.test(name) && !current.has(name)) unlinkSync(join(out, name));
  }
}
console.log(
  (check ? '已校验' : '已构建') +
    ' ' +
    library.courses.length +
    ' 门课程，' +
    Object.keys(library.files).length +
    ' 份资料。',
);
