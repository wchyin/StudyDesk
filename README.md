# StudyDesk · 学习工作台

**一套可以指挥 AI 搭建、维护和扩展的个人学习工作台。**

> 帮我把这周的课堂笔记做成一份 HTML 讲义。按章节出 10 道题，下周考试前再组一套 45 分钟的模拟卷。保留上次的练习，先在本地给我看。

把仓库交给能读写文件、执行命令的 AI 助手，告诉它你想怎样学习。它可以根据你的材料建课、写讲义、组织题库、检查结果，也可以按你的习惯改界面、加功能、协助部署。你在浏览器里安排日程、记笔记、答题和复盘，决定哪些内容分享给同学。

工作台自带统一的课程目录、阅读器、答题页、日历和权限管理。讲义是普通 HTML，题库是 JSON。可以全程手写，也可以和 AI 轮流修改同一份文件。网站本身不调用模型，不需要 AI 密钥。

[指挥 AI 操作](docs/ai.md) · [手写资料与模板](docs/content.md) · [部署到 Cloudflare](docs/cloudflare.md) · [单机部署](docs/server.md) · [日常操作与分享](docs/usage.md) · [故障排查](docs/troubleshooting.md)

![学习工作台首页，展示今日任务、考试倒计时和课程资料](docs/images/home.png)

## 交给 AI 启动

在支持本地项目的 AI 编程助手里打开一个工作目录，直接发送下面这段话。如果已经下载仓库，就让它从当前项目开始。

```text
帮我在当前目录下安装 https://github.com/wchyin/StudyDesk.git 。
如果已有 StudyDesk 就复用它。先读 AGENTS.md 和 README.md，检查 Node.js 版本。
在本地启动示例，验证讲义和练习能打开，告诉我访问地址和密码文件的位置。
保留已有资料，不要在聊天中输出密码，也不要发布到公网。
```

之后可以让它[根据讲义出题、更新课程或改造工作台](docs/ai.md)。普通聊天工具也能按模板生成内容，由你把结果保存成文件。

## 自己在电脑上运行

安装 [Node.js 24](https://nodejs.org/) 和 Git。下面用 Node.js 自带的 SQLite 启动示例，无需 Cloudflare 账号、数据库服务或 AI 密钥。

```sh
git clone https://github.com/wchyin/StudyDesk.git
cd StudyDesk
npm run setup
npm run example
npm start
```

1. 用文本编辑器打开项目根目录的 `.dev.vars`，复制 `DESK_PASSWORD=` 后面的随机密码。再次运行 setup 会保留已有配置。
2. 打开 [本地工作台](http://127.0.0.1:8787)，输入密码。在「离散数学」下打开第一份讲义。
3. 修改 `courses/discrete/lesson.html`，保存后重新打开讲义。再点「第一单元 · 随堂练习」，选择章节和考点，做完点「结束练习」。
4. 想给同学看时，先按下方指南部署。局域网之外的同学无法访问你电脑的 127.0.0.1。

`npm run example` 只复制示例，跳过这一步即可从空站开始。

## 从一份讲义到一门课

```text
courses/discrete/
├── course.json      课程名、资料 ID、顺序和文件名
├── lesson.html      讲义正文，工作台负责排版
├── practice.json    按章节和考点筛选，逐题查看解析
└── mock.json        固定题序、倒计时、交卷和评分
```

- **用 AI 写资料** · 复制[提示词和完整样例](docs/content.md)，或让能操作文件的 AI 按 [AGENTS.md](AGENTS.md) 编辑。不同来源的题库共用一套答题界面。
- **安排复习** · 为同一门课添加多场考试、日程和笔记。日历有日、周、月三种视图，首页显示倒计时和待办。
- **选择性分享** · 一个站点由一人管理。课程名、单份资料、单场考试和考场分别授权。访客免登录，不能改你的数据。

| 日程日历 | 独立答题页 |
| --- | --- |
| [![周视图](docs/images/calendar.png)](docs/images/calendar.png) | [![限时模拟卷和答题卡](docs/images/quiz.png)](docs/images/quiz.png) |

## 选择部署方式

|  | [Cloudflare Pages + D1（推荐）](docs/cloudflare.md) | [Node.js + SQLite](docs/server.md) |
| --- | --- | --- |
| 适合 | 希望使用免费额度、无需维护服务器 | 已有服务器，或仅在本机使用 |
| 资料更新 | 本地修改，`npm run deploy` 通过 Wrangler 发布 | 直接读服务器上的文件，保存后重开 |
| 网页编辑入库 | 默认关闭，可选开启 | 默认开启，可与文件并用 |
| 持久化 | D1 保存索引、授权和个人数据。文件正文放在 Pages | SQLite 数据文件和课程目录，自行备份 |

**公开代码与个人数据分开。** `courses/`、密码、数据库和构建密钥默认由 Git 忽略。推送代码到 GitHub 不会同步个人资料。免费额度随访问量和账号用量变化，参见 [Pages 计量](https://developers.cloudflare.com/pages/functions/pricing/) 和 [D1 计量](https://developers.cloudflare.com/d1/platform/pricing/)。

## 当前边界

v0.1 支持基础 HTML 和单选、多选题。讲义会过滤脚本、样式和外部资源。模拟卷面向自测，公开题库会包含答案与解析。未提交的答题进度不会自动恢复。个人数据需联网保存，刷新可读取其他设备的修改。

开发与验证见 [需求与架构](docs/design.md) 和 [示例课程](examples/discrete)。运行 `npm test` 检查权限、判分和存储，运行 `npm run check:content` 检查本地资料。
