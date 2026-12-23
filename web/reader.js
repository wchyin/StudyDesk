import { parseQuiz, grade, correct } from './quiz-model.js';
import { api } from './api.js';
import {
  KATEX_CSS,
  hasMath,
  hasMathInTree,
  ensureKaTeXStyles,
  loadKaTeX,
  appendMathText,
  renderMathInTree,
} from './math.js';

export async function readHTML(root, content) {
  // Rebuild an inert document from allowed tags and text only.
  const source = document.createElement('template');
  source.innerHTML = content;
  const allowed = new Set(
    'h1 h2 h3 h4 h5 h6 p b strong i em u s mark sub sup br hr blockquote div span ol ul li pre code table thead tbody tr th td details summary dl dt dd article section'.split(
      ' ',
    ),
  );
  function copy(node, parent, depth = 0) {
    if (node.nodeType === 3) {
      parent.append(node.data);
      return;
    }
    if (depth > 80 || !allowed.has(node.localName)) return;
    const el = document.createElement(node.localName);
    for (const child of node.childNodes) copy(child, el, depth + 1);
    parent.append(el);
  }
  const doc = document.createElement('div');
  for (const child of source.content.childNodes) copy(child, doc);
  let katex = null;
  if (hasMathInTree(doc)) {
    katex = await loadKaTeX().catch(() => null);
    if (!root.isConnected) return;
  }
  const hasRenderedMath = renderMathInTree(doc, katex);
  const frame = document.createElement('iframe');
  frame.title = '阅读讲义';
  frame.className = 'reader';
  frame.setAttribute('sandbox', '');
  const mathStyle = hasRenderedMath
    ? '<link rel=stylesheet href="' + location.origin + KATEX_CSS + '">'
    : '';
  frame.srcdoc =
    '<meta charset=utf-8>' +
    mathStyle +
    '<style>body{font:17px/1.85 system-ui;color:#203e36;overflow-wrap:anywhere;margin:18px}h1,h2{line-height:1.4}blockquote,pre,details{margin:16px 0;padding:16px;background:#f1f6ef;border-radius:12px}pre{white-space:pre-wrap}summary{cursor:pointer}table{border-collapse:collapse}td,th{border:1px solid #c6d9c9;padding:8px}.katex-display{overflow-x:auto;overflow-y:hidden;padding:4px 0}</style>' +
    doc.innerHTML;
  root.append(frame);
}

