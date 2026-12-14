# 双车道 AI 零漏网隔离交接说明（供 Linux 侧 Antigravity 阅读）

> **本文档同步自 Windows 侧实战排查与已验证方案（2026-12-14）。**
> Linux 侧 Antigravity (AGY) 接手本仓库进行同步部署前，请务必先完整通读本页，再向用户索取两条订阅链接并在本机落地，**绝不向公开仓库提交任何订阅链接、节点密码或真实出口 IP**。

---

## 一、背景与账号现状（Linux 侧 AGY 必须了解的硬前提）

用户有两个**相互独立**的 AI 账号，风险特征截然不同，因此**必须做严格双车道隔离**：

1. **Google / Antigravity (AGY) 账号**
   - **账号属性**：美区 Google 账号 + 日区支付资料 + 个人万事达卡正规渠道订阅（高权重优质付费账号）。
   - **绝对红线**：**必须确保 100% 零漏网走日区出口**，严禁同一 Google 账号在同一时间一边从美国访问 YouTube/Gmail/Chrome 同步、一边从日本访问 AGY/Gemini（跨国裂脑 IP 极易触发 Google 风控）。
   - **选定出口**：走用户的**副订阅（100G 永久流量包，后续不续订）**中的**日区家宽节点**（KDDI 原生住宅，远端默认优先走 IPv6，延迟约 `0.13s`；并保留同订阅下 1 倍普通日区节点作为备选）。

2. **OpenAI / ChatGPT Plus / Codex 账号**
   - **账号属性**：2026-12-12 新创建账号 + 菲区代充 Plus + 完成了实名年龄认证。
   - **历史故障复盘（Windows 侧 Codex 日志实证）**：
     - 此前因首晚高强度消耗 30% 周额度 + 次日在万人共享机场日区广播 IP 上并发跑高推理档并连撞 6 次 Cloudflare WebSocket `403`，触发了账号级软限流（连续 14 次 `server_overloaded` / `Selected model is at capacity`，固定 `300–370s` 退避冷却，连新建空白对话发 `"回复ok"` 也触发重连）。
     - **当前状态**：用户已于 2026-12-14 开始**静置冷却该 GPT 账号（≥24 小时）**。Linux 侧同步配置期间**请勿反复拿 Codex 发请求硬撞重试**，也**切勿再跨国乱切 Codex 节点**！
   - **选定出口**：与全部非 Google 日常流量一起，统一走用户的**主订阅（自动续费大流量池）**中实测最干净、极低共享的**原生美区 IEPL 节点**（`ping0.cc` 实测风控值约 `16% 纯净`、共享人数 `1–10 极好`，TLS 稳定约 `0.38–0.44s`）。

---

## 二、已验证的双车道架构（Windows 侧实测通过，Linux 侧等价复刻）

| 车道 | 对应策略组 | 走哪份订阅 | 覆盖流量范围 | 设计目的 |
| :--- | :--- | :--- | :--- | :--- |
| **直连优先层** | `DIRECT` / `国内网站` | 本地直连 | **Layer 0**（IPv4/IPv6 本地回环、`localhost`、`*.local`、`*.lan`、局域网/链路本地私网）优先于进程规则；底部保留 `GEOSITE,cn` + `GEOIP,CN` 国内直连 | 防止 IDE 本地 MCP/局域网调试被进程规则误拐，确保国内网站与宽带直连不被破坏 |
| **车道 1** | `🇯🇵 Google / AGY 专属` | **副订阅**（`jp_sub.yaml`，默认 `日本家宽`，备选 1x 日区） | **五重锁全覆盖**：AGY/Gemini 进程（`language_server` 按 `/antigravity/` 路径限定，防误伤其他 IDE）+ `GEOSITE,google` (1,080 条) + `GEOSITE,youtube` (178 条) + 现代 Google/DeepMind/AGY 域名补全 + `GEOIP,google` + `IP-ASN,15169`；同时在浏览器层保留 Google 广告追踪域拦截（`doubleclick`/`googlesyndication`/`googleadservices`/`google-analytics`） | 100% 防止 Google 账号裂脑漏网；避开主订阅高风险香港广播日区；阻断第三方网页广告避免白烧 3 倍 100G 永久包 |
| **车道 2** | `PROXY`（GUI 模式下为原主组） | **主订阅**（`main_sub.yaml`，固定选低共享原生美区节点） | `GEOSITE,openai` (25 条) + 7 条 Codex/OpenAI 核心域名显式锚定 + GitHub + 其余全部非 Google 日常外网流量 | 固定单一干净低共享美区稳住 Codex；日常大流量全走自动续费大流量池，不烧 100G 永久包 |

