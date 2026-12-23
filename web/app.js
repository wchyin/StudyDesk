import { api, publicData } from './api.js';
import { titles, template, promptFor } from './templates.js';
import { readHTML } from './reader.js';

const $ = (id) => document.getElementById(id);
const page = $('page'),
  nav = $('nav'),
  modal = $('modal');
const guest = new URLSearchParams(location.search).has('share');
const day = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
const details = (e) =>
  [e.date, [e.start, e.end].filter(Boolean).join('–'), e.room].filter(Boolean).join(' · ');
let data;
function el(tag, text = '', cls = '', id = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  if (id) node.id = id;
  return node;
}
function row(...items) {
  const out = el('div', '', 'row');
  out.append(...items);
  return out;
}
function btn(text, action, cls = 'mini', id = '') {
  const b = el('button', text, cls, id);
  b.type = 'button';
  b.onclick = async () => {
    try {
      await action();
    } catch (e) {
      alert(e.message);
    }
  };
  return b;
}
function link(text, path) {
  const a = el('a', text);
  a.href = path;
  return a;
}
function popup(title, wide = false) {
  modal.onclose = null;
  modal.oncancel = null;
  modal.className = wide ? 'wide' : '';
  const exit = btn('×', () => modal.requestClose());
  exit.ariaLabel = '关闭';
  const body = el('div');
  modal.replaceChildren(row(el('h2', title), exit), body);
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  return body;
}
function clock() {
  const now = new Date(),
    hour = now.getHours();
  $('date').textContent = now.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  $('clock').textContent = now.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  $('greeting').textContent = guest
    ? '课程公告'
    : hour < 5
      ? '夜深了'
      : hour < 12
        ? '早安'
        : hour < 18
          ? '下午好'
          : '晚上好';
}
clock();
setInterval(clock, 15000);
async function refresh() {
  data = guest ? await publicData() : await api('load');
  render();
}
function login() {
  $('summary').textContent = '登录后查看今天的学习安排。';
  nav.replaceChildren(link('公开课程', '/?share'));
  const panel = el('article', '', '', 'auth');
  panel.innerHTML =
    '<h2>个人登录</h2><form><label>工作台密码<input type="password" required autocomplete="current-password"></label><p role="alert" class="error"></p><button class="btn">进入工作台</button></form>';
  page.replaceChildren(panel);
  panel.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('login', { password: panel.querySelector('input').value });
      await refresh();
    } catch (err) {
      panel.querySelector('p').textContent = err.message;
    }
  };
}
const labels = {
  courses: '课程',
  tasks: '待办',
  exams: '考试',
  daily: '每日一语',
  notes: '笔记',
  resources: '资料',
};
async function edit(table, item = {}, course = '') {
  if (table === 'resources' && item.id) item = await api('read', { id: item.id });
  const body = popup(
    (item.id ? '编辑' : '添加') + labels[table],
    ['resources', 'notes'].includes(table),
  );
  const form = el('form'),
    inputs = {},
    error = el('p', '', 'error');
  body.append(form);
  function field(key, label, type = 'text', value = '', required = false) {
    const wrap = el('label', label, type === 'checkbox' ? 'toggleField' : '');
    const input = (inputs[key] = el(type === 'select' || type === 'textarea' ? type : 'input'));
    if (input.tagName === 'INPUT') input.type = type;
    input.name = key;
    input.required = required;
    input.maxLength =
      key === 'content'
        ? table === 'daily'
          ? 200
          : table === 'notes'
            ? 50000
            : 500000
        : key === 'note'
          ? 200
          : 100;
    if (type === 'textarea') input.rows = table === 'daily' ? 3 : 12;
    if (type === 'checkbox') {
      input.checked = !!item[key];
      wrap.prepend(input);
    } else {
      input.value = item[key] ?? value;
      wrap.append(input);
    }
    form.append(wrap);
    return input;
  }
  if (table !== 'daily') field('name', labels[table] + '名称', 'text', '', true);
  if (['tasks', 'exams', 'resources', 'notes'].includes(table)) {
    const c = field('course', '所属课程', 'select', '', table !== 'tasks');
    if (table === 'tasks') c.add(new Option('通用', ''));
    for (const v of data.courses) c.add(new Option(v.name, v.id));
    c.value = item.course || course || '';
    if (item.id && table !== 'tasks') c.disabled = true;
  }
  if (['exams', 'tasks'].includes(table)) {
    field(
      'date',
      table === 'tasks' ? '日期（留空为待安排）' : '考试日期',
      'date',
      day(),
      table === 'exams',
    );
    const start = field('start', '开始时间', 'time'),
      end = field('end', '结束时间', 'time');
    form.append(row(start.parentNode, end.parentNode));
    if (table === 'tasks') {
      field('note', '备注');
      field('done', '已完成', 'checkbox');
    } else field('room', '考试地点');
  }
  if (['notes', 'daily'].includes(table)) field('content', '正文', 'textarea', '', true);
  if (table === 'resources') {
    const kind = field('kind', '资料类型', 'select');
    for (const [k, v] of Object.entries(titles)) kind.add(new Option(v, k));
    kind.value = item.kind || 'html';
    kind.disabled = !!item.id;
    const content = field(
      'content',
      '内容 · 可直接粘贴或从文件导入',
      'textarea',
      template(kind.value),
      true,
    );
    content.className = 'code';
    content.spellcheck = false;
    let prev = kind.value;
    kind.onchange = () => {
      if (
        content.value &&
        content.value !== template(prev) &&
        !confirm('切换类型将替换当前内容，继续？')
      ) {
        kind.value = prev;
        return;
      }
      prev = kind.value;
      content.value = template(prev);
    };
    const file = el('input');
    file.type = 'file';
    file.accept = '.html,.htm,.json,.txt';
    file.hidden = true;
    file.onchange = async () => {
      if (file.files[0]) content.value = await file.files[0].text();
    };
    form.append(
      file,
      row(
        btn('导入文件', () => file.click()),
        btn('复制 AI 提示词', async () => {
          await navigator.clipboard.writeText(promptFor(kind.value));
          alert('已复制，粘贴给 AI 后补充课程主题即可。');
        }),
        btn('载入示例', () => {
          if (confirm('替换为示例内容？')) content.value = template(kind.value);
        }),
      ),
    );
    form.append(el('small', '讲义支持基础 HTML。练习和模拟卷使用 JSON，答案序号从 0 开始。'));
  }
  if (table === 'courses') {
    field('shared', '公开课程名称（考试与资料需分别勾选）', 'checkbox');
    if (item.shared) form.append(el('small', '取消公开会同时清除本课程所有考试和资料的公开设置。'));
  }
  if (['exams', 'resources'].includes(table)) {
    const share = field(
      'shared',
      table === 'exams' ? '公开考试名称、日期和时间' : '公开整份资料（题库含答案）',
      'checkbox',
    );
    const room = table === 'exams' ? field('showRoom', '同时公开考场地点', 'checkbox') : null;
    const hint = el('small', '当前课程私有。请先在课程设置中公开课程名称。');
    form.append(hint);
    function visibility() {
      share.disabled = !data.courses.find((c) => c.id === inputs.course.value)?.shared;
      if (share.disabled) share.checked = false;
      hint.hidden = !share.disabled;
      if (room) {
        room.disabled = !share.checked;
        if (room.disabled) room.checked = false;
      }
    }
    inputs.course.onchange = share.onchange = visibility;
    visibility();
  }
  const remove = btn(
    '删除',
    async () => {
      if (!confirm('确定删除？' + (table === 'resources' ? '该资料的成绩也将删除。' : ''))) return;
      try {
        await api('delete', { table, row: { id: item.id, rev: item.rev } });
        modal.close();
        await refresh();
      } catch (e) {
        error.textContent = e.message;
      }
    },
    'danger',
  );
  remove.hidden = !item.id;
  const save = el('button', '保存', 'btn');
  save.type = 'submit';
  form.append(error, row(remove, save));
  form.onsubmit = async (e) => {
    e.preventDefault();
    save.disabled = true;
    const record = { id: item.id || (table === 'daily' ? day() : crypto.randomUUID()), rev: item.rev };
    for (const [key, input] of Object.entries(inputs))
      record[key] = input.type === 'checkbox' ? input.checked : input.value;
    try {
      await api('save', { table, row: record });
      modal.close();
      await refresh();
    } catch (err) {
      if (modal.open) error.textContent = err.message;
      else alert(err.message);
    } finally {
      save.disabled = false;
    }
  };
  form.querySelector('input:not([type=checkbox]),textarea')?.focus();
}
function journal() {
  const card = el('article', '', '', 'daily'),
    entry = data.daily.find((x) => x.id === day());
  const acts = el('div', '', '', 'dailyActions');
  acts.append(
    btn('查看历史', () => {
      const body = popup('每日一语 · 历史');
      body.id = 'entries';
      if (!data.daily.length) body.append(el('p', '还没有记录。', 'empty'));
      for (const d of [...data.daily].sort((a, b) => b.id.localeCompare(a.id))) {
        const line = el('div');
        line.append(el('small', d.id), el('p', d.content));
        body.append(line);
      }
    }),
    btn(entry ? '修改' : '写一句', () => edit('daily', entry)),
  );
  card.append(
    row(el('h2', '每日一语'), acts),
    el('p', entry?.content || '给今天的自己留一句鼓励。', '', 'dailyText'),
  );
  return card;
}
function taskList() {
  const box = el('article', '', '', 'tasks'),
    list = el('div', '', '', 'list');
  const visible = data.tasks
    .filter((t) => !t.date || t.date === day() || (!t.done && t.date < day()))
    .sort(
      (a, b) =>
        a.done - b.done ||
        (a.date || 'z').localeCompare(b.date || 'z') ||
        a.start.localeCompare(b.start),
    );
  const done = visible.filter((t) => t.done).length;
  const bar = el('progress');
  bar.max = visible.length || 1;
  bar.value = done;
  box.append(
    row(
      el('h2', '今日待办'),
      btn('＋ 添加', () => edit('tasks'), 'btn'),
    ),
    el('small', '已完成 ' + done + ' / ' + visible.length + ' 项'),
    bar,
    list,
  );
  if (!visible.length) list.append(el('div', '今天还没有安排，先列出要复习的内容吧。', 'empty'));
  for (const t of visible) {
    const line = el('div', '', 'line'),
      check = el('input'),
      chips = el('div', '', 'lineChips');
    check.type = 'checkbox';
    check.checked = !!t.done;
    check.ariaLabel = '完成 ' + t.name;
    check.onchange = async () => {
      check.disabled = true;
      try {
        await api('save', { table: 'tasks', row: { ...t, done: check.checked } });
        await refresh();
      } catch (e) {
        check.checked = !!t.done;
        check.disabled = false;
        alert(e.message);
      }
    };
    if (t.start) chips.append(el('span', [t.start, t.end].filter(Boolean).join('–'), 'timeChip'));
    chips.append(
      el(
        'small',
        !t.date
          ? '待安排'
          : t.date < day()
            ? '已逾期'
            : data.courses.find((c) => c.id === t.course)?.name || '通用',
      ),
    );
    line.append(
      check,
      btn(t.name, () => edit('tasks', t), ''),
      chips,
    );
    list.append(line);
  }
  return box;
}
async function openLesson(item) {
  const r = guest ? await publicData(item.id) : await api('read', { id: item.id });
  const body = popup(r.name, true);
  readHTML(body, r.content);
}
function fileGuide(c) {
  const body = popup('本地课程资料');
  const first = data.resources.find((r) => r.path && r.course === c.id);
  const folder = first ? first.path.replace(/[^/\\]+$/, '') : 'courses/' + c.id + '/';
  const spec = JSON.stringify(
    {
      id: c.id,
      name: c.name,
      files: [{ id: 'intro', kind: 'html', file: 'intro.html', name: '第一讲' }],
    },
    null,
    2,
  );
  body.append(
    el(
      'p',
      '在项目中编辑 ' + folder + 'course.json 并将资料放在同一目录。已有清单请追加条目。',
      'question',
    ),
    el('pre', spec, 'explain'),
    el(
      'p',
      '单机版刷新即可。Cloudflare 请先执行 npm run check:content，检查无误后执行 npm run deploy。',
      'stack',
    ),
  );
  for (const [kind, label] of Object.entries(titles)) {
    body.append(
      btn('复制' + label + '的 AI 提示词', async () => {
        await navigator.clipboard.writeText(promptFor(kind));
        alert('已复制');
      }),
    );
  }
}
function fileSettings(c, r) {
  const body = popup('本地资料设置');
  body.append(
    el('p', r.name, 'question'),
    el('code', r.path, 'explain'),
    el('p', '请在本地修改源文件。公开后，整份文件和后续更新都会对外可见，包括答案和解析。', 'stack'),
  );
  if (!c.shared) {
    body.append(el('small', '请先在课程设置中公开课名。'));
    return;
  }
  body.append(
    btn(
      r.shared ? '撤回公开' : '公开这份资料',
      async () => {
        await api('shareFile', { id: r.id, rev: r.rev, shared: !r.shared });
        modal.close();
        await refresh();
      },
      'btn',
    ),
  );
}
function shelves() {
  const list = el('div', '', '', 'materials');
  const opened = new Map([...document.querySelectorAll('.shelf')].map((x) => [x.dataset.id, x.open]));
  for (const c of data.courses) {
    const shelf = el('details', '', 'shelf'),
      head = el('summary'),
      inner = el('div', '', 'shelfBody');
    const res = data.resources.filter((r) => r.course === c.id),
      notes = guest ? [] : data.notes.filter((n) => n.course === c.id);
    shelf.dataset.id = c.id;
    shelf.open = opened.get(c.id) ?? true;
    const info = el('div');
    info.append(
      el('b', c.name),
      el('small', res.length + ' 份资料' + (guest ? '' : ' · ' + notes.length + ' 篇笔记')),
    );
    head.append(el('span', c.name[0], 'courseIcon'), info);
    if (!guest) head.append(el('span', c.shared ? '已公开课名' : '仅自己', 'pill'));
    for (const r of res) {
      const line = el('div', '', 'line');
      line.append(
        r.kind === 'html'
          ? btn(r.name, () => openLesson(r), '')
          : link(r.name, '/quiz.html?id=' + encodeURIComponent(r.id) + (guest ? '&share' : '')),
        el('small', titles[r.kind] + (!guest && r.shared ? ' · 公开' : ''), 'badge'),
      );
      if (!guest) {
        const score = data.scores.find((s) => s.resource === r.id);
        if (score) line.append(el('small', '最近 ' + score.points + '/' + score.total));
        line.append(
          r.path ? btn('本地文件', () => fileSettings(c, r)) : btn('编辑', () => edit('resources', r)),
        );
      }
      inner.append(line);
    }
    for (const n of notes) {
      const line = el('div', '', 'line');
      line.append(
        btn(n.name, () => edit('notes', n), ''),
        el('small', '私人笔记'),
      );
      inner.append(line);
    }
    if (!guest) {
      const actions = el('div', '', 'privateRow');
      actions.append(
        btn('本地资料', () => fileGuide(c), 'softBtn'),
        ...(data.databaseMaterials
          ? [btn('＋ 在线资料', () => edit('resources', {}, c.id), 'softBtn')]
          : []),
        btn('＋ 写笔记', () => edit('notes', {}, c.id)),
        btn('＋ 考试', () => edit('exams', {}, c.id)),
        btn('课程设置', () => edit('courses', c)),
      );
      inner.append(actions);
    } else if (!res.length) inner.append(el('small', '暂无公开资料'));
    shelf.append(head, inner);
    list.append(shelf);
  }
  if (!data.courses.length)
    list.append(
      el('p', guest ? '暂未公开课程。' : '添加第一门课程后，就可以导入讲义、练习题和模拟卷。', 'muted'),
    );
  return list;
}
function render() {
  const exams = [...data.exams].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const course = (e) => data.courses.find((c) => c.id === e.course)?.name || '';
  const next = exams.find((e) => e.date >= day());
  const delta = (e) => Math.round((Date.parse(e.date) - Date.parse(day())) / 86400000);
  $('summary').textContent = next
    ? delta(next)
      ? '距离「' + course(next) + ' · ' + next.name + '」还有 ' + delta(next) + ' 天'
      : '今天考试 · ' + course(next) + ' ' + next.name
    : guest
      ? '查看公开的考试安排与学习资料。'
      : '按课程整理资料，安排今天的学习。';
  nav.replaceChildren();
  const grid = el('div', '', 'grid');
  const examsBox = el('article', '', '', 'exams'),
    lines = el('div', '', '', 'courses');
  if (guest) {
    nav.append(link('个人登录', '/'));
    grid.style.gridTemplateColumns = '1fr';
    page.replaceChildren();
  } else {
    nav.append(
      link('日程日历', '/calendar.html'),
      link('课程资料', '#materials'),
      link('公开页 ↗', '/?share'),
      btn(
        '退出',
        async () => {
          await api('logout');
          new BroadcastChannel('desk').postMessage('logout');
          location.replace('/');
        },
        'signed',
        'account',
      ),
    );
    const sync = row(
      el('small', '个人工作台 · 在线保存', '', 'syncState'),
      btn('刷新', refresh, '', 'refresh'),
    );
    sync.id = 'syncPanel';
    if (data.courses.some((c) => c.shared))
      sync.append(
        btn('撤回全部公开', async () => {
          if (confirm('撤回所有已公开课程、考试和资料？')) {
            await api('revoke');
            await refresh();
          }
        }),
      );
    page.replaceChildren(sync, journal());
    grid.append(taskList());
  }
  const title = row(el('h2', '考试安排'));
  if (!guest && data.courses.length)
    title.append(btn('＋ 添加考试', () => edit('exams', {}, data.courses[0].id), 'softBtn'));
  examsBox.append(title, lines);
  if (!exams.length) lines.append(el('div', '暂无考试安排。', 'empty'));
  for (const e of exams) {
    const line = el('div', '', 'line'),
      text = course(e) + ' · ' + e.name;
    const b = guest ? el('div', text, 'exam') : btn(text, () => edit('exams', e), 'exam');
    b.append(
      el(
        'div',
        details(e) + (!guest && e.shared ? (e.showRoom ? ' · 已公开含地点' : ' · 已公开时间') : ''),
        'examInfo',
      ),
    );
    const n = delta(e);
    line.append(
      el('i', course(e)[0]),
      b,
      el(
        'small',
        n < 0 ? '已结束' : n === 0 ? '今天' : '剩 ' + n + ' 天',
        'badge' + (n >= 0 && n <= 3 ? ' urgent' : ''),
      ),
    );
    lines.append(line);
  }
  grid.append(examsBox);
  const library = row(el('h2', guest ? '课程资料' : '课程资料与笔记'));
  if (!guest) library.append(btn('＋ 添加课程', () => edit('courses'), 'btn'));
  const list = shelves();
  page.append(grid, library, list);
}
new BroadcastChannel('desk').onmessage = (e) => {
  if (!guest && e.data === 'logout') location.replace('/');
};
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
refresh().catch((e) => {
  if (e.status === 401) login();
  else page.append(el('p', e.message, 'error'));
});
