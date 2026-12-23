# 课程文件格式

[首页](../README.md) · [示例课程](../examples/discrete) · [日常操作与分享](usage.md) · [常见问题](troubleshooting.md)

工作台只约定文件的读写格式；讲义篇幅、章节组织与出题风格完全由你决定。你可以直接手写，也可以交给 AI Agent 维护。

## 1. 目录结构与 `course.json` 清单

每门课在 `courses/` 下占用一个一级子目录，所有文件以 **UTF-8** 编码保存（自动兼容 UTF-8 BOM）。

```text
courses/
  discrete/
    course.json      # 课程清单
    lesson.html      # HTML 讲义
    practice.json    # 章节练习
    mock.json        # 模拟卷
```

### 两种建课起点

- **先在网页建课，再挂接本地文件**：展开课程 → 点「本地资料」。若已关联清单，直接按显示路径编辑；若未关联，点「下载空白清单」保存到建议位置，保留其中真实的课程 `id`（不要覆盖已有文件）。
- **先写本地文件，再让网页建课**：在 `courses/` 下新建目录与 `course.json`。首次登录首页后工作台会自动按清单建课。

### 清单示例与字段规则

```json
{
  "id": "discrete",
  "name": "离散数学",
  "files": [
    { "id": "sets", "name": "集合与逻辑 · 讲义", "kind": "html", "file": "lesson.html" },
    { "id": "unit1", "name": "第一单元 · 随堂练习", "kind": "practice", "file": "practice.json" },
    { "id": "paper1", "name": "期末模拟卷 A", "kind": "mock", "file": "mock.json" }
  ]
}
```

| 字段 | 规则 |
| --- | --- |
| `id` | 课程 ID，全站唯一。1–48 位小写字母、数字或短横线，首字符为字母或数字（网页新建课程的 UUID 也符合该格式）。 |
| `name` | 课程名称（1–100 字符）。**仅在首次建课时写入数据库**；此后改课名请到网页「课程设置」修改。 |
| `files` | 资料数组，可为空 `[]`；页面按数组顺序展示。 |
| `files[].id` | 资料 ID，课内唯一，格式同课程 `id`。 |
| `files[].name` | 资料显示标题（1–100 字符），修改后会直接更新网页展示标题。 |
| `files[].kind` | 资料类型：讲义填 `html`，章节练习填 `practice`，模拟卷填 `mock`。 |
| `files[].file` | 同目录内的普通文件名（可用中文，不可含路径分隔符或命名为 `course.json`）。`html` 以 `.html` 结尾，`practice` 和 `mock` 以 `.json` 结尾。 |

工作台只扫描清单登记的普通文件，不递归读取子目录；单份本地文件上限 **20 MiB**（大型课程建议按章节拆分为多份资料）。

### ID 稳定性与更新原则

工作台使用 `(课程 ID, 资料 ID)` 的哈希作为本地资料的内部主键（`f-...`）：

- **修订同一份资料**：保留原 `id`；更换文件名时只需修改 `file`，改标题只需修改 `name`。原有公开授权与历史成绩都会保留。
- **替换为无关资料**：使用新的 `id`，避免继承旧资料的公开状态或混入旧成绩。
- **下架已公开资料**：建议先在网页撤回该资料的公开授权，再从 `course.json` 中移除条目并更新/发布（移除清单条目会隐藏该资料，数据库索引与历史记录仍会保留）。

## 2. HTML 讲义（`kind: "html"`）

直接编写正文片段即可，不需要 `<!doctype html>`、`<html>`、`<head>` 或 `<body>`，排版样式由阅读器统一提供。参考 [示例讲义](../examples/discrete/lesson.html)。

### 允许使用的标签

阅读器（`web/reader.js`）会在 `<iframe sandbox="">` 中按白名单重建 DOM，仅保留以下标签：

| 类别 | 允许标签 |
| --- | --- |
| 标题与区块 | `h1` `h2` `h3` `h4` `h5` `h6` `p` `div` `span` `section` `article` `br` `hr` |
| 强调与上下标 | `b` `strong` `i` `em` `u` `s` `mark` `sub` `sup` |
| 列表与定义 | `ul` `ol` `li` `dl` `dt` `dd` |
| 引用、代码与折叠 | `blockquote` `pre` `code` `details` `summary` |
| 表格 | `table` `thead` `tbody` `tr` `th` `td` |

### 必须注意的渲染限制

