export const titles = { html: 'HTML 讲义', practice: '章节练习', mock: '模拟卷' };
export function template(kind) {
  if (kind === 'html')
    return '<h1>集合与逻辑</h1>\n<p>学习目标：区分交集和并集。</p>\n<h2>交集</h2>\n<p>两个集合都包含的元素构成交集。</p>\n<blockquote>例：{1,2} 与 {2,3} 的交集为 {2}。</blockquote>\n<details><summary>思考：并集是什么？</summary><p>{1,2,3}</p></details>';
  const questions = [
    {
      chapter: '第一章  集合',
      topic: '交集',
      stem: '{1,2} 与 {2,3} 的交集是什么？',
      options: ['{1}', '{2}', '{1,2,3}'],
      answer: [1],
      points: 5,
      explanation: '只有 2 同时在两个集合中。',
    },
    {
      chapter: '第一章  集合',
      topic: '子集',
      stem: '以下哪些是 {1,2} 的子集？',
      options: ['{1}', '{2}', '{3}'],
      answer: [0, 1],
      points: 5,
      explanation: '子集的每个元素都属于原集合。',
    },
    {
      chapter: '第二章  逻辑',
      topic: '命题',
      stem: '“所有人都到场”的否定是什么？',
      options: ['所有人都没到场', '至少一人没到场'],
      answer: [1],
      points: 5,
      explanation: '全称命题的否定是存在反例。',
    },
  ];
  return JSON.stringify(kind === 'mock' ? { minutes: 30, questions } : { questions }, null, 2);
}
export function promptFor(kind) {
  return (
    (kind === 'html'
      ? '请生成纯 HTML 讲义片段，仅使用标题、段落、列表、表格、引用、代码和折叠问答。不要脚本、样式、表单、外链、图片。'
      : '请生成可直接解析的 JSON ' +
        titles[kind] +
        '。每题都包含章节 chapter、考点 topic、题干 stem、2 至 8 个选项 options、从 0 开始的正确下标数组 answer、解析 explanation 和正整数分值 points。' +
        (kind === 'mock' ? '按试卷题序排列，并设置整卷时长 minutes。' : '')) +
    '仅输出内容，不加 Markdown 围栏。按以下格式为我接下来提供的主题编写：\n' +
    template(kind)
  );
}
