export const KATEX_CSS = '/vendor/katex/katex.min.css';
const KATEX_JS = '/vendor/katex/katex.min.js';
const KATEX_OPTIONS = {
  throwOnError: false,
  strict: false,
  trust: false,
  maxExpand: 1000,
  maxSize: 20,
};
const SKIP_TAGS = new Set(['CODE', 'PRE', 'SCRIPT', 'STYLE', 'TEXTAREA']);

function isEscaped(text, index) {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) backslashes++;
  return backslashes % 2 === 1;
}

function findClose(text, start, close, forbidNewline) {
  for (let i = start; i <= text.length - close.length; i++) {
    if (forbidNewline && (text[i] === '\n' || text[i] === '\r')) return -1;
    if (text.startsWith(close, i) && !isEscaped(text, i)) return i;
  }
  return -1;
}

export function splitMath(text) {
  if (typeof text !== 'string' || !text) return [];
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) {
    return [{ type: 'text', value: text }];
  }
  const parts = [];
  let buf = '';
  const flush = () => {
    if (!buf) return;
    if (parts.length && parts[parts.length - 1].type === 'text') parts[parts.length - 1].value += buf;
    else parts.push({ type: 'text', value: buf });
    buf = '';
  };

  for (let i = 0; i < text.length; ) {
    if (text[i] === '\\' && !isEscaped(text, i)) {
      const next = text[i + 1];
      if (next === '$') {
        buf += '$';
        i += 2;
        continue;
      }
      if (next === '[' || next === '(') {
        const display = next === '[';
        const close = display ? '\\]' : '\\)';
        const end = findClose(text, i + 2, close, false);
        const body = end >= 0 ? text.slice(i + 2, end) : '';
        if (end >= 0 && body.trim()) {
          flush();
          parts.push({ type: 'math', value: body, display });
          i = end + 2;
          continue;
        }
      }
    }

    if (text[i] === '$' && !isEscaped(text, i)) {
      if (text[i + 1] === '$') {
        const end = findClose(text, i + 2, '$$', false);
        const body = end >= 0 ? text.slice(i + 2, end) : '';
        if (end >= 0 && body.trim()) {
          flush();
          parts.push({ type: 'math', value: body, display: true });
          i = end + 2;
          continue;
        }
        buf += '$$';
        i += 2;
        continue;
      }
      if (i + 1 < text.length && !/\s/.test(text[i + 1])) {
        const end = findClose(text, i + 1, '$', true);
        if (
          end > i + 1 &&
          !/\s/.test(text[end - 1]) &&
          !/[0-9]/.test(text[end + 1] || '')
        ) {
          const body = text.slice(i + 1, end);
          if (body.trim()) {
            flush();
            parts.push({ type: 'math', value: body, display: false });
            i = end + 1;
            continue;
          }
        }
      }
    }

    buf += text[i];
    i += 1;
  }

  flush();
  return parts;
}

export function hasMath(text) {
  if (typeof text !== 'string') return false;
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) return false;
  return splitMath(text).some((p) => p.type === 'math');
}

export function hasMathInTree(root) {
  const walk = (node) => {
    if (node.nodeType === 3) return hasMath(node.data);
    if (node.nodeType !== 1 || SKIP_TAGS.has(node.tagName)) return false;
    for (const child of node.childNodes) {
      if (walk(child)) return true;
    }
    return false;
  };
  return walk(root);
}

let loading;
export function ensureKaTeXStyles() {
  if (document.querySelector('link[data-katex]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = KATEX_CSS;
  link.dataset.katex = '1';
  document.head.append(link);
}

export function loadKaTeX() {
  if (globalThis.katex) return Promise.resolve(globalThis.katex);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = KATEX_JS;
    script.onload = () => {
      if (globalThis.katex) resolve(globalThis.katex);
      else {
        loading = null;
        reject(Error('KaTeX 加载失败'));
      }
    };
    script.onerror = () => {
      loading = null;
      reject(Error('KaTeX 加载失败'));
    };
    document.head.append(script);
  });
  return loading;
}

export function appendMathText(container, text, katex, preWrap = false) {
  if (typeof text !== 'string' || !text) return false;
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) {
    container.append(text);
    return false;
  }
  const parts = splitMath(text);
  let rendered = false;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.type === 'text') {
      let val = part.value;
      if (preWrap && i > 0 && parts[i - 1].type === 'math' && parts[i - 1].display) {
        val = val.replace(/^\r?\n/, '');
      }
      if (preWrap && i + 1 < parts.length && parts[i + 1].type === 'math' && parts[i + 1].display) {
        val = val.replace(/\r?\n$/, '');
      }
      if (val) container.append(val);
    } else if (katex) {
      const span = document.createElement('span');
      katex.render(part.value, span, { ...KATEX_OPTIONS, displayMode: !!part.display });
      container.append(span);
      rendered = true;
    } else {
      container.append(part.display ? '$$' + part.value + '$$' : '$' + part.value + '$');
    }
  }
  return rendered;
}

export function renderMathInTree(root, katex) {
  const nodes = [];
  const collect = (node) => {
    if (node.nodeType === 3) {
      if (node.data.includes('$') || node.data.includes('\\(') || node.data.includes('\\[')) {
        nodes.push(node);
      }
      return;
    }
    if (node.nodeType !== 1 || SKIP_TAGS.has(node.tagName)) return;
    for (const child of node.childNodes) collect(child);
  };
  collect(root);

  let rendered = false;
  for (const node of nodes) {
    const frag = document.createDocumentFragment();
    if (appendMathText(frag, node.data, katex, false)) rendered = true;
    node.replaceWith(frag);
  }
  return rendered;
}
