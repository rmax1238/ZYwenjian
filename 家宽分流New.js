/* ============================================================
 * 家宽节点基础分流 —— Clash/Mihomo 覆写脚本（优化版）
 * 适用客户端：Clash Verge Rev / Mihomo Party / FlClash
 * ============================================================ */

// ================= 1. 基础配置段（按需修改） =================
const CONFIG = {
  // 家宽节点识别关键词（JS 正则，忽略大小写）
  HOME_PATTERN: "家宽|住宅|家庭|原生|residential",

  // 策略组名称
  FRONT_NAME: "🔀 前置代理",   // 自备前置组
  EXIT_NAME: "🎛️ 家宽前置",    // 家宽节点 dialer-proxy 开关组
  CF_NAME: "⚡ CF前置",        // 订阅原生前置组
  SELECT_NAME: "🚀 节点选择",  // 最终出口组（订阅原生）

  // 前置节点订阅配置（url 留空则不启用）
  FRONT_SUB: {
    url: "https://zsot0.no-mad-sub.one/link/s3KAGhm7jk4FKDYD?sub=3&extend=1",
    name: "🔀 前置订阅",
    path: "./providers/front-sub.yaml",
    interval: 86400,                  // 自动更新间隔（秒）
    filter: "",                       // 白名单正则（Go RE2，不支持负向前瞻）
    exclude: "(?i)免费|下载|x2",      // 黑名单正则，(?i) 表示忽略大小写
    ua: "",                           // 自定义 User-Agent，留空用内核默认
    healthCheck: true,                // 是否为前置订阅开启延迟测试
    healthCheckUrl: "https://www.gstatic.com/generate_204",
    healthCheckInterval: 300,
  },

  // 手动前置节点（按 mihomo proxies 格式填写，留空数组则不注入）
  MANUAL_PROXIES: [
    // { name: "我的前置-01", type: "ss", server: "1.2.3.4", port: 8388, cipher: "aes-128-gcm", password: "密码" },
  ],
};

// ================= 2. 规则集定义（已剔除未使用的 gfw / tld-not-cn） =================
const RULE_PROVIDER_BASE = "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/";

function makeRuleProvider(name, behavior) {
  return {
    type: "http",
    behavior,
    url: `${RULE_PROVIDER_BASE}${name}.txt`,
    path: `./ruleset/${name}.yaml`,
    interval: 86400,
  };
}

const RULE_PROVIDERS = {
  reject: makeRuleProvider("reject", "domain"),
  icloud: makeRuleProvider("icloud", "domain"),
  apple: makeRuleProvider("apple", "domain"),
  google: makeRuleProvider("google", "domain"),
  proxy: makeRuleProvider("proxy", "domain"),
  direct: makeRuleProvider("direct", "domain"),
  private: makeRuleProvider("private", "domain"),
  telegramcidr: makeRuleProvider("telegramcidr", "ipcidr"),
  cncidr: makeRuleProvider("cncidr", "ipcidr"),
  lancidr: makeRuleProvider("lancidr", "ipcidr"),
  applications: makeRuleProvider("applications", "classical"),
};

// 动态生成分流规则（严格绑定 CONFIG.SELECT_NAME）
function buildRules(selectName) {
  return [
    "RULE-SET,applications,DIRECT",
    "DOMAIN,clash.razord.top,DIRECT",
    "DOMAIN,yacd.haishan.me,DIRECT",
    "RULE-SET,private,DIRECT",
    "RULE-SET,reject,REJECT",
    "RULE-SET,icloud,DIRECT",
    "RULE-SET,apple,DIRECT",
    `RULE-SET,google,${selectName}`,
    `RULE-SET,proxy,${selectName}`,
    "RULE-SET,direct,DIRECT",
    "RULE-SET,lancidr,DIRECT",
    "RULE-SET,cncidr,DIRECT",
    `RULE-SET,telegramcidr,${selectName},no-resolve`,
    "GEOIP,LAN,DIRECT",
    "GEOIP,CN,DIRECT",
    `MATCH,${selectName}`,
  ];
}