---

## 三、Linux 侧部署路径（二选一，切勿同时开启 CLI TUN 与 GUI TUN！）

### 路径 A：命令行 systemd `mihomo` 模式（推荐，与本仓库默认模式一致）

1. **确认基础环境与已有安装**：
   ```bash
   systemctl is-active mihomo || true
   ls -l /dev/net/tun
   ```
   若尚未安装 `mihomo`，先按 `CLAUDE.md` 执行 `MODE=cli sudo -E ./install.sh`。

2. **核对本机 Linux 下 Antigravity 真实进程名与路径**（重要！不同版本二进制名可能略有差异）：
   ```bash
   ps -eo comm,args | grep -iE 'antigravity|language_server|gemini|agy' | grep -v grep | sort -u
   ```
   核对输出是否已被 `config/config.dual-lane-ai.yaml` 的 `PROCESS-NAME` / `PROCESS-PATH-REGEX` 覆盖；若出现未收录的进程名，请先补充到 `/etc/mihomo/config.yaml` 的 Layer 1（保持在 Layer 0 局域网直连规则之后）再重载。

3. **交互式导入双订阅并自动校验启动**（输入不回显、不留历史、自动备份旧配置为 `.bak`）：
   ```bash
   sudo ./scripts/import-dual-lane.sh
   ```
   - 提示「主订阅」时：粘贴**自动续费大流量订阅（含低共享美区节点）**链接；
   - 提示「副订阅」时：粘贴**100G 永久流量包（含日本家宽节点）**链接。
   - 若用户已在本地提供 600 权限文件，也可用：
     ```bash
     sudo ./scripts/import-dual-lane.sh --main-url-file ./MAIN.local.txt --jp-url-file ./JP.local.txt
     ```

4. **通过面板或 API 确认两个策略组的实际选中项**：
   - `🇯🇵 Google / AGY 专属` → 默认自动落在 `日本家宽·AWSJP·3倍消耗`（可在面板确认）；
   - `PROXY` → 确认固定选在主订阅的低共享原生美区节点（如 `美国Z01 | IEPL | x1.5`，**不要选香港、不要选自动测速切换**）。

### 路径 B：Linux Clash Verge Rev GUI 模式

如果用户 Linux 桌面端使用的是 **Clash Verge Rev GUI**（且已停止 systemd `mihomo.service` 防止双 TUN 冲突）：
1. 在 Clash Verge Rev 中分别导入主订阅与副订阅，并**激活主订阅**；
2. 查找副订阅在 `~/.local/share/io.github.clash-verge-rev.clash-verge-rev/profiles/` 下的实际文件名；
3. 复制 `config/clash-verge-script.dual-lane-ai.js` 到 Clash Verge Rev 的 **全局扩展脚本（`Script.js`）**（⚠️ 切勿贴进 `Merge.yaml`！），并将 `JP_SUB_FILE_PATH` 改成副订阅在 `profiles/` 下的相对路径（如 `./profiles/<副订阅UID>.yaml`，满足 Mihomo 的 `SAFE_PATHS` 限制）后保存生效；
4. 在「代理」页核对 `🇯🇵 Google / AGY 专属` 选 `日本家宽`，主选择组选低共享美区节点；设置中仅保留 TUN 开启，关闭多余系统代理双开。

---

