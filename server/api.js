import { parseQuiz, grade } from '../web/quiz-model.js';

const fields = {
  courses: ['name', 'shared'],
  exams: ['course', 'name', 'date', 'start', 'end', 'room', 'shared', 'showRoom'],
  tasks: ['course', 'name', 'date', 'start', 'end', 'note', 'done'],
  notes: ['course', 'name', 'content'],
  daily: ['content'],
  resources: ['course', 'name', 'kind', 'content', 'shared'],
};
const fail = (message, status = 400) => {
  throw Object.assign(Error(message), { status });
};
const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } });
const enc = new TextEncoder();
async function digest(s) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return Array.from(new Uint8Array(raw), (b) => b.toString(16).padStart(2, '0')).join('');
}
const all = async (db, sql, ...args) =>
  (
    await db
      .prepare(sql)
      .bind(...args)
      .all()
  ).results;
const one = async (db, sql, ...args) => (await all(db, sql, ...args))[0];
const run = async (db, sql, ...args) =>
  (
    await db
      .prepare(sql)
      .bind(...args)
      .run()
  ).meta.changes;
const dateOK = (d) =>
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d;
const idOK = (id) => typeof id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(id);

function visibleFiles(rows, library, guest) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const files = Object.values(library.files).flatMap((item) => {
    const row = byId.get(item.id);
    if (!row || item.course !== row.course) return [];
    return [{ ...row, name: item.name, kind: item.kind, ...(guest ? {} : { path: item.path }) }];
  });
  return library.database ? files.concat(rows.filter((row) => !row.id.startsWith('f-'))) : files;
}
async function catalog(db, guest, library) {
  // Public SQL deliberately has no access to any personal collection.
  if (guest) {
    const courses = await all(db, 'SELECT id,name FROM courses WHERE shared=1');
    if (!courses.length) return { courses, exams: [], resources: [] };
    const exams = await all(
      db,
      "SELECT e.course,e.name,e.date,e.start,e.end,CASE WHEN e.showRoom=1 THEN e.room ELSE '' END AS room FROM exams e JOIN courses c ON c.id=e.course WHERE e.shared=1 AND c.shared=1 ORDER BY e.date,e.start",
    );
    const resources = await all(
      db,
      'SELECT r.id,r.course,r.name,r.kind FROM resources r JOIN courses c ON c.id=r.course WHERE r.shared=1 AND c.shared=1',
    );
    return { courses, exams, resources: visibleFiles(resources, library, true) };
  }
  const data = {};
  for (const table of Object.keys(fields)) {
    const cols = table === 'resources' ? 'id,course,name,kind,shared,rev' : '*';
    data[table] = await all(db, 'SELECT ' + cols + ' FROM ' + table);
  }
  data.databaseMaterials = library.database;
  // Only create missing metadata. Private course files are never inserted into SQL.
  for (const course of library.courses) {
    let saved = data.courses.find((c) => c.id === course.id);
    if (!saved) {
      await run(db, 'INSERT OR IGNORE INTO courses(id,name) VALUES(?,?)', course.id, course.name);
      saved = await one(db, 'SELECT * FROM courses WHERE id=?', course.id);
      data.courses.push(saved);
    }
    saved.local = true;
    saved.manifest = course.manifest;
  }
  const existing = new Set(data.resources.map((r) => r.id));
  const missing = Object.values(library.files).filter((item) => !existing.has(item.id));
  for (let i = 0; i < missing.length; i += 20) {
    const part = missing.slice(i, i + 20);
    await run(
      db,
      'INSERT OR IGNORE INTO resources(id,course,name,kind,content) VALUES ' +
        part.map(() => "(?,?,?,?,'')").join(','),
      ...part.flatMap((item) => [item.id, item.course, item.name, item.kind]),
    );
    data.resources.push(...part.map(({ id, course }) => ({ id, course, shared: 0, rev: 1 })));
  }
  data.resources = visibleFiles(data.resources, library, false);
  data.scores = await all(
    db,
    'SELECT resource,created,points,total FROM scores ORDER BY created DESC LIMIT 100',
  );
  return data;
}
async function material(db, id, guest, library) {
  if (!idOK(id)) fail('资料不存在', 404);
  const r = await one(
    db,
    guest
      ? 'SELECT r.id,r.name,r.kind,r.content FROM resources r JOIN courses c ON c.id=r.course WHERE r.id=? AND c.shared=1 AND r.shared=1'
      : 'SELECT * FROM resources WHERE id=?',
    id,
  );
  if (!r) fail('资料不存在', 404);
  if (!id.startsWith('f-')) return library.database ? r : fail('资料不存在', 404);
  const item = library.files[id];
  if (!item) fail('资料不存在', 404);
  const content = await library.read(item);
  return {
    id,
    name: item.name,
    kind: item.kind,
    content,
    ...(guest ? {} : { rev: await digest(content) }),
  };
}

