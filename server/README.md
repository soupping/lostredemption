# 失落救赎 · 服务器（Node + Express + SQLite）

单进程：托管 `web/` 静态前端 + 昵称登录/云存档 API。

## 本地运行

```bash
cd server
npm install
npm start          # http://localhost:3000
```

## 部署（VPS）

```bash
# 1. 上传项目（web/ + server/）
# 2. 安装依赖并启动（PM2 常驻）
cd server && npm install --omit=dev
npm i -g pm2
pm2 start server.js --name lost-redemption
pm2 save && pm2 startup

# 3. 反向代理 + HTTPS（可选，Nginx/Caddy 均可）
#    Nginx 示例：root 指到 web/，/api 反代到 127.0.0.1:3000
```

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | 3000 | 监听端口 |
| `HOST` | 0.0.0.0 | 监听地址（设 `127.0.0.1` 更安全：只允许本机/反代访问） |
| `SAVE_TTL_DAYS` | 30 | 存档保留天数；有档按最近存档时间，无档按创建时间；主页与手册显示实际配置 |
| `LOGIN_RATE_PER_MIN` | 10 | 登录/密码重置限速：同 IP 每分钟次数（需 Nginx 转发 X-Forwarded-For） |
| `TRUST_PROXY` | loopback | 反向代理信任；Docker 等非回环代理设 `1` |
| `GAME_DATA_DIR` | `server/data` | 可选：数据库目录，用于容器挂载、测试或多实例 |
| `HEALTH_DETAILS` | 未设置 | 设为 `1` 时健康检查附带玩家数、保留期与运行秒数 |

## API

```
POST /api/login   {nickname, password?}   → {ok, isNew, token, save?, savedAt?, ttlDays, recoveryCode?}
GET  /api/save    Header: X-Token         → {ok, save?, savedAt?, ttlDays}
PUT  /api/save    Header: X-Token  {save: "json串" | null}   → {ok, savedAt}（null=清档）
POST /api/password Header: X-Token {password} → {ok, recoveryCode}
POST /api/password/reset {nickname, recoveryCode} → {ok}（放弃旧档）
GET  /api/health                          → {ok}（设 HEALTH_DETAILS=1 才附带运行详情）
```

## 数据库

单文件 SQLite（Node 内置 `node:sqlite`，无需安装数据库软件）：`server/data/game.db`（WAL 模式，另有 `-wal`/`-shm`），首次启动自动创建，单表 `players`：

| 列 | 说明 |
|---|---|
| `id` | 自增主键 |
| `nickname` | 昵称（账号名，UNIQUE） |
| `created_at` / `last_seen` | 建号 / 最近登录时间 |
| `token` / `token_hash` | 旧令牌兼容列 / 当前登录令牌的 SHA-256 散列（登录即更换） |
| `save_json` / `saved_at` | 整局存档 JSON / 最近存档时间 |
| `pass_hash` / `pass_salt` | 密码 scrypt 哈希 + 随机盐（明文不落库） |
| `recovery_hash` | 恢复码 SHA-256 散列；恢复码本身只在设置密码时展示一次 |

查看：

```bash
apt-get install -y sqlite3   # 没有客户端时
cd server/data
sqlite3 game.db ".schema players"
sqlite3 game.db "SELECT id, nickname, saved_at FROM players;"
```

## 备份

运行中使用 SQLite 在线备份，不直接复制主文件或依次拷贝 WAL。停服后也可以完整备份实际数据目录。

```bash
cd server
install -d -m 700 /backup
node -e "const{DatabaseSync,backup}=require('node:sqlite');const d=new DatabaseSync(process.argv[1],{readOnly:true});backup(d,process.argv[2]).finally(()=>d.close());" "${GAME_DATA_DIR:-data}/game.db" "/backup/lr-$(date +%F-%H%M%S).db"
```

恢复时先停服并备份当前数据目录，把在线备份文件放入新目录并命名为 `game.db`，不要带入旧库的 `-wal` / `-shm` 文件，再重启。

## Docker（可选）

```bash
docker build -t lost-redemption -f server/Dockerfile .
docker run -d -p 3000:3000 -v lr-data:/app/server/data lost-redemption
```
