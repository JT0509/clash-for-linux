// ============================================================================
// Clash Verge Rev (Linux GUI) 全局扩展脚本 —— 双车道 AI 零漏网隔离
//
// 适用场景：Linux 侧使用 Clash Verge Rev 图形界面（而非 systemd CLI mihomo）
// 使用前只需将下方 JP_SUB_FILE_PATH 替换为本机副订阅（含日区家宽节点）的实际本地路径，
// 并确保 Clash Verge Rev 当前激活的为主订阅（含低共享美区节点的大流量订阅）。
//
// ⚠️ 不要把任何订阅 URL 或节点凭证写入公开仓库。
// ============================================================================

function main(config, profileName) {
  if (!config || typeof config !== "object") return config;

  // 请替换为 Linux 本机 Clash Verge profiles 目录中副订阅（含日本家宽）的相对路径：
  // ⚠️ Mihomo 要求 proxy-providers 的 path 必须位于配置主目录内（或 SAFE_PATHS 内），
  //    因此推荐使用相对路径 "./profiles/<副订阅UID>.yaml"（不要放在主目录外部）。
  const JP_SUB_FILE_PATH = "./profiles/REPLACE_WITH_JP_SUB_UID.yaml";

  const groups = Array.isArray(config["proxy-groups"]) ? config["proxy-groups"] : [];
  const mainGroupObj =
    groups.find((g) => g && (g.name === "🔰 选择节点" || g.name === "PROXY")) ||
    groups.find((g) => g && g.type === "select") ||
    groups[0];
  const mainGroup = (mainGroupObj && mainGroupObj.name) || "PROXY";

  // 仅在主订阅激活时注入（避免切到副订阅本身时循环引用或误分流）
  const hasUsMainNode = (config.proxies || []).some(
    (p) => p && /美国Z01|美国Z02/i.test(p.name || "")
  );
  if (!hasUsMainNode && !/ikuuu|main/i.test(profileName || "")) {
    return config;
  }

  const googleGroupName = "🇯🇵 Google / AGY 专属";

  // 1. 通过本地 proxy-providers 桥接副订阅日区节点（日本家宽置顶默认，1x 日区紧随备选）
  const providers =
    config["proxy-providers"] && typeof config["proxy-providers"] === "object"
      ? Object.assign({}, config["proxy-providers"])
      : {};
  providers.jp_res_primary = {
    type: "file",
    path: JP_SUB_FILE_PATH,
    filter: "日本家宽",
    "health-check": { enable: false },
  };
  providers.jp_res_fallback = {
    type: "file",
    path: JP_SUB_FILE_PATH,
    filter: "日本",
    "exclude-filter": "家宽",
    "health-check": { enable: false },
  };
  config["proxy-providers"] = providers;

  // 2. 顶部只新增一个自定义组：🇯🇵 Google / AGY 专属
  const filteredGroups = groups.filter(
    (g) => g && g.name !== googleGroupName && g.name !== "OpenAI 专属"
  );
  const googleGroup = {
    name: googleGroupName,
    type: "select",
    use: ["jp_res_primary", "jp_res_fallback"],
  };
  config["proxy-groups"] = [googleGroup, ...filteredGroups];

  const hasAdGroup = groups.some((g) => g && g.name === "🛑 拦截广告");
  const adPreserveRules = hasAdGroup
    ? [
        // 保留主订阅原有的 Google 广告追踪拦截，防止第三方网页广告白烧 3 倍日区家宽流量
        "DOMAIN-SUFFIX,doubleclick.com,🛑 拦截广告",
        "DOMAIN-SUFFIX,doubleclick.net,🛑 拦截广告",
        "DOMAIN-SUFFIX,googlesyndication.com,🛑 拦截广告",
        "DOMAIN-SUFFIX,googleadservices.com,🛑 拦截广告",
        "DOMAIN-SUFFIX,google-analytics.com,🛑 拦截广告",
      ]
    : [];

  // 3. 零漏网规则（插在规则表最顶部，局域网/环回最优先直连）
  const topRules = [
    // Layer 0: 本地回环、局域网与 IPv6 私有段直连（防止本地 MCP / IPC / 局域网服务被代理）
    "DOMAIN,localhost,DIRECT",
    "DOMAIN-SUFFIX,local,DIRECT",
    "DOMAIN-SUFFIX,lan,DIRECT",
    "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
    "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
    "IP-CIDR,100.64.0.0/10,DIRECT,no-resolve",
    "IP-CIDR,169.254.0.0/16,DIRECT,no-resolve",
    "IP-CIDR6,::1/128,DIRECT,no-resolve",
    "IP-CIDR6,fc00::/7,DIRECT,no-resolve",
    "IP-CIDR6,fe80::/10,DIRECT,no-resolve",

    // Layer 1: Linux Antigravity / Gemini 进程硬锁（language_server 按路径限定防误伤其他 IDE）
    `PROCESS-NAME,antigravity,${googleGroupName}`,
    `PROCESS-NAME,Antigravity,${googleGroupName}`,
    `PROCESS-NAME,agy-desktop-helper,${googleGroupName}`,
    `PROCESS-NAME,language_server_linux_x64,${googleGroupName}`,
    `PROCESS-NAME,language_server_linux_arm64,${googleGroupName}`,
    `PROCESS-PATH-REGEX,(?i)/antigravity/.*language_server,${googleGroupName}`,
    `PROCESS-NAME,gemini,${googleGroupName}`,

    // Layer 1.5: 浏览器侧恢复原有 Google 广告拦截（不干扰 Layer 1 客户端自身连接）
    ...adPreserveRules,

    // Layer 2: 官方全量 GeoSite 库
    `GEOSITE,google,${googleGroupName}`,
    `GEOSITE,youtube,${googleGroupName}`,

    // Layer 3: 显式补全 Google / AGY / DeepMind 域名
    `DOMAIN-SUFFIX,antigravity.google,${googleGroupName}`,
    `DOMAIN-SUFFIX,deepmind.google,${googleGroupName}`,
    `DOMAIN-SUFFIX,deepmind.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,ai.google.dev,${googleGroupName}`,
    `DOMAIN-SUFFIX,google.dev,${googleGroupName}`,
    `DOMAIN-SUFFIX,goog,${googleGroupName}`,
    `DOMAIN-SUFFIX,google,${googleGroupName}`,
    `DOMAIN-SUFFIX,google.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,googleapis.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,googleapis.cn,${googleGroupName}`,
    `DOMAIN-SUFFIX,gstatic.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,gstatic.cn,${googleGroupName}`,
    `DOMAIN-SUFFIX,googleusercontent.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,withgoogle.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,googlesource.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,gvt1.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,gvt2.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,gvt3.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,ggpht.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,1e100.net,${googleGroupName}`,
    `DOMAIN-SUFFIX,g.co,${googleGroupName}`,
    `DOMAIN-SUFFIX,recaptcha.net,${googleGroupName}`,
    `DOMAIN-SUFFIX,gmail.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,googlemail.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,youtube.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,youtu.be,${googleGroupName}`,
    `DOMAIN-SUFFIX,googlevideo.com,${googleGroupName}`,
    `DOMAIN-SUFFIX,ytimg.com,${googleGroupName}`,
    `DOMAIN-KEYWORD,google,${googleGroupName}`,

    // Layer 4: Google IP 与 AS15169 兜底
    `GEOIP,google,${googleGroupName},no-resolve`,
    `IP-ASN,15169,${googleGroupName},no-resolve`,

    // Layer 5: OpenAI / Codex 显式锚定主组（美区低共享节点）
    `GEOSITE,openai,${mainGroup}`,
    `DOMAIN-SUFFIX,chatgpt.com,${mainGroup}`,
    `DOMAIN-SUFFIX,openai.com,${mainGroup}`,
    `DOMAIN-SUFFIX,oaistatic.com,${mainGroup}`,
    `DOMAIN-SUFFIX,oaiusercontent.com,${mainGroup}`,
    `DOMAIN-SUFFIX,ai.com,${mainGroup}`,
    `DOMAIN-SUFFIX,sora.com,${mainGroup}`,
    `DOMAIN-SUFFIX,chatgpt.livekit.cloud,${mainGroup}`,
  ];

  config.rules = [...topRules, ...(Array.isArray(config.rules) ? config.rules : [])];
  return config;
}
