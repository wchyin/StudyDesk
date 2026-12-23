# v0.1 需求与设计

[首页](../README.md) · [课程文件格式](content.md) · [Cloudflare 部署](cloudflare.md) · [单机部署](server.md)

## 使用场景与验收标准

| 编号 | 场景 | 验收条件 |
| --- | --- | --- |
| R1 | 单人维护工作台 | 首次部署时无任何公开内容；未登录访问个人数据返回 `401`，退出后会话立即失效。 |
| R2 | 课程与考试管理 | 一门课程可关联多场考试与多份资料；改课名后日历、笔记和资料仍归属同一课程；存在关联记录的课程禁止直接删除。 |
| R3 | 每日学习计划 | 任务可独立（通用）或关联课程，支持待安排（无日期）、全天和具体时段；首页与日/周/月日历共享同一份任务；每日一语按浏览器本地日期每天一条。 |
| R4 | 资料生产与校验 | 本地文件通过清单组织与发布，可选开启网页在线资料入库；两种来源共用阅读器与答题页，题库格式不合法时阻止构建或保存。 |
| R5 | 练习与模拟卷 | 章节练习支持按章节与考点筛选并逐题查看解析；模拟卷按原序限时，交卷后统一展示解析；两种模式共用单选、多选与评分逻辑。 |
| R6 | 逐层可控分享 | 课名、单场考试、考场地点、单份资料逐层授权；撤回后访问原资料返回 `404`；重新公开课程不会自动恢复此前已清除的子项授权。 |
| R7 | 双部署形态 | Cloudflare Pages + D1 为推荐托管方式，Node.js + SQLite 单机版无需 Cloudflare 账号；两端均支持完整的登录、建课、作答与撤回流程。 |

## 权限边界

| 数据类型 | 站点主人（已登录） | 访客（`/?share` 免登录） |
| --- | --- | --- |
| 课程 | 完整管理 | 仅见已公开的课程名称 |
| 考试 | 完整管理 | 课程与该考试均公开时显示名称、日期与时段；勾选后才显示考场地点 |
| 资料 | 完整管理 | 课程与该份资料均公开时可读取完整内容 |
| 任务、笔记、每日一语、成绩与作答记录 | 完全私有 | 无任何读取或写入接口 |
| 访客答题 | 不记录 | 仅在当前打开的浏览器页面内本地判分 |

个人视图与公开页使用完全隔离的查询路径：即使当前浏览器已登录，访问公开页（`/?share`）也只调用 `GET /api/public`。撤回公开只阻止后续访问，无法收回访客已保存的本地副本；模拟卷面向个人自测，题目与答案会发往浏览器，不适用于正式监考。

## 系统架构与模块分工

```text
web/                        原生 ES 模块前端（首页、日历、讲义阅读、答题）
  │ 同源 HTTP（GET /api/public, POST /api/desk）
  ├── functions/api/[[path]].js + server/pages-files.js   Cloudflare Pages Functions + D1
  └── server/node.js                                       Node.js 24 HTTP + node:sqlite
           │
      server/api.js         双端共用核心（认证、校验、授权、读写、判分）
           │
      migrations/           SQLite / D1 共用表结构与触发器
```

首版坚持**浏览器原生 ES 模块、零前端构建步骤、零运行时外部依赖**。视觉延续米白纸感底色、深绿主操作色、书本插画、暖色每日一语卡片与移动端单列自适应布局；日历直接读取任务与考试数据，不额外复制日程副本。

| 模块 | 职责 |
| --- | --- |
| `web/app.js`、`web/calendar.js`、`web/quiz.js` | 首页工作台、日/周/月日程视图、独立答题页。 |
| `web/reader.js`、`web/math.js` | HTML 白名单净化阅读器（`<iframe sandbox="">`）、本地 KaTeX 数学公式按需渲染（`web/vendor/katex/`）与练习/模拟卷交互界面。 |
| `web/quiz-model.js` | 浏览器与服务端共用的题库 Schema 校验（`parseQuiz`）与评分（`grade`）。 |
| `server/api.js` | 运行时无关的接口核心（仅用标准 Web API，不依赖 Node 专属模块），负责认证、校验、读写、授权与判分。 |
| `server/files.js`、`server/inventory.js` | 扫描与校验 `courses/<目录>/course.json` 及资料文件；提供只读本地课程清单输出。 |
| `server/build.js`、`server/pages-files.js` | 构建期逐文件加密生成 `web/course-data/*.bin` 与 `server/generated.js`；运行期鉴权后从 `ASSETS` 读取密文并解密。 |
| `server/node.js` | 单机 HTTP 服务，内置 SQLite（`PRAGMA foreign_keys=ON; journal_mode=WAL`）并实时读取本地 `courses/`。 |
| `migrations/0001_init.sql` | 建表、索引与 `revoke_course` 触发器。 |
| `tests/workflow.test.js` | 覆盖单/多选判分、权限隔离、乐观并发、双资料源与撤回级联的自动化测试。 |

## 数据模型与安全机制

- **关联与乐观并发**：`courses` 通过稳定 ID 关联 `exams`、`resources`、`notes` 及可选的 `tasks`。所有业务表均使用整数 `rev` 做乐观锁并发校验（冲突返回 `409`）。删除数据库资料会通过外键 `ON DELETE CASCADE` 同步删除对应 `scores`；取消课程公开时，`revoke_course` 触发器自动将该课所有已公开考试和资料重置为私有。
- **同源校验与会话安全**：`POST /api/desk` 校验 `Origin` 同源头与 `Content-Type: application/json`，请求体上限 1.8 MB。会话凭证存于 `HttpOnly; SameSite=Strict` Cookie（HTTPS 下附加 `Secure`），有效期 7 天，服务端只存 `SHA-256(DESK_PASSWORD + token)`；退出立即撤销会话。登录失败按客户端 IP 哈希限速（15 分钟窗口内最多 6 次失败）。
- **内容安全与静态密文**：
  - 静态页面响应统一附带严格 CSP（`web/_headers` 与 `server/node.js` 保持一致），讲义正文先在主线程完成标签白名单净化，再按需用本地 KaTeX（`trust: false`）渲染数学公式，最终放入无脚本权限的 `<iframe sandbox="">` 展示；仅 `/vendor/katex/fonts/*` 附带 `Access-Control-Allow-Origin: *` 以便沙箱 iframe 加载本地公式字体。
  - Node.js 单机版直接从 `courses/` 读原文件；Cloudflare Pages 的静态目录本身对外可寻址，因此 `server/build.js` 在构建期为每份文件生成随机 AES-256-GCM 密钥与 IV，仅将密文写入 `web/course-data/`，密钥留在仅服务端打包的 `server/generated.js` 中。每次构建都会重新生成随机文件名与密文。
  - 本地资料在数据库中的 `content` 始终为空字符串，且每次交卷都会比对当前文件内容 SHA-256 摘要，防止基于过期题库提交成绩。

## 后续演进方向

长期刷题统计与错题本、更多题型（填空/简答等，扩展时先补 `web/quiz-model.js` 与测试再扩展渲染器）、离线变更队列以及跨部署数据迁移留待后续版本。核心代码不耦合任何特定学校、学期或学科。
