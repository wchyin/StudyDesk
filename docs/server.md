# 单机运行与服务器部署

[首页](../README.md) · [日常操作与分享](usage.md) · [常见问题](troubleshooting.md)

单机版直接使用 Node.js 24 提供网页与接口服务，数据保存在本机内置的 SQLite 中，无需单独安装 SQLite 数据库或 Wrangler。

## 1. 本机直接运行

```sh
git clone https://github.com/wchyin/StudyDesk.git
cd StudyDesk
npm run setup
npm start
```

在同一台电脑打开 `http://127.0.0.1:8787`，使用项目根目录 `.dev.vars` 中的 `DESK_PASSWORD` 登录。请保留 `127.0.0.1`，改用 `localhost` 会因为与默认 `ORIGIN` 不一致而导致同源校验失败。按 `Ctrl+C` 停止服务。

### 环境变量一览

可在 `.dev.vars` 或系统环境变量中配置，修改后重启服务生效（切勿把 `.dev.vars` 放进 `web/`）：

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `DESK_PASSWORD` | `setup` 随机生成 | 站点登录密码，至少 16 位字符 |
| `HOST` | `127.0.0.1` | 监听地址 |
| `PORT` | `8787` | 监听端口 |
| `ORIGIN` | `http://127.0.0.1:<PORT>` | 浏览器实际访问的源（含协议、域名及非默认端口，不含路径与末尾斜杠） |
| `DATA_DIR` | `private` | SQLite 数据目录，服务进程需具备读写权限 |
| `DATABASE_MATERIALS` | `1` | 设为 `0` 时关闭网页在线资料入库并隐藏数据库资料，本地 `courses/` 仍可用 |

## 2. Linux 服务器部署示例

以下示例假定代码位于 `/opt/StudyDesk`，已安装 Node.js 24（用 `command -v node` 核对路径），并以具备项目读取权限的专用用户 `studydesk` 运行。将个人课程复制到服务器的 `courses/` 后，先执行 `npm run check:content` 验证清单。

### 创建私有环境配置文件

将配置写入 `/etc/studydesk.env`，并将权限限制为仅服务用户可读（例如 `chmod 600`），务必替换示例域名和密码：

```dotenv
DESK_PASSWORD=替换为独立的至少16位强随机密码
ORIGIN=https://study.example.org
HOST=127.0.0.1
PORT=8787
DATA_DIR=/var/lib/studydesk
DATABASE_MATERIALS=1
```

### 配置 systemd 托管

创建 `/etc/systemd/system/studydesk.service`：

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

启用并检查服务状态：

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now studydesk
sudo systemctl status studydesk
```

### 配置 HTTPS 反向代理

用反向代理将公网 HTTPS 流量转发至 `127.0.0.1:8787`。以已配置 DNS 的 Caddy 为例，在 `Caddyfile` 中加入：

```caddyfile
study.example.org {
    reverse_proxy 127.0.0.1:8787
}
```

**代理配置注意事项**：

- 严禁对外暴露项目根目录，也不要缓存 `/api/*` 响应。
- 单机版按直连来源地址（`req.socket.remoteAddress`）统计登录失败次数；经本机反向代理转发后，不同访客可能共用同一 15 分钟限速额度。
- 上线后请用公网域名测试登录、保存、刷新以及无痕窗口下的 `/?share` 隐私隔离。

## 3. 备份、恢复与升级

1. **备份**：先停止服务，再完整复制 `DATA_DIR`（需一并保留 `desk.sqlite` 及可能存在的 `-wal`、`-shm` 配套文件），同时备份 `courses/` 与环境配置文件。备份副本请存放在 Git 工作目录之外。
2. **恢复**：先保留现有目录作为回退点，将备份还原到新的 `DATA_DIR`，确认服务用户有读写权限。用对应版本代码启动后，核对课程、任务、成绩与公开页。
3. **更新**：
   - 仅更新 `courses/` 中的讲义或题库时，保存后直接在浏览器刷新并重开资料即可，无需重启服务。
   - 升级程序代码前先备份，拉取新代码后运行 `npm test`，再重启服务并查看日志。
   - 单机 SQLite 与 Cloudflare D1 之间没有自动同步，切换部署方式不会自动迁移原有个人数据。