async function mutate(db, { table, row, action }) {
  if (!Object.hasOwn(fields, table) || !idOK(row?.id)) fail('记录无效');
  const { id, rev } = row;
  let changed;
  if (action === 'delete') {
    if (!Number.isInteger(rev)) fail('版本无效');
    if (
      table === 'courses' &&
      (await one(
        db,
        'SELECT 1 FROM exams WHERE course=? UNION ALL SELECT 1 FROM notes WHERE course=? UNION ALL SELECT 1 FROM tasks WHERE course=? UNION ALL SELECT 1 FROM resources WHERE course=? LIMIT 1',
        id,
        id,
        id,
        id,
      ))
    )
      fail('请先移走或删除关联的考试、任务、笔记和资料');
    changed = await run(db, 'DELETE FROM ' + table + ' WHERE id=? AND rev=?', id, rev);
  } else {
    const cols = fields[table];
    for (const col of cols) {
      if (['shared', 'showRoom', 'done'].includes(col)) {
        row[col] = Number(row[col] === true || row[col] === 1);
        continue;
      }
      const x = row[col] ?? '';
      const max =
        col === 'content'
          ? table === 'resources'
            ? 500000
            : table === 'daily'
              ? 200
              : 50000
          : col === 'note'
            ? 200
            : 100;
      if (typeof x !== 'string' || x.length > max) fail('字段超长或格式错误');
      row[col] = x.trim();
      if (['name', 'content'].includes(col) && !row[col]) fail('名称或正文不能为空');
    }
    if (cols.includes('course')) {
      if (table === 'tasks' && !row.course) row.course = null;
      else {
        const c = await one(db, 'SELECT shared FROM courses WHERE id=?', row.course);
        if (!c) fail('请选择课程');
        if (row.shared && !c.shared) fail('请先公开课程名称');
      }
    }
    if (table === 'daily' && !dateOK(id)) fail('日期无效');
    if (table === 'tasks' || table === 'exams') {
      if ((table === 'exams' || row.date || row.start || row.end) && !dateOK(row.date))
        fail('请填写日期');
      if (
        [row.start, row.end].some((t) => t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
        (row.end && (!row.start || row.end <= row.start))
      )
        fail('请检查起止时间');
      if (!row.shared) row.showRoom = 0;
    }
    if (table === 'resources') {
      if (!['html', 'practice', 'mock'].includes(row.kind)) fail('资料类型无效');
      if (row.kind !== 'html')
        try {
          parseQuiz(row.content, row.kind);
        } catch (e) {
          fail(e.message);
        }
    }
    const params = cols.map((k) => row[k]);
    if (rev == null)
      changed = await run(
        db,
        'INSERT OR IGNORE INTO ' +
          table +
          ' (id,' +
          cols.join(',') +
          ') VALUES (?' +
          ',?'.repeat(cols.length) +
          ')',
        id,
        ...params,
      );
    else if (Number.isInteger(rev))
      changed = await run(
        db,
        'UPDATE ' +
          table +
          ' SET ' +
          cols.map((k) => k + '=?').join(',') +
          ',rev=rev+1 WHERE id=? AND rev=?',
        ...params,
        id,
        rev,
      );
  }
  if (!changed) fail('内容已变化，请保留草稿并刷新后重试', 409);
}
async function login(db, body, client, password, cookie) {
  const now = Date.now(),
    bucket = Math.floor(now / 900000),
    ip = await digest(client);
  const count = await one(db, 'SELECT failures FROM attempts WHERE client=? AND bucket=?', ip, bucket);
  if (count?.failures >= 6) fail('尝试过多，请稍后再试', 429);
  if (typeof body.password !== 'string' || (await digest(body.password)) !== (await digest(password))) {
    await run(
      db,
      'INSERT INTO attempts VALUES (?,?,1) ON CONFLICT(client) DO UPDATE SET failures=CASE WHEN bucket=excluded.bucket THEN failures+1 ELSE 1 END,bucket=excluded.bucket',
      ip,
      bucket,
    );
    fail('密码错误', 401);
  }
  const token = crypto.randomUUID() + crypto.randomUUID();
  await run(db, 'DELETE FROM sessions WHERE expires<=?', now);
  await run(db, 'DELETE FROM attempts WHERE bucket<>? OR client=?', bucket, ip);
  await run(db, 'INSERT INTO sessions VALUES (?,?)', await digest(password + token), now + 604800000);
  return json({ ok: true }, 200, cookie(token));
}
export async function handle(
  req,
  db,
  password,
  client,
  library = { courses: [], files: {}, database: true },
) {
  try {
    const url = new URL(req.url);
    if (!db || typeof password !== 'string' || password.length < 16)
      fail('请配置数据库和至少 16 位的 DESK_PASSWORD', 503);
    if (url.pathname === '/api/public' && req.method === 'GET') {
      const id = url.searchParams.get('id');
      return json(id ? await material(db, id, true, library) : await catalog(db, true, library));
    }
    if (url.pathname !== '/api/desk' || req.method !== 'POST') fail('页面不存在', 404);
    if (
      req.headers.get('origin') !== url.origin ||
      req.headers.get('content-type') !== 'application/json'
    )
      fail('请求来源无效', 403);
    if (Number(req.headers.get('content-length')) > 1800000) fail('内容过大', 413);
    const body = await req.json().catch(() => null);
    if (!body) fail('请求错误');
    const cookie = (token) => ({
      'Set-Cookie':
        'desk=' +
        token +
        '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
        (token ? 604800 : 0) +
        (url.protocol === 'https:' ? '; Secure' : ''),
    });
    if (body.action === 'login') return await login(db, body, client, password, cookie);
    const token = req.headers.get('cookie')?.match(/(?:^|;\s*)desk=([^;]+)/)?.[1];
    if (!token) fail('请登录', 401);
    const hash = await digest(password + token);
    if (body.action === 'logout') {
      await run(db, 'DELETE FROM sessions WHERE token=?', hash);
      return json({}, 200, cookie(''));
    }
    if (!(await one(db, 'SELECT 1 FROM sessions WHERE token=? AND expires>?', hash, Date.now())))
      fail('登录已过期', 401);
    switch (body.action) {
      case 'load':
        return json(await catalog(db, false, library));
      case 'read':
        return json(await material(db, body.id, false, library));
      case 'shareFile': {
        const item = library.files[body.id];
        if (!idOK(body.id) || !Object.hasOwn(library.files, body.id) || !Number.isInteger(body.rev))
          fail('资料无效');
        const changed = await run(
          db,
          'UPDATE resources SET shared=?, rev=rev+1 WHERE id=? AND rev=? AND course=? AND EXISTS(SELECT 1 FROM courses WHERE id=? AND shared=1)',
          body.shared === true ? 1 : 0,
          item.id,
          body.rev,
          item.course,
          item.course,
        );
        if (!changed) fail('请先公开课程名称并刷新页面', 409);
        break;
      }
      case 'save':
      case 'delete':
        if (body.table === 'resources' && (!library.database || String(body.row?.id).startsWith('f-')))
          fail('请在本地文件中编辑资料', 403);
        if (
          body.table === 'courses' &&
          body.action === 'delete' &&
          library.courses.some((c) => c.id === body.row?.id)
        )
          fail('请先移走对应的本地课程目录');
        await mutate(db, body);
        break;
      case 'revoke':
        await run(db, 'UPDATE courses SET shared=0,rev=rev+1 WHERE shared=1');
        break;
      case 'submit': {
        const r = await material(db, body.id, false, library);
        if (r.kind === 'html' || body.rev !== r.rev) fail('题库有更新，请重新打开', 409);
        const quiz = parseQuiz(r.content, r.kind);
        if (
          !Array.isArray(body.answers) ||
          body.answers.length !== quiz.questions.length ||
          body.answers.some((a) => !Array.isArray(a) || a.length > 8 || !a.every(Number.isInteger))
        )
          fail('作答无效');
        const ids = body.ids;
        if (
          !Array.isArray(ids) ||
          !ids.length ||
          new Set(ids).size !== ids.length ||
          ids.some((i) => !Number.isInteger(i) || !quiz.questions[i]) ||
          (r.kind === 'mock' && ids.length !== quiz.questions.length)
        )
          fail('选题无效');
        const { points, total } = grade(
          ids.map((i) => quiz.questions[i]),
          ids.map((i) => body.answers[i]),
        );
        await run(
          db,
          'INSERT INTO scores VALUES (?,?,?,?,?,?)',
          crypto.randomUUID(),
          r.id,
          Date.now(),
          points,
          total,
          JSON.stringify({ ids, answers: body.answers }),
        );
        break;
      }
      default:
        fail('操作无效');
    }
    return json({ ok: true });
  } catch (e) {
    if (!e.status) console.error('Database or service error', e.message);
    return json({ error: e.status ? e.message : '服务暂不可用，请检查数据库' }, e.status || 500);
  }
}
