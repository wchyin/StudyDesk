import { api } from './api.js';
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  let snapshot = null,
    courses = [],
    tasks = [],
    busy = false;
  let view = window.innerWidth <= 780 ? 'day' : 'week';
  let focusDate = new Date();
  focusDate.setHours(0, 0, 0, 0);
  let miniMonth = new Date(focusDate.getFullYear(), focusDate.getMonth(), 1);
  let filterCourse = '';
  let editingTask = null;

  // Date & Time Helpers (strictly local timezone)
  const fmtDay = (d) =>
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0');
  const parseDay = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const addDays = (d, n) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    return x;
  };
  const startOfWeek = (d) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dow = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - dow);
    return x;
  };
  const toMins = (hhmm) => {
    if (!hhmm || !hhmm.includes(':')) return null;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const minsToHHMM = (m) => {
    const c = Math.max(0, Math.min(23 * 60 + 59, m));
    return String(Math.floor(c / 60)).padStart(2, '0') + ':' + String(c % 60).padStart(2, '0');
  };
  const addMins = (hhmm, delta) => minsToHHMM((toMins(hhmm) || 0) + delta);
  const weekNum = (d) => {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dn = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dn);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - y0) / 86400000 + 1) / 7);
  };
  const DOW = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  function courseTone(courseId) {
    if (!courseId) return 'tone-g';
    const idx = courses.findIndex((c) => c.id === courseId);
    return idx >= 0 ? 'tone-' + (idx % 5) : 'tone-g';
  }
  const toneDotColor = {
    'tone-0': '#266959',
    'tone-1': '#3a6d99',
    'tone-2': '#b8653c',
    'tone-3': '#6f5399',
    'tone-4': '#2c787a',
    'tone-g': '#657e75',
    'tone-exam': '#c98229',
  };
  function courseName(id) {
    return courses.find((c) => c.id === id)?.name || '通用';
  }

  // Auth & Sync
  function showGate(msg) {
    $('app').hidden = true;
    $('authGate').hidden = false;
    $('authMsg').textContent = msg;
  }
  let exams = [];
  async function sync(save = false) {
    if (busy) return;
    busy = true;
    $('app').inert = true;
    $('calSyncState').textContent = '同步中…';
    try {
      if (save) {
        for (const t of tasks) {
          const before = snapshot.find((x) => x.id === t.id);
          if (JSON.stringify(before) !== JSON.stringify(t))
            await api('save', { table: 'tasks', row: t });
        }
        for (const t of snapshot)
          if (!tasks.some((x) => x.id === t.id)) await api('delete', { table: 'tasks', row: t });
      }
      const d = await api('load');
      tasks = d.tasks;
      snapshot = structuredClone(tasks);
      courses = d.courses;
      exams = d.exams;
      $('authGate').hidden = true;
      $('app').hidden = false;
      $('calSyncState').textContent = '已同步';
      renderAll();
    } catch (e) {
      if (e.status === 401 || !snapshot) showGate(e.message);
      else {
        tasks = structuredClone(snapshot);
        renderAll();
        $('calSyncState').textContent = '同步失败';
        alert(e.message);
      }
    } finally {
      busy = false;
      $('app').inert = false;
    }
  }
  const doSync = () => sync(),
    saveData = () => sync(true),
    init = doSync;
  // Filtering & Event Collection
  function visibleTasks() {
    return filterCourse ? tasks.filter((t) => (t.course || '') === filterCourse) : tasks;
  }
  function visibleCourses() {
    return exams
      .filter((e) => !filterCourse || e.course === filterCourse)
      .map((e) => ({ ...e, name: courseName(e.course) + ' · ' + e.name }));
  }
  function dayItems(dayStr) {
    const timed = [],
      allDay = [];
    for (const c of visibleCourses()) {
      if (c.date !== dayStr) continue;
      const sm = toMins(c.start),
        em = toMins(c.end);
      if (sm !== null) {
        timed.push({
          isExam: true,
          course: c,
          title: '考 · ' + c.name,
          start: c.start,
          end: em && em > sm ? c.end : minsToHHMM(sm + 120),
          startM: sm,
          endM: em && em > sm ? em : Math.min(24 * 60, sm + 120),
          sub: [c.room].filter(Boolean).join(' '),
          tone: 'tone-exam',
        });
      } else {
        allDay.push({
          isExam: true,
          course: c,
          title: '考 · ' + c.name + (c.room ? ' · ' + c.room : ''),
          tone: 'tone-exam',
        });
      }
    }
    for (const t of visibleTasks()) {
      if (t.date !== dayStr) continue;
      const sm = toMins(t.start);
      if (sm !== null) {
        const rawEm = toMins(t.end);
        const em = rawEm !== null && rawEm > sm ? rawEm : Math.min(24 * 60, sm + 60);
        timed.push({
          isExam: false,
          task: t,
          title: t.name,
          start: t.start,
          end: t.end || minsToHHMM(em),
          startM: sm,
          endM: em,
          sub: courseName(t.course),
          note: t.note || '',
          tone: courseTone(t.course),
        });
      } else {
        allDay.push({ isExam: false, task: t, title: t.name, tone: courseTone(t.course) });
      }
    }
    timed.sort((a, b) => a.startM - b.startM || b.endM - a.endM);
    return { timed, allDay };
  }

  // Side-by-side layout for overlapping timed blocks
  function layoutIntervals(items) {
    const out = items.map((it) => ({ ...it, col: 0, cols: 1 }));
    let group = [],
      groupEnd = -1;
    const flush = () => {
      if (!group.length) return;
      const colEnds = [];
      for (const ev of group) {
        let placed = -1;
        for (let i = 0; i < colEnds.length; i++)
          if (colEnds[i] <= ev.startM) {
            placed = i;
            break;
          }
        if (placed < 0) {
          placed = colEnds.length;
          colEnds.push(ev.endM);
        } else colEnds[placed] = ev.endM;
        ev.col = placed;
      }
      const n = colEnds.length;
      for (const ev of group) ev.cols = n;
      group = [];
      groupEnd = -1;
    };
    for (const ev of out) {
      if (group.length && ev.startM >= groupEnd) flush();
      group.push(ev);
      if (ev.endM > groupEnd) groupEnd = ev.endM;
    }
    flush();
    return out;
  }

  // Modal (Add / Edit)
  function openModal(task = null, defaults = {}) {
    editingTask = task;
    $('modalHeading').textContent = task ? '编辑日程' : '新建日程';
    $('evName').value = task?.name || '';
    const sel = $('evCourse');
    sel.replaceChildren(new Option('通用', ''));
    for (const c of courses) sel.add(new Option(c.name, c.id));
    sel.value = task ? task.course || '' : (defaults.course ?? (filterCourse || ''));
    $('evDate').value = task
      ? task.date || ''
      : defaults.date !== undefined
        ? defaults.date
        : fmtDay(focusDate);
    $('evStart').value = task ? task.start || '' : defaults.start || '';
    $('evEnd').value = task ? task.end || '' : defaults.end || '';
    $('evNote').value = task ? task.note || '' : '';
    $('evDoneWrap').hidden = !task;
    $('evDone').checked = !!task?.done;
    $('evDelete').style.visibility = task ? 'visible' : 'hidden';
    $('eventModal').showModal();
    $('evName').focus();
  }

  $('eventForm').onsubmit = (e) => {
    e.preventDefault();
    const name = $('evName').value.trim();
    if (!name) return $('evName').focus();
    let date = $('evDate').value.trim(),
      start = $('evStart').value.trim(),
      end = $('evEnd').value.trim(),
      note = $('evNote').value.trim();
    if (start && end && end <= start) {
      alert('结束时间需晚于开始时间。');
      return $('evEnd').focus();
    }
    if ((start || end) && !date) date = fmtDay(focusDate);
    if (start && !end) end = addMins(start, 60);
    const obj = editingTask || { id: crypto.randomUUID(), done: false };
    obj.name = name;
    obj.course = $('evCourse').value;
    if (editingTask) obj.done = $('evDone').checked;
    if (date) obj.date = date;
    else delete obj.date;
    if (start) obj.start = start;
    else delete obj.start;
    if (end) obj.end = end;
    else delete obj.end;
    if (note) obj.note = note;
    else delete obj.note;
    if (!editingTask) tasks.push(obj);
    if (date) {
      focusDate = parseDay(date);
      miniMonth = new Date(focusDate.getFullYear(), focusDate.getMonth(), 1);
    }
    $('eventModal').close();
    saveData();
  };
  $('evDelete').onclick = () => {
    if (!editingTask || !confirm('删除这项日程？')) return;
    const idx = tasks.indexOf(editingTask);
    if (idx >= 0) tasks.splice(idx, 1);
    $('eventModal').close();
    saveData();
  };
  $('modalClose').onclick = () => $('eventModal').close();
  document.querySelectorAll('.quickBtn[data-day]').forEach(
    (b) =>
      (b.onclick = () => {
        const v = b.dataset.day;
        if (v === 'clear') {
          $('evDate').value = '';
          $('evStart').value = '';
          $('evEnd').value = '';
        } else if (v === 'focus') $('evDate').value = fmtDay(focusDate);
        else $('evDate').value = fmtDay(addDays(new Date(), Number(v)));
      }),
  );
  document.querySelectorAll('.quickBtn[data-dur]').forEach(
    (b) =>
      (b.onclick = () => {
        const v = b.dataset.dur;
        if (v === 'clear') {
          $('evStart').value = '';
          $('evEnd').value = '';
          return;
        }
        if (!$('evDate').value) $('evDate').value = fmtDay(focusDate);
        if (!$('evStart').value) {
          const now = new Date();
          const nh = Math.min(22, now.getHours() + (now.getMinutes() >= 30 ? 1 : 0));
          $('evStart').value = String(nh).padStart(2, '0') + ':00';
        }
        $('evEnd').value = addMins($('evStart').value, Number(v));
      }),
  );

  // Render Sidebar
  function renderSidebar() {
    const todayStr = fmtDay(new Date()),
      focusStr = fmtDay(focusDate);
    $('miniTitle').textContent = miniMonth.getFullYear() + '年' + (miniMonth.getMonth() + 1) + '月';
    const taskDays = new Set(tasks.filter((t) => t.date).map((t) => t.date));
    const examDays = new Set(exams.filter((c) => c.date).map((c) => c.date));
    const first = new Date(miniMonth.getFullYear(), miniMonth.getMonth(), 1);
    const start = startOfWeek(first);
    const grid = $('miniDays');
    grid.replaceChildren();
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i),
        ds = fmtDay(d);
      let cls = 'miniDay';
      if (d.getMonth() !== miniMonth.getMonth()) cls += ' dim';
      if (ds === todayStr) cls += ' today';
      else if (ds === focusStr) cls += ' sel';
      if (examDays.has(ds)) cls += ' exam';
      else if (taskDays.has(ds)) cls += ' has';
      const btn = el('button', String(d.getDate()), cls);
      btn.type = 'button';
      btn.onclick = () => {
        focusDate = d;
        miniMonth = new Date(d.getFullYear(), d.getMonth(), 1);
        renderAll();
      };
      grid.append(btn);
    }

    // Overdue unfinished
    const overdue = tasks.filter((t) => t.date && t.date < todayStr && !t.done);
    const ov = $('sideOverdue');
    ov.hidden = !overdue.length;
    ov.replaceChildren();
    if (overdue.length) {
      ov.append(el('div', `过往还有 ${overdue.length} 项未完成日程`));
      const move = el('button', '全部顺延到今天');
      move.type = 'button';
      move.onclick = () => {
        overdue.forEach((t) => (t.date = todayStr));
        saveData();
      };
      ov.append(move);
    }

    // Unscheduled pool
    const pool = tasks.filter((t) => !t.date).sort((a, b) => Number(!!a.done) - Number(!!b.done));
    const list = $('poolList');
    list.replaceChildren();
    if (!pool.length) {
      list.append(el('div', '暂无未排期待办', 'poolEmpty'));
    } else {
      for (const t of pool) {
        const row = el('div', '', 'poolRow');
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = !!t.done;
        chk.onchange = () => {
          t.done = chk.checked;
          saveData();
        };
        const title = el('button', t.name, 'poolTitle' + (t.done ? ' done' : ''));
        title.type = 'button';
        title.onclick = () => openModal(t);
        const pin = el('button', '排这天', 'pinBtn');
        pin.type = 'button';
        pin.title = '排入当前选中日期 ' + focusStr;
        pin.onclick = () => {
          t.date = focusStr;
          saveData();
        };
        row.append(chk, title, pin);
        list.append(row);
      }
    }

    // Course filter legend
    const leg = $('courseLegend');
    leg.replaceChildren();
    $('clearFilter').hidden = !filterCourse;
    const addLegend = (id, name, tone) => {
      const b = el('button', '', 'legendBtn' + (filterCourse === id ? ' on' : ''));
      b.type = 'button';
      const dot = el('span', '', 'legendDot');
      dot.style.background = toneDotColor[tone] || '#657e75';
      b.append(dot, el('span', name));
      b.onclick = () => {
        filterCourse = filterCourse === id ? '' : id;
        renderAll();
      };
      leg.append(b);
    };
    for (const c of courses) addLegend(c.id, c.name, courseTone(c.id));
    const examRow = el('div', '', 'legendBtn');
    examRow.style.cursor = 'default';
    const edot = el('span', '', 'legendDot');
    edot.style.background = toneDotColor['tone-exam'];
    examRow.append(edot, el('span', '课程考试（自动联动）'));
    leg.append(examRow);
  }

  // Render Time-Grid (shared by Week & Day views!)
  function renderTimeGrid(daysList, isDay) {
    const todayStr = fmtDay(new Date()),
      focusStr = fmtDay(focusDate);
    const perDay = daysList.map((d) => ({ date: d, str: fmtDay(d), ...dayItems(fmtDay(d)) }));

    // Compute dynamic hour bounds (default 07:00 - 23:00, auto-expands if needed)
    let minH = 7,
      maxH = 23;
    for (const day of perDay) {
      for (const ev of day.timed) {
        minH = Math.min(minH, Math.floor(ev.startM / 60));
        maxH = Math.max(maxH, Math.ceil(ev.endM / 60));
      }
    }
    maxH = Math.min(24, Math.max(minH + 6, maxH));
    const hourCount = maxH - minH;
    const hourPx =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hour-h')) || 58;

    const wrap = el('div', '', 'gridScrollWrap');
    const inner = el('div', '', 'gridInner' + (isDay ? ' dayMode' : ''));
    const colCls = isDay ? 'dayCols' : 'weekCols';

    // Sticky Header + All-day strip
    const sticky = el('div', '', 'headSticky');
    if (!isDay) {
      const hdr = el('div', '', 'gridHead ' + colCls);
      hdr.append(el('div'));
      for (const day of perDay) {
        const b = el(
          'button',
          '',
          'dayHdr' + (day.str === todayStr ? ' today' : '') + (day.str === focusStr ? ' selected' : ''),
        );
        b.type = 'button';
        b.append(
          el('span', DOW[(day.date.getDay() + 6) % 7], 'dow'),
          el('span', String(day.date.getDate()), 'dnum'),
        );
        b.onclick = () => {
          focusDate = day.date;
          view = 'day';
          renderAll();
        };
        hdr.append(b);
      }
      sticky.append(hdr);
    }

    const allRow = el('div', '', 'allDayRow ' + colCls);
    allRow.append(el('div', '全天', 'allDayLbl'));
    for (const day of perDay) {
      const cell = el('div', '', 'allDayCell');
      cell.onclick = (e) => {
        if (e.target === cell) openModal(null, { date: day.str, start: '', end: '' });
      };
      for (const item of day.allDay) {
        if (item.isExam) {
          cell.append(el('div', item.title, 'allChip examChip'));
        } else {
          const chip = el('div', '', 'allChip ' + item.tone + (item.task.done ? ' done' : ''));
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = !!item.task.done;
          chk.onclick = (e) => e.stopPropagation();
          chk.onchange = () => {
            item.task.done = chk.checked;
            saveData();
          };
          const span = el('span', item.title);
          chip.onclick = (e) => {
            e.stopPropagation();
            openModal(item.task);
          };
          chip.append(chk, span);
          cell.append(chip);
        }
      }
      allRow.append(cell);
    }
    sticky.append(allRow);
    inner.append(sticky);

    // Hourly Body
    const body = el('div', '', 'timeBody ' + colCls);
    const axis = el('div', '', 'axisCol');
    for (let h = minH; h < maxH; h++) {
      axis.append(el('div', String(h).padStart(2, '0') + ':00', 'axisHour'));
    }
    body.append(axis);

    const now = new Date(),
      nowM = now.getHours() * 60 + now.getMinutes();
    for (const day of perDay) {
      const track = el('div', '', 'trackCol' + (day.str === todayStr ? ' today' : ''));
      track.style.height = hourCount * hourPx + 'px';
      for (let h = minH; h < maxH; h++) {
        const slot = el('div', '', 'hourSlot');
        slot.title = `点击在 ${day.str} ${String(h).padStart(2, '0')}:00 新建日程`;
        slot.onclick = () => {
          const s = String(h).padStart(2, '0') + ':00';
          openModal(null, { date: day.str, start: s, end: addMins(s, 60) });
        };
        track.append(slot);
      }

      // Current time line
      if (day.str === todayStr && nowM >= minH * 60 && nowM <= maxH * 60) {
        const line = el('div', '', 'nowLine');
        line.style.top = ((nowM - minH * 60) / 60) * hourPx + 'px';
        track.append(line);
      }

      // Events with overlap layout
      for (const ev of layoutIntervals(day.timed)) {
        const top = ((ev.startM - minH * 60) / 60) * hourPx;
        const height = Math.max(28, ((ev.endM - ev.startM) / 60) * hourPx - 2);
        const block = el(
          'div',
          '',
          'evBlock ' + ev.tone + (ev.isExam ? ' examBlock' : ev.task.done ? ' done' : ''),
        );
        block.style.top = top + 'px';
        block.style.height = height + 'px';
        const w = 100 / ev.cols;
        block.style.left = `calc(${ev.col * w}% + 3px)`;
        block.style.width = `calc(${w}% - 6px)`;

        const head = el('div', '', 'evTop');
        if (!ev.isExam) {
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = !!ev.task.done;
          chk.onclick = (e) => e.stopPropagation();
          chk.onchange = () => {
            ev.task.done = chk.checked;
            saveData();
          };
          head.append(chk);
          block.onclick = (e) => {
            e.stopPropagation();
            openModal(ev.task);
          };
        }
        head.append(el('span', ev.title, 'evTitle'));
        block.append(head);
        if (height >= 42)
          block.append(el('div', `${ev.start}–${ev.end}` + (ev.sub ? ' · ' + ev.sub : ''), 'evMeta'));
        if (height >= 68 && ev.note) block.append(el('div', ev.note, 'evNote'));
        track.append(block);
      }
      body.append(track);
    }
    inner.append(body);
    wrap.append(inner);

    // Scroll smoothly near 08:00 on first paint
    requestAnimationFrame(() => {
      const targetH = Math.max(minH, Math.min(maxH - 4, 8));
      wrap.scrollTop = (targetH - minH) * hourPx;
    });
    return wrap;
  }

  function renderWeek() {
    const mon = startOfWeek(focusDate);
    const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    $('rangeTitle').textContent =
      `${mon.getFullYear()}年${mon.getMonth() + 1}月 · 第 ${weekNum(mon)} 周`;
    $('canvas').replaceChildren(renderTimeGrid(days, false));
  }

  function renderDay() {
    const todayStr = fmtDay(new Date()),
      focusStr = fmtDay(focusDate);
    $('rangeTitle').textContent = focusDate.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    });
    const mon = startOfWeek(focusDate);
    const strip = el('div', '', 'dayStrip');
    for (let i = 0; i < 7; i++) {
      const d = addDays(mon, i),
        ds = fmtDay(d);
      const b = el(
        'button',
        '',
        'stripDay' + (ds === focusStr ? ' active' : '') + (ds === todayStr ? ' today' : ''),
      );
      b.type = 'button';
      b.append(el('span', DOW[i]), el('b', String(d.getDate())));
      b.onclick = () => {
        focusDate = d;
        miniMonth = new Date(d.getFullYear(), d.getMonth(), 1);
        renderAll();
      };
      strip.append(b);
    }
    const { timed, allDay } = dayItems(focusStr);
    const dayTasks = [
      ...timed.filter((x) => !x.isExam).map((x) => x.task),
      ...allDay.filter((x) => !x.isExam).map((x) => x.task),
    ];
    const done = dayTasks.filter((t) => t.done).length;
    const totalMins = timed.filter((x) => !x.isExam).reduce((sum, x) => sum + (x.endM - x.startM), 0);
    const hrs = totalMins ? ` · 计划专注 ${(totalMins / 60).toFixed(1).replace(/\.0$/, '')} 小时` : '';
    const banner = el('div', '', 'dayBanner');
    banner.append(
      el(
        'span',
        dayTasks.length
          ? `当日日程：已完成 ${done} / ${dayTasks.length} 项${hrs}`
          : '这一天还没有安排日程，点下方任意时段即可快速新建。',
      ),
    );
    const addBtn = el('button', '＋ 添加当日待办', 'ghostBtn');
    addBtn.type = 'button';
    addBtn.onclick = () => openModal(null, { date: focusStr });
    banner.append(addBtn);

    $('canvas').replaceChildren(strip, banner, renderTimeGrid([focusDate], true));
  }

  function renderMonth() {
    const todayStr = fmtDay(new Date());
    const y = focusDate.getFullYear(),
      m = focusDate.getMonth();
    $('rangeTitle').textContent = `${y}年${m + 1}月`;
    const shell = el('div', '', 'monthShell');
    const wk = el('div', '', 'monthWeekdays');
    DOW.forEach((d) => wk.append(el('span', d)));
    shell.append(wk);

    const grid = el('div', '', 'monthGrid');
    const first = new Date(y, m, 1),
      start = startOfWeek(first);
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i),
        ds = fmtDay(d);
      const cell = el(
        'div',
        '',
        'mCell' + (d.getMonth() !== m ? ' dim' : '') + (ds === todayStr ? ' today' : ''),
      );
      const head = el('div', '', 'mCellHead');
      const num = el(
        'span',
        d.getDate() === 1 ? d.getMonth() + 1 + '月1' : String(d.getDate()),
        'mDayNum',
      );
      const addHint = el('button', '＋', 'mAddHint');
      addHint.type = 'button';
      addHint.title = '在 ' + ds + ' 新建日程';
      addHint.onclick = (e) => {
        e.stopPropagation();
        openModal(null, { date: ds });
      };
      head.append(num, addHint);
      cell.append(head);

      const { timed, allDay } = dayItems(ds);
      const combined = [
        ...allDay.filter((x) => x.isExam),
        ...timed.filter((x) => x.isExam),
        ...timed.filter((x) => !x.isExam),
        ...allDay.filter((x) => !x.isExam),
      ];
      const maxShow = 3;
      for (const item of combined.slice(0, maxShow)) {
        const label = item.isExam
          ? item.start
            ? `${item.title} ${item.start}`
            : item.title
          : (item.task.done ? '✓ ' : '') + (item.start ? item.start + ' ' : '') + item.title;
        const pill = el(
          'button',
          '',
          'mEv ' + item.tone + (!item.isExam && item.task.done ? ' done' : ''),
        );
        pill.type = 'button';
        pill.append(el('span', label));
        if (!item.isExam)
          pill.onclick = (e) => {
            e.stopPropagation();
            openModal(item.task);
          };
        else
          pill.onclick = (e) => {
            e.stopPropagation();
            focusDate = d;
            view = 'day';
            renderAll();
          };
        cell.append(pill);
      }
      if (combined.length > maxShow) {
        const more = el('button', `还有 +${combined.length - maxShow} 项`, 'mMore');
        more.type = 'button';
        more.onclick = (e) => {
          e.stopPropagation();
          focusDate = d;
          view = 'day';
          renderAll();
        };
        cell.append(more);
      }
      cell.onclick = () => {
        focusDate = d;
        miniMonth = new Date(d.getFullYear(), d.getMonth(), 1);
        view = 'day';
        renderAll();
      };
      grid.append(cell);
    }
    shell.append(grid);
    $('canvas').replaceChildren(shell);
  }

  function renderAll() {
    for (const v of ['week', 'month', 'day']) {
      const b = $('view' + v[0].toUpperCase() + v.slice(1));
      b.className = view === v ? 'on' : '';
      b.setAttribute('aria-selected', String(view === v));
    }
    renderSidebar();
    if (view === 'week') renderWeek();
    else if (view === 'month') renderMonth();
    else renderDay();
  }

  // Toolbar Bindings
  $('prevBtn').onclick = () => {
    if (view === 'week') focusDate = addDays(focusDate, -7);
    else if (view === 'month')
      focusDate = new Date(focusDate.getFullYear(), focusDate.getMonth() - 1, 1);
    else focusDate = addDays(focusDate, -1);
    miniMonth = new Date(focusDate.getFullYear(), focusDate.getMonth(), 1);
    renderAll();
  };
  $('nextBtn').onclick = () => {
    if (view === 'week') focusDate = addDays(focusDate, 7);
    else if (view === 'month')
      focusDate = new Date(focusDate.getFullYear(), focusDate.getMonth() + 1, 1);
    else focusDate = addDays(focusDate, 1);
    miniMonth = new Date(focusDate.getFullYear(), focusDate.getMonth(), 1);
    renderAll();
  };
  $('todayBtn').onclick = () => {
    focusDate = new Date();
    focusDate.setHours(0, 0, 0, 0);
    miniMonth = new Date(focusDate.getFullYear(), focusDate.getMonth(), 1);
    renderAll();
  };
  $('miniPrev').onclick = () => {
    miniMonth = new Date(miniMonth.getFullYear(), miniMonth.getMonth() - 1, 1);
    renderSidebar();
  };
  $('miniNext').onclick = () => {
    miniMonth = new Date(miniMonth.getFullYear(), miniMonth.getMonth() + 1, 1);
    renderSidebar();
  };
  document.querySelectorAll('.viewSeg button').forEach(
    (b) =>
      (b.onclick = () => {
        view = b.dataset.view;
        renderAll();
      }),
  );
  $('newEventBtn').onclick = () => openModal(null, { date: fmtDay(focusDate) });
  $('addUnsched').onclick = () => openModal(null, { date: '' });
  $('clearFilter').onclick = () => {
    filterCourse = '';
    renderAll();
  };
  $('calSyncBtn').onclick = doSync;
  $('sideToggle').onclick = () => {
    const open = $('sidebar').classList.toggle('open');
    $('sideToggle').setAttribute('aria-expanded', String(open));
  };

  new BroadcastChannel('desk').onmessage = (e) => {
    if (e.data === 'logout') location.replace('/');
  };
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
  setInterval(() => {
    if (!$('app').hidden && (view === 'week' || view === 'day')) renderAll();
  }, 60000);

  init();
})();
