# 用 Wrangler 部署到 Cloudflare Pages + D1

[首页](../README.md) · [制作课程](content.md) · [排查问题](troubleshooting.md)

适合希望用免费额度托管个人工作台的用户。准备 Cloudflare 账号、Git、Node.js 24 和 npm。所有命令在项目根目录执行。使用 **Direct Upload**，从有完整资料的电脑发布，不需要 GitHub 访问令牌。

## 1. 在本地预览

已克隆仓库的用户从 `npm ci` 开始。已有个人资料时可以跳过示例命令。

```sh
git clone https://github.com/wchyin/StudyDesk.git
cd StudyDesk
npm ci
npm run setup
npm run example
npm run check:content
npm run cf:init
npm run cf:dev
```

终端出现 Ready 后打开显示的地址，通常是 http://127.0.0.1:8788 。在 `.dev.vars` 找到本地密码并登录，打开一份讲义和一道练习。按 Ctrl+C 停止服务。

`cf:init` 只对本地 D1 建表。单机 SQLite、本地 D1、生产 D1 三者独立。发布代码和文件不会上传本地计划、登录状态或公开设置。

## 2. 绑定自己的 D1

下面用 `my-study-desk` 作 Pages 项目名，用 `my-study-db` 作数据库名。请替换为自己的名字，特别是 Pages 名称需可用。

```sh
npx wrangler login
npx wrangler whoami
npx wrangler d1 create my-study-db --update-config=false
```

核对账号，保留命令输出的 database_id。打开 setup 生成的 `wrangler.jsonc`，修改三个值，绑定名 `DB` 保持不变。不要修改仓库中的示例配置。

```jsonc
{
  "name": "my-study-desk",
  "compatibility_date": "2026-01-01",
  "pages_build_output_dir": "./web",
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "my-study-db",
      "database_id": "替换成上一步的 UUID"
    }
  ]
}
```

如需额外开启网页编辑入库，在配置顶层加入 `"vars": { "DATABASE_MATERIALS": "1" }`。默认文件模式只把索引、授权、个人数据等写到 D1。密码单独设为 Secret。

## 3. 建表、设置登录密码并发布

以下操作会修改远端。先确认配置指向新数据库。Pages 项目只需创建一次。

```sh
npx wrangler d1 migrations apply DB --remote
npx wrangler pages project create my-study-desk --production-branch main
npx wrangler pages secret put DESK_PASSWORD --project-name my-study-desk
npm run deploy -- --project-name my-study-desk
```

在 secret put 的提示中粘贴独立的高强度随机密码（至少 16 位），保存在密码管理器中。不要用本地密码或把密码写进配置文件。项目的生产发布分支是 `main`，与 GitHub 上代码所在的分支相互独立。若已有 Pages 项目使用其他生产分支，请同步调整 package.json 中 deploy 的 `--branch`。

发布脚本先检查课程、构建加密资料，再把 web 和 Functions 一并发布。不要在面板里只拖入 web，也不要把整个仓库上传为静态目录。源文件不在 Git 里，直接从一份缺少 courses 的 Git 检出构建会缺失个人资料。

## 4. 检查上线结果

1. 打开 Wrangler 输出的生产地址，以生产密码登录一次，建立课程与资料索引。
2. 新建待办，刷新后确认数据仍在。
3. 无痕窗口访问 `https://你的域名/?share`，确认新站没有公开内容。
4. 公开一门课和一份讲义，从无痕窗口查看，检查自己的待办和笔记未出现。撤回后刷新，应看不到对应资料。

## 日常更新

- **改讲义**　先在完整的 `courses/` 里修改，执行 `npm run check:content` 核对文件数，再执行 `npm run deploy -- --project-name my-study-desk`。同一 ID 的资料沿用原授权，新增条目需登录后设置。
- **改密码**　重新执行 secret put，随后重新部署以应用设置，使用新密码登录。
- **升级代码**　先备份，再更新源码、执行 `npm ci` 和 `npm test`。检查 migrations 变更，有新迁移时先在本地验证，再对远端执行 migrations apply 并部署。
- **备份**　单独保管课程目录、部署配置和密码。先创建私有的 backups 目录，再执行 `npx wrangler d1 export DB --remote --output backups/desk.sql`。导出文件含私人数据，请勿提交。恢复时先用新的空库验证，避免覆盖线上记录。

静态界面通过 Pages 提供，目录查询、资料权限检查和交卷会调用 Functions。公开访问也可能消耗免费额度。参考 [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)、[Pages 配置](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)、[D1 命令](https://developers.cloudflare.com/d1/cli-commands/) 和 [免费额度](https://developers.cloudflare.com/pages/functions/pricing/)。