1. **不在白名单中的标签会连同其内部文字一起被丢弃**：例如 `<a>`、`<img>`、`svg`、`figure`、`main`、`header`、`nav`、`aside`、`style`、`script`、`form`、`iframe` 等。**切勿用 `<a>` 包裹正文词汇，也不要用 `<main>` 或 `<figure>` 包裹讲义主体。**
2. **所有 HTML 属性会被剥离**：`class`、`style`、`id`、`href`、`colspan`、`rowspan` 等均不生效；DOM 嵌套深度上限为 80 层。
3. **默认样式与 KaTeX 数学公式**：`blockquote`、`pre`、`details` 自带卡片背景，`table` 自带边框。工作台内置本地 KaTeX（离线可用，无需外链 CDN），支持行内公式 `$...$` / `\(...\)` 与块级公式 `$$...$$` / `\[...\]`：
   - `<code>` 和 `<pre>` 中的 `$` 不会被解析为公式；
   - 普通正文里如需显示字面美元符号且避免误匹配，请转义为 `\$`（如 `\$100`）；
   - 渲染器在白名单净化后以 `trust: false` 执行 KaTeX，不开放 `\href`、`\htmlStyle` 等扩展命令；简单符号仍可直接用 Unicode（如 `∈`、`⊆`、`→`）与 `<sup>`/`<sub>`。
4. **隐私提醒**：公开讲义时，访客通过接口能获取到**原始 HTML 文件内容**。不要把私人批注、答案提示或敏感信息藏在 `<!-- HTML 注释 -->` 中。

## 3. 练习与模拟卷（`kind: "practice"` / `"mock"`）

章节练习与模拟卷使用同一套题目结构。练习允许在开始前按 `chapter` 和 `topic` 筛选，并支持逐题「查看解析」；模拟卷按数组原序出题并整体限时，交卷后统一显示解析。

### 最小示例

```json
{
  "minutes": 30,
  "questions": [
    {
      "chapter": "第一章 集合",
      "topic": "交集",
      "stem": "{1,2} 与 {2,3} 的交集是什么？",
      "options": ["{1}", "{2}", "{1,2,3}"],
      "answer": [1],
      "points": 5,
      "explanation": "只有 2 同时属于两个集合。"
    },
    {
      "chapter": "第一章 集合",
      "topic": "子集",
      "stem": "以下哪些是 {1,2} 的子集？",
      "options": ["{1}", "{2}", "{3}"],
      "answer": [0, 1],
      "points": 5,
      "explanation": "子集的每个元素都必须属于原集合。"
    }
  ]
}
```

> 章节练习（`practice`）不需要顶层的 `minutes` 字段；完整样例见 [practice.json](../examples/discrete/practice.json) 与 [mock.json](../examples/discrete/mock.json)。

### 字段规则与细节

| 字段 | 规则 |
| --- | --- |
| `questions` | 顶层数组，1–500 道题。 |
| `minutes` | 模拟卷必填，1–360 的整数（分钟）；章节练习忽略该字段。 |
| `chapter`、`topic` | 非空纯文本。同一份练习内请保持命名一致，否则筛选下拉框会出现多个重复分组。 |
| `stem`、`explanation` | 非空纯文本（不解析 HTML 或 Markdown），支持 `\n` 换行与本地 KaTeX 公式（`$...$`、`$$...$$`、`\(...\)`、`\[...\]`；JSON 中反斜杠须双写，如 `"\\frac{1}{2}"`）。 |
| `options` | 2–8 个非空纯文本字符串，同样支持 KaTeX 行内公式。界面会自动添加 `A. `、`B. `… 前缀，**请勿在选项文本中重复写字母序号**。 |
| `answer` | 至少 1 个、不重复的整数数组，从 `0` 开始（第二项为 `[1]`，第一和第三项为 `[0, 2]`）。1 项自动判定为单选，2 项及以上自动判定为多选。 |
| `points` | 1–100 的整数。多选题采用全对得分制，漏选、错选或未答均为 0 分。 |

## 4. 校验、预览与发布

修改或新增本地资料后，在项目根目录运行：

```sh
npm run check:content
```

核对终端输出的课程数与资料数是否符合预期。格式校验只能检查 JSON 结构、范围和文件存在性，**不能判断知识点与答案是否正确**——建议在浏览器打开讲义检查排版，试做单选和多选题核对选项、得分与解析。

| 当前运行环境 | 改完文件后的生效方式 |
| --- | --- |
| 单机 Node.js（`npm start`） | 保存到 `courses/` 目录后，刷新首页并重新打开资料即可 |
| 本地 Wrangler（`npm run cf:dev` 运行中） | 另开终端执行 `npm run build`，等 Functions 重载后刷新页面 |
| Cloudflare 线上站点 | 在包含完整 `courses/` 的电脑执行 `npm run deploy -- --project-name <项目名>`，发布后登录首页一次同步索引 |

### 与网页「在线资料」的关系

启用数据库资料模式时（单机默认开启，Cloudflare 需设 `DATABASE_MATERIALS=1`），也可以在网页点击「＋ 在线资料」直接粘贴或导入文件。正文保存在数据库中，单份上限 **50 万个 UTF-16 字符单元**。在线资料与本地文件使用不同的 ID 命名空间，互不覆盖。
