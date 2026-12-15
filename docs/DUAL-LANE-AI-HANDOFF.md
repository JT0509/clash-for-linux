# 三车道 AI 熔断隔离与规则模式零 DNS 泄露交接说明（供 Linux 侧 Antigravity 阅读）

> **本文档同步自 Windows 侧实战排查与最新已验证方案（2026-12-15）。**
> Linux 侧 Antigravity (AGY) 接手本仓库进行同步部署前，请务必先完整通读本页，再向用户索取两条订阅链接并在本机落地，**绝不向公开仓库提交任何订阅链接、节点密码或真实出口 IP**。

---

## 一、背景与账号现状（Linux 侧 AGY 必须了解的硬前提）

用户有两个**相互独立**的 AI 账号，风险与网络需求不同，因此采用**三车道硬熔断隔离 + 规则模式三路防 DNS 泄露**：

1. **Google / Antigravity (AGY) 账号**
   - **账号属性**：美区 Google 账号 + 日区支付资料 + 个人万事达卡正规渠道订阅（高权重优质付费账号）。
   - **绝对红线**：**必须 100% 零漏网走日区出口并具备硬熔断（Kill-Switch）**——即使节点断流，也只能断连报错，绝不可回落到国内直连 IP 或美区 IP（2026-12-14 晚旧副订阅全线失效时，这套硬熔断成功拦截了全部 Google/AGY 请求，保护了账号零暴露）。
   - **最新选定出口（2026-12-15 升级）**：已淘汰原失效副订阅，改用新副订阅（如 `LiltPupu`）中的**日本 SoftBank 原生住宅家宽**（XBuding 99 分 S 级、`ping0.cc` 10% 极度纯净 + 1–10 共享），并通过 **`🇯🇵 日本家宽·双中转热备`** 在 `中转2` 与 `中转1`（实测同一落地 IP）之间做同 IP 自动故障转移，同时保留同订阅下的普通日区节点作为手动应急备选。

2. **OpenAI / ChatGPT Plus / Codex 账号**
   - **账号属性**：2026-12-12 新创建账号 + 菲区代充 Plus + 实名年龄认证（2026-12-14 起静置冷却 24–48 小时）。
   - **为何不直接塞进 SoftBank 日本家宽**：Windows 侧实测表明，新软银家宽虽纯净度 99 分无敌，但因底层属民用/蜂窝无线宽带，连 `chatgpt.com` 存在 20–40% 超时率与 `0.76s–5.2s` 抖动，会导致 Codex 长连接频繁重连；而主订阅（如 `iKuuu`）的**原生美区 IEPL 专线**实测 `16% 纯净` + `1–10 共享` 且 **10/10 零超时、TLS 稳在 `0.38s–0.44s`**。
   - **选定出口**：独立建组 **`🤖 Codex / OpenAI 专属`**（默认锁定主订阅美区 IEPL，无 `DIRECT`/无香港回落，且与日常外网组彻底解耦；下拉里保留日本家宽以备随时一键切换）。

---

## 二、已验证的三车道熔断架构（Windows 侧实测通过，Linux 侧等价复刻）