## 四、Linux 侧验收清单（必须逐项实测通过）

```bash
# 1. 内核配置与服务状态
sudo mihomo -t -d /etc/mihomo -f /etc/mihomo/config.yaml
systemctl is-active mihomo
ip link show mihomo

# 2. 验证车道 2（Codex / OpenAI / 常规外网 → 必须为美区 LAX，TLS ~0.35-0.45s）
curl -sS --max-time 8 --noproxy '*' https://chatgpt.com/cdn-cgi/trace | grep -E 'ip=|colo=|loc='
curl -sS --max-time 8 --noproxy '*' https://www.cloudflare.com/cdn-cgi/trace | grep -E 'ip=|colo=|loc='
curl -sS --max-time 8 --noproxy '*' https://api64.ipify.org; echo

# 3. 验证车道 1（Google / AGY / YouTube → 物理延迟应明显低于美区，为东京 ~0.13-0.3s 级，且绝不报错）
curl -sS -o /dev/null --max-time 8 --noproxy '*' -w "youtube TLS=%{time_appconnect}s HTTP=%{http_code}\n" https://www.youtube.com/generate_204
curl -sS -o /dev/null --max-time 8 --noproxy '*' -w "googleapis TLS=%{time_appconnect}s HTTP=%{http_code}\n" https://generativelanguage.googleapis.com/
curl -sS -o /dev/null --max-time 8 --noproxy '*' -w "accounts.google TLS=%{time_appconnect}s HTTP=%{http_code}\n" https://accounts.google.com/generate_204

# 4. 验证国内网站走本机直连（绝不能绕去美国或日本）
curl -sS --max-time 8 --noproxy '*' https://myip.ipip.net; echo
curl -sS --max-time 8 --noproxy '*' https://ip.3322.net; echo
curl -sS -o /dev/null --max-time 8 --noproxy '*' -w "baidu TLS=%{time_appconnect}s HTTP=%{http_code}\n" https://www.baidu.com

# 5. 验证仓库干净无凭证泄露
git status --short
```

---

## 五、已知风险与运维注意事项（请同步告知用户）

1. **日区家宽节点的底层双面性（最需留意）**：
   - 虽为 KDDI 原生住宅且远端自动优先走 IPv6，但实测 `ping0.cc` 标红 **10,000+ 人共享**，同节点 **IPv4 已被打到 18 分高风险且命中 `Firehol` + `Stop Forum Spam` 黑名单**，并且无法从本地 100% 强制远端服务器禁用 IPv4 回退。
   - Windows 侧实测发现 Google 内部对这颗共享家宽已出现轻度地理偏移（`youtube.com/premium` 返 `GL=US`，`googleapis.com` 偶发 `~1.0s` 抖动）；好在用户 AGY 账号本身是美区号+日区正规万事达付，美/日均在白名单内，但若后续发现延迟偏慢或想省流量，随时把 `🇯🇵 Google / AGY 专属` 切到备选的 `日本一区·AWS·1倍消耗` 即可。
2. **100G 永久流量包消耗控制**：
   - 为做到 Google 账号 100% 零跨区漏网，YouTube（178 条规则）也一并锁入了 `🇯🇵 Google / AGY 专属`（3 倍消耗）。日常开发用 AGY/查资料几乎不耗流量，但**请避免在这台机器上用 3 倍家宽长时间刷 4K YouTube**。
3. **Git 代理残留提醒**：
   - 如遇到 `git pull/push` 报 `Failed to connect to 127.0.0.1 port 7890`（Windows 侧曾遇到旧配置残留），检查 `git config --show-origin --get-regexp proxy` 并清理失效代理（TUN 模式下 git 可直接透传，无需额外配置旧端口）。
4. **Codex 静置策略**：
   - 配置切稳后不要马上高频测试 Codex，等满 24–48 小时冷却后再轻测 1 次；若 24h 后依然全模型 6 秒触发 300s `server_overloaded`，建议直接联系代充商家走售后，后续改用正规渠道订阅。
