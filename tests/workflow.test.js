import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuiz, grade } from '../web/quiz-model.js';
import { splitMath, hasMath } from '../web/math.js';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import { handle } from '../server/api.js';
import { scan, readFileItem } from '../server/files.js';

const sample = (kind) => readFileSync('examples/discrete/' + kind + '.json', 'utf8');

test('practice and mock use one schema, including multi-select', () => {
  for (const type of ['mock', 'practice']) {
    const { questions } = parseQuiz(sample(type), type);
    assert.deepEqual(grade(questions, [[1], [1, 0], []]), { points: 10, total: 15 });
    assert.throws(() => parseQuiz('{}', type));
  }
});
test('math delimiter parsing handles inline, display, escapes, and prices', () => {
  assert.deepEqual(splitMath('集合 $A \\cap B$ 与 $$\\sum_{i=1}^n i$$'), [
    { type: 'text', value: '集合 ' },
    { type: 'math', value: 'A \\cap B', display: false },
    { type: 'text', value: ' 与 ' },
    { type: 'math', value: '\\sum_{i=1}^n i', display: true },
  ]);
  assert.deepEqual(splitMath('行内 \\(x^2\\) 与块级 \\[\\frac{1}{2}\\]'), [
    { type: 'text', value: '行内 ' },
    { type: 'math', value: 'x^2', display: false },
    { type: 'text', value: ' 与块级 ' },
    { type: 'math', value: '\\frac{1}{2}', display: true },
  ]);
  assert.deepEqual(splitMath('价格 \\$100，求解 $x > 0$'), [
    { type: 'text', value: '价格 $100，求解 ' },
    { type: 'math', value: 'x > 0', display: false },
  ]);
  assert.deepEqual(splitMath('从 $100 到 $200，求 $x$'), [
    { type: 'text', value: '从 $100 到 $200，求 ' },
    { type: 'math', value: 'x', display: false },
  ]);
  assert.equal(hasMath('预算 $100 到 $200'), false);
  assert.equal(hasMath('纯文本 $ a + b $ 与 \\$50'), false);
  assert.equal(hasMath('未闭合 $$x + 1'), false);
  assert.equal(hasMath('含公式 $\\alpha + \\beta$'), true);
  assert.ok(existsSync('web/vendor/katex/katex.min.js'));
  assert.ok(existsSync('web/vendor/katex/katex.min.css'));
  assert.ok(existsSync('web/vendor/katex/fonts/KaTeX_Main-Regular.woff2'));
});
test('private records, sharing grants, grading and revocation', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync('migrations/0001_init.sql', 'utf8'));
  const db = {
    prepare(query) {
      const st = sql.prepare(query);
      return {
        bind: (...a) => ({
          all: () => ({ results: st.all(...a) }),
          run: () => ({ meta: st.run(...a) }),
        }),
      };
    },
  };
  const origin = 'http://localhost',
    password = crypto.randomUUID();
  let cookie = '',
    library;
  async function request(path, body, status = 200) {
    const req = new Request(origin + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin, cookie, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const res = await handle(req, db, password, 'local', library);
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    const data = await res.json();
    assert.equal(res.status, status, JSON.stringify(data));
    return data;
  }
  const post = (action, payload = {}, status) => request('desk', { action, ...payload }, status);
  const save = (table, row, status) => post('save', { table, row }, status);
  await post('load', {}, 401);
  await post('login', { password });
  await save('courses', { id: 'c', name: '示例', shared: true });
  await save('courses', { id: 'x', name: 'PRIVATE' });
  await save('tasks', { id: 't', name: 'PRIVATE', course: 'c' });
  await save('daily', { id: '2026-01-02', content: 'PRIVATE' });
  await save('notes', { id: 'n', name: 'PRIVATE', course: 'c', content: 'PRIVATE' });
  await save('exams', {
    id: 'e',
    name: '期末',
    date: '2026-12-29',
    course: 'c',
    room: 'PRIVATE',
    shared: true,
  });
  const item = {
    id: 'r',
    course: 'c',
    name: '练习',
    kind: 'practice',
    content: sample('practice'),
    shared: true,
  };
  await save('resources', item);
  await save('resources', { ...item, id: 'p', shared: false, name: 'PRIVATE' });
  await save('resources', { ...item, id: 'v', course: 'x' }, 400);
  await save('resources', { ...item, rev: 4 }, 409);
  const publicPage = await request('public');
  assert.equal(publicPage.courses.length, 1);
  assert.equal(publicPage.exams.length, 1);
  assert.equal(publicPage.resources.length, 1);
  assert.ok(!JSON.stringify(publicPage).includes('PRIVATE'));
  await request('public?id=p', null, 404);
  await request('public?id=r');
  await post('submit', { id: 'r', rev: 1, ids: [1], answers: [[], [0, 1], []] });
  const { scores } = await post('load');
  assert.equal(scores[0].points, 5);
  assert.equal(scores[0].total, 5);
  await post('revoke');
  await request('public?id=r', null, 404);
  await save('courses', { id: 'c', name: '示例', shared: true, rev: 2 });
  assert.equal((await request('public')).resources.length, 0);
  library = { ...scan('examples'), read: readFileItem, database: false };
  const ownerView = await post('load');
  assert.equal(ownerView.courses.find((c) => c.id === 'discrete').manifest, library.courses[0].manifest);
  const files = ownerView.resources;
  assert.equal(files.length, 3);
  library.files = Object.fromEntries(Object.entries(library.files).reverse());
  assert.deepEqual((await post('load')).resources.map((x) => x.id), files.map((x) => x.id).reverse());
  assert.equal(
    sql.prepare("SELECT sum(length(content)) AS bytes FROM resources WHERE id LIKE 'f-%'").get().bytes,
    0,
  );
  const local = files.find((r) => r.kind === 'practice');
  await save('resources', item, 403);
  await request('public?id=' + local.id, null, 404);
  await save('courses', { id: 'discrete', rev: 1, name: '示例课', shared: true });
  await post('shareFile', { id: local.id, rev: 1, shared: true });
  assert.ok(!(await request('public')).courses.some((c) => 'manifest' in c));
  const result = await request('public?id=' + local.id);
  assert.equal(JSON.parse(result.content).questions.length, 3);
  assert.ok(!result.path);
  const quiz = await post('read', { id: local.id });
  await post('submit', { id: local.id, rev: quiz.rev, ids: [0], answers: [[1], [], []] });
  await post('revoke');
  await request('public?id=' + local.id, null, 404);
  await post('logout');
  await post('load', {}, 401);
  sql.close();
});
