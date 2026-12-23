# StudyDesk · 学习工作台

**一个能和 AI Agent 一起维护的个人学习工作台。**

把项目目录交给能读写文件、执行命令的 AI Agent，直接告诉它你想学什么、哪里没弄懂，或者希望工作台怎样配合你的复习习惯。Agent 会按照 [AGENTS.md](AGENTS.md) 中的约定了解已有课程、整理讲义与题库、校验格式并在本地预览；你也可以随时接手，直接编辑普通 HTML 讲义和 JSON 题库。

在浏览器里安排复习日程、阅读讲义、刷题自测与复盘。所有课程与学习数据默认私有，公开范围按需逐项授权。网站本身完全独立运行，不调用任何模型 API。

[课程文件格式](docs/content.md) · [日常操作与分享](docs/usage.md) · [部署到 Cloudflare](docs/cloudflare.md) · [单机部署](docs/server.md) · [常见问题](docs/troubleshooting.md) · [需求与设计](docs/design.md)

![学习工作台首页，展示今日任务、考试倒计时和课程资料](docs/images/home.png)

## 5 分钟在本地跑起来

需要 [Node.js 24](https://nodejs.org/) 和 Git。下面用 Node.js 内置 SQLite 启动空白工作台，无需 Cloudflare 账号、外部数据库或 AI 密钥：

```sh
git clone https://github.com/wchyin/StudyDesk.git
cd StudyDesk
npm run setup
npm start
```

1. 打开项目根目录生成的 `.dev.vars`，复制 `DESK_PASSWORD=` 后的随机密码（重复运行 `npm run setup` 会保留已有配置）。
2. 在浏览器访问 [http://127.0.0.1:8787](http://127.0.0.1:8787) 并登录（请使用 `127.0.0.1`，改为 `localhost` 会触发同源校验失败）。登录之后可以在网页建课，也可以直接从 `courses/` 目录维护课程文件。
3. 想先体验完整效果，可另开终端执行 `npm run example` 导入「离散数学」演示课，刷新首页即可查看。演示课不会覆盖已有同名目录，也不会限制你的课程结构。

## 按自己的节奏学习

- **人机共编资料**：每门课由一份 `course.json` 清单组织，讲义是纯 HTML 正文，题库是纯 JSON。你和 Agent 可以交替修改同一份文件；章节练习支持按章节与考点自由组题，模拟卷支持限时、答题卡跳题与交卷统一解析。
- **日程与考前规划**：一门课可添加多场考试、日程待办与私人笔记。日历支持日、周、月三种视图与未排期待办池，首页实时展示考试倒计时、今日待办和每日一语。
- **逐层可控分享**：整个站点由本人管理。课程名称、单场考试、考场地点、单份资料分别开关授权；撤回课程公开会自动清除其下全部考试和资料的公开状态。访客免登录即可查阅和自测，无法修改你的数据。

| 日程日历 | 独立答题页 |
| --- | --- |
| [![周视图](docs/images/calendar.png)](docs/images/calendar.png) | [![限时模拟卷和答题卡](docs/images/quiz.png)](docs/images/quiz.png) |

## 选择部署方式

| 维度 | [Cloudflare Pages + D1（推荐）](docs/cloudflare.md) | [Node.js + SQLite（单机 / 自建服务器）](docs/server.md) |
| --- | --- | --- |
| 适用场景 | 希望使用免费额度、免运维托管 | 仅本机使用，或已有 Linux 服务器 |
| 更新本地资料 | 本地修改并校验后，通过 `npm run deploy` 发布 | 直接读写服务器 `courses/`，保存后刷新即可 |
| 网页在线编辑入库 | 默认关闭，可设 `DATABASE_MATERIALS=1` 开启 | 默认开启，可与本地文件并存 |
| 数据持久化 | D1 存索引、权限与个人数据；Pages 存加密后的文件密文 | 本地 SQLite 数据库文件与 `courses/` 目录，自行备份 |

**代码仓库与个人数据分离。** `courses/`、`.dev.vars`、`wrangler.jsonc`、`private/`、`server/generated.js` 和 `web/course-data/` 默认均在 `.gitignore` 中，推送代码到 GitHub 不会上传你的私密资料或密码。Cloudflare 免费额度随请求量与账号用量变化，参见 [Pages Functions 计量](https://developers.cloudflare.com/pages/functions/pricing/) 与 [D1 计量](https://developers.cloudflare.com/d1/platform/pricing/)。

## 当前边界（v0.1）

- **内容格式**：支持安全子集的 HTML 正文、单选/多选 JSON 题库，以及本地离线 KaTeX 数学公式（`$...$` / `$$...$$`）；讲义阅读器会过滤脚本、样式、属性及不支持的标签（详见 [课程文件格式](docs/content.md)）。
- **测验定位**：模拟卷面向个人自测，公开题库会在浏览器侧加载答案与解析，不用于正式监考；未提交的答题进度刷新后不会自动恢复。
- **数据同步**：个人数据需联网保存，跨设备修改后点「刷新」即可获取最新版本；不同部署环境之间的数据库相互独立。

## 开发与校验

架构与权限设计见 [需求与设计](docs/design.md)，完整课程样例见 [examples/discrete](examples/discrete)。

- `npm run check:content`：校验本地 `courses/` 清单与所有题库格式
- `npm test`：运行权限隔离、双存储、判分与撤回测试
