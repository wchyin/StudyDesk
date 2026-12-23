# 单机运行与服务器部署

[首页](../README.md) · [操作指南](usage.md) · [常见问题](troubleshooting.md)

单机版由 Node.js 24 提供网站和接口，SQLite 保存在本机。无需单独安装 SQLite 或运行 Wrangler。

## 本机体验

```sh
git clone https://github.com/wchyin/StudyDesk.git
cd StudyDesk
npm run setup
npm run example
npm start
```

在同一台电脑访问 http://127.0.0.1:8787 。以项目根目录 `.dev.vars` 内的随机密码登录。使用这个地址时请保留 127.0.0.1，改用 localhost 会导致来源检查失败。Ctrl+C 停服。

| 配置 | 默认值 | 用途 |
| --- | --- | --- |
| DESK_PASSWORD | setup 随机生成 | 私人登录密码，至少 16 位 |
| HOST | 127.0.0.1 | 监听地址 |
| PORT | 8787 | 监听端口 |
| ORIGIN | http://127.0.0.1:8787 | 浏览器访问的源，含协议和必要端口，无路径或末尾斜杠。默认值随 PORT 调整 |
| DATA_DIR | private | 数据库目录，需可写 |
| DATABASE_MATERIALS | 1 | 设为 0 可隐藏数据库资料并禁用网页入库，本地文件仍可用 |

可编辑 `.dev.vars` 或使用进程环境变量，修改后重启。不要把 `.dev.vars` 放入 web。

## Linux 服务器示例

以下假定项目位于 `/opt/StudyDesk`，已安装 Node.js 24，使用具有项目读取权限的专用用户 `studydesk`。确认 `command -v node` 输出与启动命令一致。将自己的课程源文件复制到服务器的 `courses/`，运行 `npm run check:content`。

将运行配置放到服务器私有位置，例如 `/etc/studydesk.env`，限制读取权限。示例中的域名与密码必须替换。

```dotenv
DESK_PASSWORD=替换为独立的强随机密码
ORIGIN=https://study.example.org
HOST=127.0.0.1
PORT=8787
DATA_DIR=/var/lib/studydesk
DATABASE_MATERIALS=1
```

使用 systemd 的机器可创建 `/etc/systemd/system/studydesk.service`。

```ini
[Unit]
Description=StudyDesk
After=network.target

[Service]
User=studydesk
WorkingDirectory=/opt/StudyDesk
EnvironmentFile=/etc/studydesk.env
StateDirectory=studydesk
ExecStart=/usr/bin/node server/node.js
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now studydesk
sudo systemctl status studydesk
```

通过 HTTPS 反向代理转发到 `127.0.0.1:8787`。例如使用已配置 DNS 的 Caddy，在 Caddyfile 中为你的域名添加站点。

```caddyfile
study.example.org {
    reverse_proxy 127.0.0.1:8787
}
```

不要在代理中开放项目根目录或缓存 `/api/*`。当前单机版按直连地址限制登录尝试，反向代理后的访客可能共用这一限额。访问公网地址测试登录、保存、刷新和无痕窗口隐私。

## 备份、恢复和更新

1. 停止服务后复制整个 DATA_DIR，保留 `desk.sqlite` 及可能存在的 WAL 等配套文件。同时备份 `courses/` 和环境配置。将副本保存在 Git 工作目录之外。
2. 恢复前先保留当前目录，复制备份到新的 DATA_DIR，检查服务用户读写权限。用同一版本程序启动并核对课程、任务、成绩、公开页。
3. 仅修改讲义时重开资料即可。更新代码前先备份，运行 `npm test`，重启并查看服务日志。单机与 D1 没有自动同步，换部署方式时不要直接假设原数据已经迁入。