| 车道 | 对应策略组 | 走哪份订阅 | 覆盖流量范围 | 设计目的 |
| :--- | :--- | :--- | :--- | :--- |
| **直连优先层** | `DIRECT` / `国内网站` | 本地直连 | **Layer 0**（IPv4/IPv6 本地回环、`localhost`、`*.local`、`*.lan`、局域网/链路本地私网）优先于进程规则；底部保留 `GEOSITE,cn`（11 万+ 域名）+ `GEOIP,CN` 国内直连 | 防止 IDE 本地 MCP/局域网调试被误拐；确保国内网站走本地宽带秒开，绝不挤占日本家宽带宽 |
| **车道 1（硬熔断）** | `🇯🇵 Google / AGY 专属` | **副订阅**（`jp_sub.yaml`，默认 `🇯🇵 日本家宽·双中转热备`，备选普通日区） | **五重锁全覆盖**：AGY/Gemini 进程（`language_server` 按 `/antigravity/` 路径限定）+ `GEOSITE,google` (1,080) + `GEOSITE,youtube` (178) + 现代 Google/AGY 域名 + `GEOIP,google` + `IP-ASN,15169`；浏览器层保留 5 个 Google 广告追踪域拦截 | 100% 防 Google 账号跨区裂脑；无 `DIRECT`/美区回落；双中转同 IP 自动热备降断流；免广告脚本白占家宽带宽 |
| **车道 2（硬熔断）** | `🤖 Codex / OpenAI 专属` | **主订阅**（`main_sub.yaml` 美区 IEPL 专线，备选日本家宽） | `codex`/`Codex` 进程 + `GEOSITE,openai` (25) + 7 条 OpenAI/Codex 核心域名 | 极低共享 + 0 丢包专线稳住 Codex 长连接；与日常外网彻底解耦，无 `DIRECT`/香港回落 |
| **车道 3（纯日常）** | `PROXY`（GUI 下为原主组） | **主订阅**大流量池 | GitHub、浏览外网、下载等其余全部非 AI 海外流量 | 以后可随意切换香港/日本/新加坡/美国高速节点，完全不影响两大 AI |
| **DNS 三路防漏** | `dns.nameserver-policy` | 规则模式生效 | `geosite:cn,private` & 机场域名 → 国内加密 DoH；`geosite:google,youtube` → `#🇯🇵 Google / AGY 专属` `dns.google`；`geosite:openai` → `#🤖 Codex / OpenAI 专属` `cloudflare-dns`；默认 `nameserver` → `#PROXY` `cloudflare-dns`（**绝不混入国内 DNS**） | **彻底告别被迫开「全局模式」**：在规则模式下实测 `bash.ws` 实现 0 中国 DNS 泄露，同时国内网站秒开直连 |

---

## 三、Linux 侧部署路径（二选一，切勿同时开启 CLI TUN 与 GUI TUN！）

### 路径 A：命令行 systemd `mihomo` 模式（推荐，与本仓库默认模式一致）

1. **确认基础环境与已有安装**：
   ```bash
   systemctl is-active mihomo || true
   ls -l /dev/net/tun
   ```
   若尚未安装 `mihomo`，先按 `CLAUDE.md` 执行 `MODE=cli sudo -E ./install.sh`。

2. **核对本机 Linux 下 Antigravity / Codex 真实进程名与路径**：
   ```bash
   ps -eo comm,args | grep -iE 'antigravity|language_server|gemini|agy|codex' | grep -v grep | sort -u
   ```
   核对输出是否已被 `config/config.dual-lane-ai.yaml` 的 `PROCESS-NAME` / `PROCESS-PATH-REGEX` 覆盖；若有新增进程名，补充到 Layer 1（保持在 Layer 0 局域网直连之后）再重载。

3. **交互式导入双订阅并自动校验启动**（输入不回显、不留历史、自动备份旧配置为 `.bak`）：
   ```bash
   sudo ./scripts/import-dual-lane.sh
   ```
   - 提示「主订阅」时：粘贴**大流量高速专线主订阅（含低共享美区 IEPL 节点）**链接；
   - 提示「副订阅」时：粘贴**含日本 SoftBank 原生家宽的副订阅**链接。

4. **通过面板或 API 确认顶部 3 个策略组的选中项**：
   - `🇯🇵 Google / AGY 专属` → 默认自动落在 **`🇯🇵 日本家宽·双中转热备`**；
   - `🤖 Codex / OpenAI 专属` → 默认自动落在主订阅低共享美区 IEPL（如 `美国Z01 | IEPL`）；
   - `PROXY` → 任选高速节点，不影响两大 AI。

### 路径 B：Linux Clash Verge Rev GUI 模式

