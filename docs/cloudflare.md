# 用 Wrangler 部署到 Cloudflare Pages + D1

[首页](../README.md) · [课程文件格式](content.md) · [常见问题](troubleshooting.md)

适合希望利用免费额度、免运维托管个人学习工作台的用户。开始前请准备 Cloudflare 账号、Git、Node.js 24 与 npm。以下所有命令均在项目根目录执行。

本方案采用 Wrangler **Direct Upload**，直接从存有完整课程源文件的电脑构建并发布，无需 GitHub 访问令牌，也不会把私有课程上传到 Git 仓库。

## 1. 本地预览（Wrangler + 本地 D1）

已克隆仓库可直接从 `npm ci` 开始。如需体验演示课，可在校验前执行一次 `npm run example`。

```sh
git clone https://github.com/wchyin/StudyDesk.git
cd StudyDesk
npm ci
npm run setup
npm run check:content
npm run cf:init
npm run cf:dev
```

终端显示 `Ready` 后，打开输出的地址（通常为 `http://127.0.0.1:8788`），用项目根目录 `.dev.vars` 中的密码登录，确认首页正常加载。若已有课程，打开一份讲义和一套练习复核渲染与答题。按 `Ctrl+C` 停止服务。

> `npm run cf:init` 只初始化本地 D1 表结构。单机 SQLite、本地 D1 与线上生产 D1 三套数据库彼此独立；部署代码与加密资料不会上传本地待办、登录状态或公开授权设置。

## 2. 创建并绑定远端 D1 数据库

下面以 `my-study-desk` 作为 Pages 项目名、`my-study-db` 作为 D1 数据库名，请替换为你自己的名称（Pages 项目名需全局可用）。

```sh
npx wrangler login
npx wrangler whoami
npx wrangler d1 create my-study-db --update-config=false
```

确认登录账号无误，记下命令输出的 `database_id`。编辑 `npm run setup` 生成的本地 `wrangler.jsonc`，替换下面三个字段（`binding` 必须保持为 `"DB"`，不要修改仓库里的 `wrangler.example.jsonc`）：

```jsonc
{
  "name": "my-study-desk",
  "compatibility_date": "2026-01-01",
  "pages_build_output_dir": "./web",
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "my-study-db",
      "database_id": "替换为上一步输出的 UUID"
    }
  ]
}
```

- 默认仅启用本地文件模式（D1 只保存课程索引、公开授权与个人数据）。如需同时开启网页「＋ 在线资料」入库，在顶层添加 `"vars": { "DATABASE_MATERIALS": "1" }`。
- 登录密码不要写进 `wrangler.jsonc`，下一步会通过 Pages Secret 单独配置。

## 3. 初始化远端库、设置密码并发布

以下步骤会修改 Cloudflare 远端资源，请确认 `wrangler.jsonc` 指向正确的数据库。Pages 项目只需创建一次：

```sh
npx wrangler d1 migrations apply DB --remote
npx wrangler pages project create my-study-desk --production-branch main
npx wrangler pages secret put DESK_PASSWORD --project-name my-study-desk
npm run deploy -- --project-name my-study-desk
```

- 执行 `secret put` 时，粘贴一个**独立的至少 16 位高强度随机密码**并存进密码管理器，不要复用本地 `.dev.vars` 密码。
- 默认生产分支为 `main`（与 GitHub 仓库分支无关）。如果已有 Pages 项目使用其他生产分支，请同步修改 `package.json` 中 `deploy` 脚本的 `--branch` 参数。
- `npm run deploy` 会先校验课程、逐文件加密生成密文与服务端解密元数据，再连同 `web/` 和 `functions/` 一并发布。**不要在控制台手工拖入 `web/`，也不要在缺少本地 `courses/` 的机器或纯净 Git 检出中部署**，否则会丢失个人课程资料。

## 4. 上线验收清单

1. 打开 Wrangler 输出的生产地址，用生产密码登录一次，触发课程与资料索引同步。
2. 新建一条测试待办，刷新页面确认已写入生产 D1（验证完可删除）。
3. 用无痕/未登录窗口访问 `https://<你的域名>/?share`，确认新站默认没有任何公开内容。
4. 临时公开一门课和一份讲义，在无痕窗口验证可见且未泄露待办与笔记；随后撤回公开并刷新，确认无法再访问。

## 5. 日常维护

- **修改或新增讲义/题库**：在本地完整 `courses/` 目录改好后，运行 `npm run check:content` 核对课程与资料数量，确认无误再执行 `npm run deploy -- --project-name my-study-desk`。同 ID 资料自动沿用原授权与成绩，新增条目需登录后决定是否公开。（本地 `cf:dev` 预览运行中只需运行 `npm run build` 即可重载。）
- **更换登录密码**：重新执行 `npx wrangler pages secret put DESK_PASSWORD --project-name my-study-desk`，再执行一次部署使新 Secret 生效，随后用新密码登录。
- **升级项目代码**：先备份远端数据库，更新代码后运行 `npm ci` 与 `npm test`。若 `migrations/` 有新增迁移，先在本地验证，再对远端运行 `npx wrangler d1 migrations apply DB --remote` 并重新部署。
- **备份与恢复**：单独妥善保管 `courses/`、`wrangler.jsonc` 与密码。备份远端 D1 时先建立被 Git 忽略的 `backups/` 目录，再运行：

  ```sh
  npx wrangler d1 export DB --remote --output backups/desk.sql
  ```

  导出文件包含个人数据，严禁提交到仓库。恢复时先在新的空库演练验证，切勿直接覆盖线上数据。

## 参考文档

静态页面由 Pages 分发，目录查询、权限校验、资料解密与交卷会调用 Pages Functions（公开分享页访问也会计入用量）。参考官方文档：[Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)、[Pages Wrangler 配置](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)、[D1 CLI 命令](https://developers.cloudflare.com/d1/cli-commands/)、[Pages Functions 计量](https://developers.cloudflare.com/pages/functions/pricing/)。