export function quiz(root, r, guest) {
  const { questions, minutes } = parseQuiz(r.content, r.kind);
  const mock = r.kind === 'mock';
  const needsMath = questions.some(
    (q) => hasMath(q.stem) || hasMath(q.explanation) || q.options.some(hasMath),
  );
  let katexReady = null;
  if (needsMath) {
    ensureKaTeXStyles();
    katexReady = loadKaTeX().catch(() => null);
  }
  let timer,
    active = false;
  const warn = (e) => {
    e.preventDefault();
    e.returnValue = true;
  };
  const el = (tag, text = '', cls = '') => {
    const e = document.createElement(tag);
    e.textContent = text;
    e.className = cls;
    return e;
  };
  const button = (label, fn) => {
    const b = el('button', label, 'btn');
    b.onclick = fn;
    return b;
  };
  function setup() {
    root.className = 'setup';
    window.scrollTo(0, 0);
    root.replaceChildren();
    root.append(
      el(
        'p',
        questions.length +
          ' 题 · ' +
          questions.reduce((s, q) => s + q.points, 0) +
          ' 分 · ' +
          (mock ? minutes + ' 分钟，交卷后查看解析' : '按章节与考点自由组题'),
        'stack',
      ),
    );
    const controls = el('div', '', 'row controls'),
      chapter = el('select'),
      topic = el('select');
    chapter.ariaLabel = '选择章节';
    topic.ariaLabel = '选择考点';
    const fill = (select, all, labels) =>
      select.replaceChildren(new Option(all, ''), ...[...new Set(labels)].map((x) => new Option(x, x)));
    const selected = () =>
      questions
        .map((q, i) => i)
        .filter(
          (i) =>
            (!chapter.value || questions[i].chapter === chapter.value) &&
            (!topic.value || questions[i].topic === topic.value),
        );
    const start = button('开始考试', async () => {
      start.disabled = true;
      await play(selected());
    });
    if (!mock) {
      fill(
        chapter,
        '全部章节',
        questions.map((q) => q.chapter),
      );
      topic.onchange = () => (start.textContent = '开始练习 · ' + selected().length + ' 题');
      chapter.onchange = () => {
        fill(
          topic,
          '全部考点',
          questions.filter((q) => !chapter.value || q.chapter === chapter.value).map((q) => q.topic),
        );
        topic.onchange();
      };
      chapter.onchange();
      controls.append(chapter, topic);
    }
    controls.append(start);
    root.append(controls);
    root.append(
      el(
        'p',
        guest ? '访客作答只在本页显示，离开后不保留。' : '离开或刷新会放弃未提交的作答。',
        'muted stack',
      ),
    );
  }
  async function play(ids) {
    const katex = katexReady ? await katexReady : null;
    active = true;
    window.addEventListener('beforeunload', warn);
    root.className = 'playing';
    root.replaceChildren();
    const top = el('div', '', 'row sticky'),
      stat = el('b'),
      clock = el('small');
    const answers = questions.map(() => []),
      checks = [],
      deadline = Date.now() + minutes * 60000;
    const rail = el('aside'),
      sheet = el('div', '', 'sheet'),
      list = el('div', '', 'questions');
    const progress = el('progress');
    progress.max = ids.length;
    const update = () => {
      progress.value = ids.filter((i) => answers[i].length).length;
      stat.textContent = '已答 ' + progress.value + ' / ' + ids.length;
    };
    const submit = button(mock ? '交卷' : '结束练习', () => finish(false));
    top.append(stat, clock);
    rail.append(top, progress, sheet, submit);
    root.append(rail, list);
    update();
    const jumps = [];
    ids.forEach((i, n) => {
      const q = questions[i],
        box = el('article'),
        multi = q.answer.length > 1;
      const jump = button(String(n + 1), () => box.scrollIntoView({ block: 'start' }));
      jump.ariaLabel = '跳至第 ' + (n + 1) + ' 题';
      jumps.push(jump);
      sheet.append(jump);
      const stemEl = el('p', '', 'question');
      stemEl.append(n + 1 + '. ');
      appendMathText(stemEl, q.stem, katex, true);
      box.append(
        el(
          'small',
          (multi ? '多选' : '单选') + ' · ' + q.points + ' 分' + (mock ? '' : ' · ' + q.topic),
        ),
        stemEl,
      );
      const inputs = q.options.map((opt, k) => {
        const label = el('label', '', 'choice'),
          input = el('input'),
          optText = el('span');
        input.type = multi ? 'checkbox' : 'radio';
        input.name = 'q' + i;
        input.onchange = () => {
          answers[i] = inputs.flatMap((x, j) => (x.checked ? [j] : []));
          jump.classList.toggle('answered', !!answers[i].length);
          update();
        };
        optText.append(String.fromCharCode(65 + k) + '. ');
        appendMathText(optText, opt, katex, false);
        label.append(input, optText);
        box.append(label);
        return input;
      });
      let checked = false;
      function mark() {
        if (checked) return;
        checked = true;
        jump.className = correct(q, answers[i]) ? 'btn right' : 'btn wrong';
        inputs.forEach((x, j) => {
          x.disabled = true;
          if (q.answer.includes(j)) x.parentElement.classList.add('good');
          else if (x.checked) x.parentElement.classList.add('bad');
        });
        const key = q.answer.map((j) => String.fromCharCode(65 + j)).join('、');
        const expEl = el('p', '', 'explain');
        expEl.append(
          (correct(q, answers[i]) ? '答对了' : answers[i].length ? '回答有误' : '未作答') +
            ' · 答案 ' +
            key +
            '\n',
        );
        appendMathText(expEl, q.explanation, katex, true);
        box.append(expEl);
        box.querySelector('button')?.remove();
      }
      if (!mock) box.append(button('查看解析', mark));
      checks.push(mark);
      list.append(box);
    });
    const focused = new IntersectionObserver(
      () => {
        const boxes = [...list.children];
        const idx = boxes.findIndex((box) => box.getBoundingClientRect().bottom > innerHeight * 0.32);
        jumps.forEach((b, i) => b.classList.toggle('current', i === idx));
      },
      { rootMargin: '0px 0px -60% 0px' },
    );
    for (const box of list.children) focused.observe(box);
    async function finish(timeout) {
      if (
        !active ||
        (!timeout && ids.some((i) => !answers[i].length) && !confirm('还有未答题目，确定提交？'))
      )
        return;
      active = false;
      window.removeEventListener('beforeunload', warn);
      clearInterval(timer);
      checks.forEach((fn) => fn());
      const result = grade(
        ids.map((i) => questions[i]),
        ids.map((i) => answers[i]),
      );
      stat.textContent = (timeout ? '时间到 · ' : '') + '得分 ' + result.points + ' / ' + result.total;
      clock.textContent = '';
      submit.textContent = '再来一次';
      submit.onclick = () => {
        focused.disconnect();
        setup();
      };
      window.scrollTo(0, 0);
      if (!guest) {
        try {
          await api('submit', { id: r.id, rev: r.rev, answers, ids });
          clock.textContent = '已保存';
        } catch (e) {
          clock.textContent = '未保存 · ' + e.message;
        }
      }
    }
    if (mock) {
      const tick = () => {
        const s = Math.ceil((deadline - Date.now()) / 1000);
        clock.textContent = '剩余 ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        if (s <= 0) finish(true);
      };
      timer = setInterval(tick, 500);
      tick();
    }
  }
  setup();
}
