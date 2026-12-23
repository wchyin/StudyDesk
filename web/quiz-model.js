// This contract is shared by the editor, reader and server.
export function parseQuiz(content, kind) {
  let data;
  try {
    data = JSON.parse(content);
  } catch {
    throw Error('题库需要有效的 JSON');
  }
  const qs = data?.questions;
  if (!Array.isArray(qs) || !qs.length || qs.length > 500) throw Error('questions 需要 1 至 500 道题');
  if (kind === 'mock' && (!Number.isInteger(data.minutes) || data.minutes < 1 || data.minutes > 360))
    throw Error('模拟卷时长应为 1 至 360 分钟');
  const text = (x) => typeof x === 'string' && x.trim();
  qs.forEach((q, i) => {
    if (
      !text(q?.stem) ||
      !text(q.chapter) ||
      !text(q.topic) ||
      !text(q.explanation) ||
      !Array.isArray(q.options) ||
      q.options.length < 2 ||
      q.options.length > 8 ||
      !q.options.every(text) ||
      !Array.isArray(q.answer) ||
      !q.answer.length ||
      new Set(q.answer).size !== q.answer.length ||
      !q.answer.every((a) => Number.isInteger(a) && a >= 0 && a < q.options.length) ||
      !Number.isInteger(q.points) ||
      q.points < 1 ||
      q.points > 100
    )
      throw Error('第 ' + (i + 1) + ' 题不符合模板，请检查章节、考点、题干、选项、答案下标、解析和分值');
  });
  return data;
}
export function correct(q, selected) {
  return q.answer.length === selected.length && q.answer.every((x) => selected.includes(x));
}
export function grade(questions, answers) {
  let points = 0,
    total = 0;
  questions.forEach((q, i) => {
    total += q.points;
    if (correct(q, answers[i] || [])) points += q.points;
  });
  return { points, total };
}