// ================= 3. 主入口函数 =================
function main(config) {
  config = config || {};
  const log = (msg) => console.log(`[覆写] ${msg}`);

  const { FRONT_NAME, EXIT_NAME, CF_NAME, SELECT_NAME, FRONT_SUB, MANUAL_PROXIES } = CONFIG;

  // 3.1 浅拷贝顶层配置并注入规则与规则集
  const out = { ...config };
  out.rules = buildRules(SELECT_NAME);
  out["rule-providers"] = {
    ...(config["rule-providers"] || {}),
    ...RULE_PROVIDERS,
  };

  // 3.2 浅拷贝策略组，并提前提取原生前置组成员（防成环）
  const groups = Array.isArray(out["proxy-groups"])
    ? out["proxy-groups"].map((g) => (g && typeof g === "object" ? { ...g } : g))
    : [];
  const findGroup = (name) => groups.find((g) => g && g.name === name) || null;

  const cfGroup = findGroup(CF_NAME);
  const cfMemberSet = new Set(
    cfGroup && Array.isArray(cfGroup.proxies) ? cfGroup.proxies : []
  );

  // 3.3 收集手动前置节点名（同样排除出 dialer-proxy 注入范围）
  const validManualProxies = (Array.isArray(MANUAL_PROXIES) ? MANUAL_PROXIES : []).filter(
    (mp) => mp && typeof mp === "object" && typeof mp.name === "string" && mp.name.trim() !== ""
  );
  const manualNameSet = new Set(validManualProxies.map((mp) => mp.name));

  // 3.4 编译家宽正则并修改家宽节点的 dialer-proxy
  let homeRe;
  try {
    homeRe = new RegExp(CONFIG.HOME_PATTERN, "i");
  } catch (e) {
    log(`错误：HOME_PATTERN 正则语法无效（${e.message}），跳过 dialer-proxy 注入。`);
    homeRe = null;
  }

  let homeNodeCount = 0;
  const rawProxies = Array.isArray(out.proxies) ? out.proxies : [];
  const existingNames = new Set();

  const proxies = rawProxies.map((p) => {
    if (!p || typeof p !== "object" || typeof p.name !== "string") return p;
    existingNames.add(p.name);

    const node = { ...p };
    const isDirectType = String(node.type || "").toLowerCase() === "direct";
    const isProtectedFront = manualNameSet.has(node.name) || cfMemberSet.has(node.name);

    if (homeRe && !isDirectType && !isProtectedFront && homeRe.test(node.name)) {
      node["dialer-proxy"] = EXIT_NAME;
      homeNodeCount++;
    }
    return node;
  });

  // 3.5 注入手动前置节点（同名跳过，清除自带的 dialer-proxy）
  const injectedNames = [];
  for (const mp of validManualProxies) {
    if (existingNames.has(mp.name)) {
      log(`提示：手动节点「${mp.name}」与已有节点同名，已跳过。`);
      continue;
    }
    const copy = { ...mp };
    delete copy["dialer-proxy"];
    proxies.push(copy);
    existingNames.add(copy.name);
    injectedNames.push(copy.name);
  }
  out.proxies = proxies;

  // 3.6 配置前置订阅 proxy-providers
  const cleanSubUrl = typeof FRONT_SUB.url === "string" ? FRONT_SUB.url.trim() : "";
  const hasSub = cleanSubUrl !== "";
  const pproviders = { ...(config["proxy-providers"] || {}) };

  if (hasSub) {
    const prov = {
      type: "http",
      url: cleanSubUrl,
      path: FRONT_SUB.path,
      interval: FRONT_SUB.interval,
    };
    if (FRONT_SUB.filter) prov.filter = FRONT_SUB.filter;
    if (FRONT_SUB.exclude) prov["exclude-filter"] = FRONT_SUB.exclude;
    if (FRONT_SUB.ua) prov.header = { "User-Agent": [FRONT_SUB.ua] }; // mihomo 要求数组
    if (FRONT_SUB.healthCheck) {
      prov["health-check"] = {
        enable: true,
        url: FRONT_SUB.healthCheckUrl,
        interval: FRONT_SUB.healthCheckInterval,
      };
    }
    pproviders[FRONT_SUB.name] = prov;
  } else {
    delete pproviders[FRONT_SUB.name];
  }

  if (Object.keys(pproviders).length > 0 || config["proxy-providers"]) {
    out["proxy-providers"] = pproviders;
  }

  // 3.7 构建或更新「🔀 前置代理」组
  let frontGroup = findGroup(FRONT_NAME);
  if (!frontGroup) {
    frontGroup = { name: FRONT_NAME, type: "select" };
    groups.push(frontGroup);
  }

  // 安全拷贝并合并手动节点
  let frontProxies = Array.isArray(frontGroup.proxies) ? [...frontGroup.proxies] : [];
  for (const name of injectedNames) {
    if (!frontProxies.includes(name)) frontProxies.push(name);
  }

  // 管理 use 字段
  let frontUse = Array.isArray(frontGroup.use) ? [...frontGroup.use] : [];
  if (hasSub) {
    if (!frontUse.includes(FRONT_SUB.name)) frontUse.push(FRONT_SUB.name);
  } else {
    frontUse = frontUse.filter((u) => u !== FRONT_SUB.name);
  }

  // 仅在既无订阅又无手动节点时，填入 REJECT 占位（fail-closed）；有节点时移除残留占位
  const hasRealMembers = frontUse.length > 0 || frontProxies.some((n) => n !== "REJECT");
  if (!hasRealMembers) {
    frontProxies = ["REJECT"];
  } else {
    frontProxies = frontProxies.filter((n) => n !== "REJECT");
  }

  if (frontProxies.length > 0) {
    frontGroup.proxies = frontProxies;
  } else {
    delete frontGroup.proxies;
  }

  if (frontUse.length > 0) {
    frontGroup.use = frontUse;
  } else {
    delete frontGroup.use;
  }

  // 3.8 构建或更新「🎛️ 家宽前置」开关组
  const cfExists = Boolean(cfGroup);
  if (!cfExists) {
    log(`警告：未找到原生前置组「${CF_NAME}」，开关组将仅保留「${FRONT_NAME}」。`);
  }

  const expectedExitMembers = cfExists ? [CF_NAME, FRONT_NAME] : [FRONT_NAME];
  let exitGroup = findGroup(EXIT_NAME);
  if (!exitGroup) {
    groups.push({ name: EXIT_NAME, type: "select", proxies: expectedExitMembers });
  } else {
    const cur = Array.isArray(exitGroup.proxies) ? [...exitGroup.proxies] : [];
    for (const m of expectedExitMembers) {
      if (!cur.includes(m)) cur.push(m);
    }
    exitGroup.proxies = cur;
  }

  // 3.9 将「🔀 前置代理」追加到「🚀 节点选择」末尾
  const selectGroup = findGroup(SELECT_NAME);
  if (selectGroup) {
    const members = Array.isArray(selectGroup.proxies) ? [...selectGroup.proxies] : [];
    if (!members.includes(FRONT_NAME)) {
      members.push(FRONT_NAME);
      selectGroup.proxies = members;
    }
  } else {
    log(`警告：未找到出口组「${SELECT_NAME}」，无法自动挂载「${FRONT_NAME}」。`);
  }

  out["proxy-groups"] = groups;

  // 3.10 状态汇总与告警
  if (Object.keys(config["proxy-providers"] || {}).length > 0 && homeNodeCount === 0) {
    log("警告：原订阅通过 proxy-providers 下发节点，覆写脚本无法为 provider 内节点注入 dialer-proxy。");
  } else if (homeNodeCount === 0) {
    log(`警告：未命中任何家宽节点（正则：${CONFIG.HOME_PATTERN}），未设置 dialer-proxy。`);
  }

  if (!hasRealMembers) {
    log(`提示：${FRONT_NAME} 当前无自备节点，已使用 REJECT 占位拦截。请配置 FRONT_SUB.url 或 MANUAL_PROXIES。`);
  }

  log(
    `完成 | 规则 ${out.rules.length} 条 | 规则集 ${Object.keys(RULE_PROVIDERS).length} 个` +
    ` | 家宽节点 ${homeNodeCount} 个已指向 ${EXIT_NAME}` +
    ` | 手动前置 ${injectedNames.length} 个 | 前置订阅: ${hasSub ? FRONT_SUB.name : "未启用"}`
  );

  return out;
}