如果用户 Linux 桌面端使用的是 **Clash Verge Rev GUI**（且已停止 systemd `mihomo.service` 防止双 TUN 冲突）：
1. 在 Clash Verge Rev 中分别导入主订阅与副订阅，**推荐激活主订阅**（且**保留副订阅卡片不删**）；
2. 复制 `config/clash-verge-script.dual-lane-ai.js` 到 Clash Verge Rev 的 **全局扩展脚本（`Script.js`）**（⚠️ 切勿贴进 `Merge.yaml`！），把 `JP_SUB_FILE_PATH` 改为副订阅在 `profiles/` 下的相对路径 `./profiles/<副订阅UID>.yaml`；
3. **重要**：在 Clash Verge Rev 中**关闭全局及单订阅的「DNS 覆写」开关**（避免 Clash Verge 默认把国内 `doh.pub`/`alidns.com` 混进 `nameserver` 破坏脚本的零 DNS 泄露配置）；
4. 顶部保持 **「规则 (Rule)」** 模式 + 开启 TUN + 关闭多余系统代理。
5. **临时切换副订阅也受保护**：该脚本同时识别副订阅（如 `LiltPupu`），即使临时切去副订阅，也自动保持三车道硬熔断、清理订阅信息假节点并开启规则模式零 DNS 泄露。

---

## 四、Linux 侧验收清单（必须逐项实测通过）

```bash
# 1. 内核配置与服务状态
sudo mihomo -t -d /etc/mihomo -f /etc/mihomo/config.yaml
systemctl is-active mihomo
ip link show mihomo

# 2. 验证车道 2（Codex / OpenAI → 必须为美区 LAX，TLS ~0.35-0.55s）
curl -sS --max-time 8 --noproxy '*' https://chatgpt.com/cdn-cgi/trace | grep -E 'ip=|colo=|loc='

# 3. 验证车道 1（Google / AGY / YouTube → 日本软银家宽）
curl -sS -o /dev/null --max-time 10 --noproxy '*' -w "youtube TLS=%{time_appconnect}s HTTP=%{http_code}\n" https://www.youtube.com/generate_204
curl -sS -o /dev/null --max-time 10 --noproxy '*' -w "googleapis TLS=%{time_appconnect}s HTTP=%{http_code}\n" https://generativelanguage.googleapis.com/

# 4. 验证国内网站直连（必须返回本机国内宽带 IP，绝不绕去美国或日本）
curl -sS --max-time 8 --noproxy '*' https://myip.ipip.net; echo
curl -sS --max-time 8 --noproxy '*' https://ip.3322.net; echo
curl -sS -o /dev/null --max-time 8 --noproxy '*' -w "baidu TLS=%{time_appconnect}s HTTP=%{http_code}\n" https://www.baidu.com

# 5. 验证规则模式下 0 中国 DNS 泄露（bash.ws 返回列表里不应出现任何 CN / 阿里 / 腾讯 / 本地运营商 DNS）
TID=$((RANDOM * RANDOM % 8999999 + 1000000))
for i in 1 2 3 4; do curl -sS --max-time 4 --noproxy '*' "https://${i}.${TID}.bash.ws" >/dev/null 2>&1 || true; done
curl -sS --max-time 8 --noproxy '*' "https://bash.ws/dnsleak/test/${TID}?json"; echo

# 6. 验证仓库干净无凭证泄露
git status --short
```

---

## 五、订阅续费 / 更换与运维提醒

1. **同订阅续费并点击「更新订阅」**：**无需重新设置**。Clash Verge / `import-dual-lane.sh` 会原地更新同一文件，UID 与路径不变，三车道熔断与 DNS 防漏自动继续生效。
2. **订阅到期更换为全新机场**：若换了新机场（新导入订阅会产生新 UID，且节点命名规则可能不再含 `日本家宽`/`美国Z01`），需更新 `JP_SUB_FILE_PATH`（或重跑 `import-dual-lane.sh`）并核对节点过滤关键字。
3. **日家宽物理特性提醒**：日本 SoftBank 原生家宽纯净度极高，但偶发高延迟/超时属民用无线接入的物理特性；已通过退掉全局模式 + 双中转同 IP 自动故障转移大幅缓解；若某天家宽彻底断流，可在 `🇯🇵 Google / AGY 专属` 下拉里手动切同订阅的 `日本01–04` 应急。
4. **Git 代理残留提醒**：若 `git pull/push` 报 `127.0.0.1:7890` 拒连，清理 `git config --show-origin --get-regexp proxy` 中的旧代理即可。
