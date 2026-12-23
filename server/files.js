import { existsSync, readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { parseQuiz } from '../web/quiz-model.js';
import { createHash } from 'node:crypto';

const slug = /^[a-z0-9][a-z0-9-]{0,47}$/;
const nameOK = (s) => typeof s === 'string' && s.trim() && s.length <= 100;
const readText = (path) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
export function scan(root = 'courses') {
  const courses = [],
    files = {};
  if (!existsSync(root)) return { courses, files };
  for (const dir of readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const folder = join(root, dir.name),
      manifest = join(folder, 'course.json');
    if (!existsSync(manifest)) continue;
    if (!lstatSync(manifest).isFile()) throw Error('请使用普通文件 ' + manifest);
    const spec = JSON.parse(readText(manifest));
    if (
      !nameOK(spec.name) ||
      typeof spec.id !== 'string' ||
      !slug.test(spec.id) ||
      !Array.isArray(spec.files) ||
      courses.some((c) => c.id === spec.id)
    )
      throw Error('课程配置错误或 id 重复 ' + manifest);
    courses.push({ id: spec.id, name: spec.name, manifest });
    for (const f of spec.files) {
      const id =
        'f-' +
        createHash('sha256')
          .update(JSON.stringify([spec.id, f.id]))
          .digest('hex')
          .slice(0, 32);
      if (
        files[id] ||
        typeof f.id !== 'string' ||
        !slug.test(f.id) ||
        !nameOK(f.name) ||
        !['html', 'practice', 'mock'].includes(f.kind) ||
        typeof f.file !== 'string' ||
        /[\\/:\x00]/.test(f.file) ||
        !f.file.endsWith(f.kind === 'html' ? '.html' : '.json') ||
        f.file === 'course.json'
      )
        throw Error('检查资料标识、标题、文件或类型 ' + manifest);
      const path = join(folder, f.file);
      if (!lstatSync(path).isFile()) throw Error('资料必须是普通文件 ' + path);
      files[id] = { id, sourceId: f.id, course: spec.id, name: f.name, kind: f.kind, path };
    }
  }
  return { courses, files };
}
export function readFileItem(item) {
  const content = readText(item.path);
  if (!content.trim() || Buffer.byteLength(content) > 20 * 1024 * 1024)
    throw Error('内容为空或超过 20 MiB ' + item.path);
  if (item.kind !== 'html')
    try {
      parseQuiz(content, item.kind);
    } catch (error) {
      throw Error(item.path + ' · ' + error.message);
    }
  return content;
}
export function localLibrary() {
  const library = scan();
  return { ...library, read: readFileItem, database: process.env.DATABASE_MATERIALS !== '0' };
}
