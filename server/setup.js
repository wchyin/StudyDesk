import { existsSync, writeFileSync, copyFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if (!existsSync('.dev.vars'))
  writeFileSync('.dev.vars', 'DESK_PASSWORD=' + randomBytes(20).toString('base64url') + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
if (!existsSync('wrangler.jsonc')) copyFileSync('wrangler.example.jsonc', 'wrangler.jsonc');
console.log('本地配置已就绪。登录密码见 .dev.vars，勿上传。');
