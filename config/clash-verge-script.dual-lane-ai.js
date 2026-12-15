// ============================================================================
// Clash Verge Rev (Linux GUI) 全局扩展脚本 —— 双订阅三车道熔断 + 规则模式零 DNS 泄露
//
// 适用场景：Linux 侧使用 Clash Verge Rev 图形界面（而非 systemd CLI mihomo）
// 支持同时保护主订阅（如 iKuuu 专线）与副订阅（如 LiltPupu 日家宽）：
//   1. 激活主订阅时：Google/AGY 走副订阅日本家宽双中转热备，Codex 走主订阅美区专线，
//      日常外网走主订阅默认组；三车道彻底解耦，两大 AI 组均无 DIRECT 回落硬熔断。
//   2. 临时切到副订阅（含日本家宽）时：同样保持三车道硬熔断、清理订阅信息假节点、
//      并维持规则模式三路零 DNS 泄露（⚠️ 请关闭 Clash Verge 针对该订阅的独立 DNS 覆写开关）。
//
// 使用前只需将下方 JP_SUB_FILE_PATH 替换为本机副订阅在 profiles 目录内的相对路径。
// ⚠️ 不要把任何订阅 URL 或节点凭证写入公开仓库。
// ============================================================================

function main(config, profileName) {
  if (!config || typeof config !== "object") return config;

  // ⚠️ Mihomo 要求 proxy-providers 的 path 位于配置主目录内（或 SAFE_PATHS 内），
  //    请使用相对路径 "./profiles/<副订阅UID>.yaml"。
  const JP_SUB_FILE_PATH = "./profiles/REPLACE_WITH_JP_SUB_UID.yaml";

  const groups = Array.isArray(config["proxy-groups"]) ? config["proxy-groups"] : [];
  const proxies = Array.isArray(config.proxies) ? config.proxies : [];
  const pname = String(profileName || "");

  const hasUsMainNode = proxies.some((p) => p && /美国Z01|美国Z02/i.test(p.name || ""));
  const isMainSub =
    hasUsMainNode ||
    /ikuuu|main/i.test(pname) ||
    groups.some((g) => g && g.name === "🔰 选择节点");
  const isJpResSub =
    !isMainSub &&
    (/liltpupu/i.test(pname) ||
      groups.some((g) => g && /liltpupu/i.test(g.name || "")) ||
      proxies.some((p) => p && /日本家宽/i.test(p.name || "")));

  if (!isMainSub && !isJpResSub) {
    return config;
  }

  const googleGroupName = "🇯🇵 Google / AGY 专属";
  const jpResFailoverName = "🇯🇵 日本家宽·双中转热备";
  const openaiGroupName = "🤖 Codex / OpenAI 专属";
  const infoRegex = /剩余流量|距离下次重置|套餐到期|过期|官网|重置|维护|下载专用/i;

  const customNames = new Set([
    googleGroupName,
    jpResFailoverName,
    openaiGroupName,
    "OpenAI 专属",
  ]);

  let mainGroup = "PROXY";
  let adGroupName = null;
  let cnGroupName = "DIRECT";
  let jpResFailoverGroup = null;
  let googleGroup = null;
  let openaiGroup = null;
  let filteredGroups = groups.filter((g) => g && !customNames.has(g.name));

  if (isMainSub) {
    const mainGroupObj =
      groups.find((g) => g && (g.name === "🔰 选择节点" || g.name === "PROXY")) ||
      groups.find((g) => g && g.type === "select") ||
      groups[0];
    mainGroup = (mainGroupObj && mainGroupObj.name) || "PROXY";
    adGroupName = groups.some((g) => g && g.name === "🛑 拦截广告") ? "🛑 拦截广告" : null;
    cnGroupName = groups.some((g) => g && g.name === "🇨🇳 国内网站") ? "🇨🇳 国内网站" : "DIRECT";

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
      "exclude-filter": "家宽|剩余|流量|到期|重置",
      "health-check": { enable: false },
    };
    config["proxy-providers"] = providers;

    jpResFailoverGroup = {
      name: jpResFailoverName,
      type: "fallback",
      use: ["jp_res_primary"],
      url: "https://www.gstatic.com/generate_204",
      interval: 120,
      timeout: 5000,
      lazy: true,
    };

    googleGroup = {
      name: googleGroupName,
      type: "select",
      proxies: [jpResFailoverName],
      use: ["jp_res_primary", "jp_res_fallback"],
    };

    const mainUsNodes = proxies
      .map((p) => (p && p.name ? String(p.name) : ""))
      .filter((name) => /美国|US/i.test(name) && !infoRegex.test(name))
      .sort((a, b) => (/美国Z01/i.test(a) ? 0 : 1) - (/美国Z01/i.test(b) ? 0 : 1));
    const codexProxies = [...mainUsNodes, jpResFailoverName];
    if (codexProxies.length === 0) codexProxies.push(mainGroup);

    openaiGroup = {
      name: openaiGroupName,
      type: "select",
      proxies: codexProxies,
    };
  } else if (isJpResSub) {
    const subMainObj =
      groups.find((g) => g && /liltpupu/i.test(g.name || "")) ||
      groups.find((g) => g && g.type === "select") ||
      groups[0];
    mainGroup = (subMainObj && subMainObj.name) || "PROXY";
    adGroupName = groups.some((g) => g && g.name === "AdBlock") ? "AdBlock" : null;
    cnGroupName = groups.some((g) => g && g.name === "Domestic") ? "Domestic" : "DIRECT";

    // 清理订阅商塞进自动选择/故障转移里的流量/到期提示假节点
    filteredGroups = filteredGroups.map((g) => {
      if (!g || !Array.isArray(g.proxies)) return g;
      const cleaned = g.proxies.filter((n) => !infoRegex.test(String(n || "")));
      return cleaned.length > 0 ? Object.assign({}, g, { proxies: cleaned }) : g;
    });

    const realNames = proxies
      .map((p) => (p && p.name ? String(p.name) : ""))
      .filter((name) => name && !infoRegex.test(name));
    const jpResNodes = realNames.filter((n) => /日本家宽/i.test(n));
    const jpOtherNodes = realNames.filter((n) => /日本/i.test(n) && !/家宽/i.test(n));
    const usNodes = realNames.filter((n) => /美国|US/i.test(n));

    const failoverCandidates = jpResNodes.length > 0 ? jpResNodes : jpOtherNodes;
    if (failoverCandidates.length > 0) {
      jpResFailoverGroup = {
        name: jpResFailoverName,
        type: "fallback",
        proxies: failoverCandidates,
        url: "https://www.gstatic.com/generate_204",
        interval: 120,
        timeout: 5000,
        lazy: true,
      };
    }

    const googleProxies = [
      ...(jpResFailoverGroup ? [jpResFailoverName] : []),
      ...jpResNodes,
      ...jpOtherNodes,
    ];
    if (googleProxies.length === 0) googleProxies.push(mainGroup);

    googleGroup = {
      name: googleGroupName,
      type: "select",
      proxies: googleProxies,
    };

    const codexProxies = [
      ...usNodes,
      ...(jpResFailoverGroup ? [jpResFailoverName] : jpResNodes),
    ];
    if (codexProxies.length === 0) codexProxies.push(mainGroup);

    openaiGroup = {
      name: openaiGroupName,
      type: "select",
      proxies: codexProxies,
    };
  }

  config["proxy-groups"] = [
    googleGroup,
    openaiGroup,
    ...filteredGroups,
    ...(jpResFailoverGroup ? [jpResFailoverGroup] : []),
  ];

  // 规则模式三路零 DNS 泄露配置（无损保留原订阅中转域名 nameserver-policy）
  const existingDns =
    config.dns && typeof config.dns === "object" ? Object.assign({}, config.dns) : {};
  const existingPolicy =
    existingDns["nameserver-policy"] && typeof existingDns["nameserver-policy"] === "object"
      ? Object.assign({}, existingDns["nameserver-policy"])
      : {};
  delete existingPolicy["geosite:tld-!cn"];

  const cnDns = [
    "223.5.5.5",
    "119.29.29.29",
    "https://dns.alidns.com/dns-query",
    "https://doh.pub/dns-query",
  ];

  config.dns = {
    enable: true,
    "use-hosts": true,
    ipv6: true,
    "enhanced-mode": "fake-ip",
    "fake-ip-range": "198.18.0.1/16",
    "fake-ip-range6": "fdfe:dcba:9876::1/64",
    "fake-ip-filter-mode": "blacklist",
    "fake-ip-filter": [
      "localhost",
      "*.lan",
      "*.local",
      "*.arpa",
      "time.*.com",
      "ntp.*.com",
      "+.pool.ntp.org",
    ],
    "respect-rules": true,
    "default-nameserver": ["223.5.5.5", "119.29.29.29", "223.6.6.6"],
    "proxy-server-nameserver": cnDns,
    "direct-nameserver": cnDns,
    nameserver: [`https://cloudflare-dns.com/dns-query#${mainGroup}`],
    "nameserver-policy": Object.assign({}, existingPolicy, {
      "geosite:cn,private": cnDns,
      "geosite:google,youtube": [`https://dns.google/dns-query#${googleGroupName}`],
      "geosite:openai": [`https://cloudflare-dns.com/dns-query#${openaiGroupName}`],
    }),
    fallback: [],
  };

  const adPreserveRules = adGroupName
    ? [
        `DOMAIN-SUFFIX,doubleclick.com,${adGroupName}`,
        `DOMAIN-SUFFIX,doubleclick.net,${adGroupName}`,
        `DOMAIN-SUFFIX,googlesyndication.com,${adGroupName}`,
        `DOMAIN-SUFFIX,googleadservices.com,${adGroupName}`,
        `DOMAIN-SUFFIX,google-analytics.com,${adGroupName}`,
      ]
    : [];

  const topRules = [
    // Layer 0: 本地回环、局域网与 IPv6 私有段直连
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

    // Layer 1: Linux Antigravity / Gemini / Codex 进程硬熔断锁
    `PROCESS-NAME,antigravity,${googleGroupName}`,
    `PROCESS-NAME,Antigravity,${googleGroupName}`,
    `PROCESS-NAME,agy-desktop-helper,${googleGroupName}`,
    `PROCESS-NAME,language_server_linux_x64,${googleGroupName}`,
    `PROCESS-NAME,language_server_linux_arm64,${googleGroupName}`,
    `PROCESS-PATH-REGEX,(?i)/antigravity/.*language_server,${googleGroupName}`,
    `PROCESS-NAME,gemini,${googleGroupName}`,
    `PROCESS-NAME,codex,${openaiGroupName}`,
    `PROCESS-NAME,Codex,${openaiGroupName}`,

    // Layer 1.5: 浏览器侧恢复原有 Google 广告拦截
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

    // Layer 5: OpenAI / Codex 硬锁到独立 Codex 组
    `GEOSITE,openai,${openaiGroupName}`,
    `DOMAIN-SUFFIX,chatgpt.com,${openaiGroupName}`,
    `DOMAIN-SUFFIX,openai.com,${openaiGroupName}`,
    `DOMAIN-SUFFIX,oaistatic.com,${openaiGroupName}`,
    `DOMAIN-SUFFIX,oaiusercontent.com,${openaiGroupName}`,
    `DOMAIN-SUFFIX,ai.com,${openaiGroupName}`,
    `DOMAIN-SUFFIX,sora.com,${openaiGroupName}`,
    `DOMAIN-SUFFIX,chatgpt.livekit.cloud,${openaiGroupName}`,
  ];

  const origRules = Array.isArray(config.rules) ? [...config.rules] : [];
  const geoipCnIdx = origRules.findIndex((r) => typeof r === "string" && /^GEOIP\s*,\s*CN\s*,/i.test(r));
  if (geoipCnIdx >= 0 && !origRules.some((r) => typeof r === "string" && /^GEOSITE\s*,\s*cn\s*,/i.test(r))) {
    origRules.splice(geoipCnIdx, 0, `GEOSITE,cn,${cnGroupName}`);
  }

  config.rules = [...topRules, ...origRules];
  return config;
}
