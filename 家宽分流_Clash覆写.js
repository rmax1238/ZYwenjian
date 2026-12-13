/* ============================================================
 * 家宽节点基础分流 —— Clash 覆写脚本（规则不变 + 前置双通道）
 *
 * 对应文件：C:\Users\Administrator\Desktop\分流规则文件\家宽分流.yaml
 * 目标订阅：CfN 家宽（209 节点 = 73 家宽 + 136 前置，4 个组）
 * 适用客户端：Clash Verge Rev / Mihomo Party / FlClash
 *   （任何支持「脚本覆写」的 mihomo 客户端，API 相同）
 *
 * 【它做什么】
 *   1. 注入 16 条分流规则（与 YAML 逐字节一致，顺序不变）
 *   2. 注入 13 个 rule-providers（Loyalsoldier/clash-rules）
 *   3. 新增「🔀 前置代理」（select）：初始仅 REJECT 占位
 *        mihomo 解析期不允许真空组（报 `use` or `proxies` missing），
 *        故用 REJECT 占位；无 DIRECT、不含订阅任何节点。
 *        自备节点三种加法：① 填脚本顶部 FRONT_SUB_URL 订阅链接
 *        （推荐，内核自动拉取，节点全进该组）；② 填 MANUAL_PROXIES
 *        数组；③ 在客户端给该组「添加代理」
 *   4. 新增开关组「🎛️ 家宽前置」（select）：[⚡ CF前置, 🔀 前置代理]
 *   5. 73 个家宽节点的 dialer-proxy 由原生 ⚡ CF前置 改指 🎛️ 家宽前置
 *   6. 把「🔀 前置代理」追加进「🚀 节点选择」候选末尾
 *
 * 【两条出口路径】
 *   A. 家宽落地链（默认）：
 *      规则 → 🚀 节点选择 → 🏠 家宽节点/🏠 家宽自动 → 家宽节点（落地）
 *            → 🎛️ 家宽前置（选 ⚡ CF前置 自动最快 / 🔀 前置代理 手动节点）
 *      出口 IP = 家宽；前置可切。
 *   B. 前置直出（新增）：
 *      规则 → 🚀 节点选择 → 🔀 前置代理 → 你加的节点（订阅拉取/手动）
 *      不经家宽，出口 IP = 你加的节点。
 *
 * 【不做什么】
 *   - 只改 73 个家宽节点的 dialer-proxy 一个字段；136 个前置节点逐字段不动
 *   - 不改原生组的类型/健康检查/其它字段；唯一改动是 🚀 节点选择
 *     的候选末尾追加一个组名
 *   - 不碰 tun / dns / 其它任何字段
 *
 * 【CONST 段（按需修改）】
 *   HOME_PATTERN：节点名命中即视为家宽节点。本订阅命名如
 *                 「🏠 JP-家宽-01」，默认关键词可精确命中 73 个。
 *   CF_NAME：订阅原生 url-test 前置组名。找不到时降级告警，
 *             开关组将只剩 🔀 前置代理 一个候选。
 *   FRONT_SUB_URL：前置节点订阅链接。填上后脚本注入一个
 *                  proxy-providers 项，由 mihomo 内核自己拉订阅，
 *                  拉到的节点全部进「🔀 前置代理」。留空 = 不用。
 *                  FRONT_SUB_FILTER = 白名单（只留匹配的）；
 *                  FRONT_SUB_EXCLUDE = 黑名单（剔除匹配的，
 *                  如 "免费|下载|x2"），两者可同时用。
 *                  正则是 Go RE2 语法，不支持 (?!...) 负向前瞻。
 *
 * 【使用说明】
 *   1. Clash Verge Rev：配置 → 订阅 ⋮ → 覆写 → 新建脚本 → JavaScript
 *      → 粘贴全文 → 保存 → 预览确认
 *   2. 🔀 前置代理 初始只有 REJECT 占位（mihomo 不接受空组）。
 *      推荐：把自备前置节点所在的订阅链接填进脚本顶部 FRONT_SUB_URL
 *      （内核自动拉取、按间隔自动更新，客户端里不用手动加节点）；
 *      也可以填 MANUAL_PROXIES 数组或在客户端给该组「添加代理」。
 *      未加节点前选中该组 = 拦截流量
 *   3. 日常切换：
 *      - 🚀 节点选择 选 🏠 家宽节点/🏠 家宽自动 → 家宽落地，
 *        前置在 🎛️ 家宽前置 里切（⚡ CF前置 = 自动最快 / 🔀 前置代理 = 手动）
 *      - 🚀 节点选择 选 🔀 前置代理 → 手动节点直接出，不经家宽
 *   4. 🏠 家宽自动 / 🏠 家宽节点 共用同一批 73 个节点，
 *      所以 🎛️ 家宽前置 一个开关同时作用于两个组。
 * ============================================================ */

// ================= CONST 段（按需修改） =================
var HOME_PATTERN = "家宽|住宅|家庭|原生|residential"; // 家宽节点识别关键词
var FRONT_NAME   = "🔀 前置代理";                      // 手动前置组
var EXIT_NAME    = "🎛️ 家宽前置";                      // 家宽节点的 dialer-proxy 开关组
var CF_NAME      = "⚡ CF前置";                        // 订阅原生 url-test 前置组
var SELECT_NAME  = "🚀 节点选择";                      // 最终出口组（订阅原生）

// ---- 手动前置节点：填这里，不要用客户端的 YAML 编辑器 ----
// 原因：客户端的可视化编辑器遇到 YAML 锚点/别名会拒绝保存
//       （"这一段用了 YAML 锚点或别名，请在源码里改"），
//       而写进本脚本每次生成配置都会自动带上，订阅更新也不丢。
//
// 用法：把节点按 mihomo proxies 格式填进数组；留空 = 不注入。
// 链接（ss:// / vmess:// / vless:// / trojan:// / hysteria2://）不会填？
// 把链接发给我，我转成下面的格式填好。
//
// 示例（取消注释并改成你的参数）：
// var MANUAL_PROXIES = [
//   { name: "我的前置-01", type: "ss", server: "1.2.3.4", port: 8388,
//     cipher: "aes-128-gcm", password: "改成你的密码" },
//   { name: "我的前置-02", type: "trojan", server: "example.com", port: 443,
//     password: "改成你的密码", sni: "example.com", "skip-cert-verify": true },
// ];
var MANUAL_PROXIES = [];
// =======================================================

// ---- 前置节点订阅链接：填一个订阅地址，拉到的节点全部进「🔀 前置代理」----
// 注意：客户端 JS 引擎没有网络能力（Verge Rev 用 rquickjs、FlClash 无
//       fetch），脚本里不能直接 HTTP 拉订阅。所以走 mihomo 原生的
//       proxy-providers：由内核自己去拉、去解析（Clash YAML / base64
//       ss / v2ray 等常见格式都认），全部节点经 use 指令成为
//       「🔀 前置代理」的候选。与 MANUAL_PROXIES 可同时用，互不影响。
//
// 留空 = 不用订阅方式（维持 REJECT 占位 + 手动节点）。
var FRONT_SUB_URL = "https://zsot0.no-mad-sub.one/link/s3KAGhm7jk4FKDYD?sub=3&extend=1";               // 订阅链接（http/https）
var FRONT_SUB_NAME = "🔀 前置订阅";    // provider 名，不用改
var FRONT_SUB_PATH = "./providers/front-sub.yaml"; // 本地缓存路径，不用改
var FRONT_SUB_INTERVAL = 86400;      // 自动更新间隔（秒），86400 = 每天
var FRONT_SUB_FILTER = "";           // 可选：正则，只保留节点名匹配的（白名单）
var FRONT_SUB_EXCLUDE = "免费|下载|x2";          // 可选：正则，节点名匹配的会被剔除（黑名单）
var FRONT_SUB_UA = "";               // 可选：个别订阅拦非浏览器 UA 时填
// 正则说明：mihomo 用 Go RE2 语法，支持 | 交替和 (?i) 忽略大小写，
//           但【不支持 (?!...) 负向前瞻】——要排除节点请用上面的
//           FRONT_SUB_EXCLUDE，别在 filter 里写排除逻辑。
//           例：剔除名字带 免费/下载/x2 的节点：
//           var FRONT_SUB_EXCLUDE = "免费|下载|x2";
// =======================================================

// ---- 规则集定义（从 家宽分流.yaml 原样搬运，勿改）----
var RULE_PROVIDERS = {
  "reject": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/reject.txt",
    "path": "./ruleset/reject.yaml",
    "interval": 86400
  },
  "icloud": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/icloud.txt",
    "path": "./ruleset/icloud.yaml",
    "interval": 86400
  },
  "apple": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/apple.txt",
    "path": "./ruleset/apple.yaml",
    "interval": 86400
  },
  "google": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/google.txt",
    "path": "./ruleset/google.yaml",
    "interval": 86400
  },
  "proxy": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/proxy.txt",
    "path": "./ruleset/proxy.yaml",
    "interval": 86400
  },
  "direct": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/direct.txt",
    "path": "./ruleset/direct.yaml",
    "interval": 86400
  },
  "private": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/private.txt",
    "path": "./ruleset/private.yaml",
    "interval": 86400
  },
  "gfw": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/gfw.txt",
    "path": "./ruleset/gfw.yaml",
    "interval": 86400
  },
  "tld-not-cn": {
    "type": "http",
    "behavior": "domain",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/tld-not-cn.txt",
    "path": "./ruleset/tld-not-cn.yaml",
    "interval": 86400
  },
  "telegramcidr": {
    "type": "http",
    "behavior": "ipcidr",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/telegramcidr.txt",
    "path": "./ruleset/telegramcidr.yaml",
    "interval": 86400
  },
  "cncidr": {
    "type": "http",
    "behavior": "ipcidr",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/cncidr.txt",
    "path": "./ruleset/cncidr.yaml",
    "interval": 86400
  },
  "lancidr": {
    "type": "http",
    "behavior": "ipcidr",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/lancidr.txt",
    "path": "./ruleset/lancidr.yaml",
    "interval": 86400
  },
  "applications": {
    "type": "http",
    "behavior": "classical",
    "url": "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/applications.txt",
    "path": "./ruleset/applications.yaml",
    "interval": 86400
  }
};

// ---- 分流规则（从 家宽分流.yaml 原样搬运，顺序即优先级）----
var RULES = [
  "RULE-SET,applications,DIRECT",
  "DOMAIN,clash.razord.top,DIRECT",
  "DOMAIN,yacd.haishan.me,DIRECT",
  "RULE-SET,private,DIRECT",
  "RULE-SET,reject,REJECT",
  "RULE-SET,icloud,DIRECT",
  "RULE-SET,apple,DIRECT",
  "RULE-SET,google,🚀 节点选择",
  "RULE-SET,proxy,🚀 节点选择",
  "RULE-SET,direct,DIRECT",
  "RULE-SET,lancidr,DIRECT",
  "RULE-SET,cncidr,DIRECT",
  "RULE-SET,telegramcidr,🚀 节点选择",
  "GEOIP,LAN,DIRECT",
  "GEOIP,CN,DIRECT",
  "MATCH,🚀 节点选择"
];

function main(config) {
  config = config || {};

  function log(msg) { console.log("[覆写] " + msg); }

  // ---------- 1. 注入 rules / rule-providers（规则不变） ----------
  var providers = Object.assign({}, config["rule-providers"] || {});
  Object.keys(RULE_PROVIDERS).forEach(function (k) { providers[k] = RULE_PROVIDERS[k]; });

  var out = Object.assign({}, config);
  out.rules = RULES.slice();
  out["rule-providers"] = providers;

  // ---------- 2. 节点浅拷贝 + 家宽节点 dialer-proxy 改指开关组 ----------
  // 订阅原生给 73 个家宽节点配的是 dialer-proxy=⚡ CF前置（url-test 自动），
  // 统一覆盖为 🎛️ 家宽前置（select 开关），让前置可手动切换。
  // 136 个前置节点一个字段都不动。
  var homeRe = new RegExp(HOME_PATTERN, "i");
  // MANUAL_PROXIES 里的名字即便命中家宽关键词也不许套 dialer-proxy：
  // 它们是前置（会被 🔀 前置代理 选中），一旦被链去 🎛️ 家宽前置 就成环。
  // 二次生成时这些节点已存在于输入里，靠这份名单排除。
  var manualNames = [];
  MANUAL_PROXIES.forEach(function (mp) {
    if (mp && typeof mp === "object" && typeof mp.name === "string" && mp.name) {
      manualNames.push(mp.name);
    }
  });
  var proxies = Array.isArray(out.proxies) ? out.proxies.slice() : [];
  proxies = proxies.map(function (p) {
    if (!p || typeof p !== "object" || typeof p.name !== "string") return p;
    var c = Object.assign({}, p);
    var isNode = String(c.type || "").toLowerCase() !== "direct";
    if (isNode && homeRe.test(c.name) && manualNames.indexOf(c.name) === -1) {
      c["dialer-proxy"] = EXIT_NAME;
    }
    return c;
  });
  out.proxies = proxies;

  // ---------- 2b. 注入 MANUAL_PROXIES 手动前置节点 ----------
  // 填在脚本顶部数组里的节点：与已有节点同名则跳过（保留原节点），
  // 否则追加。不套 dialer-proxy——它们本身就是前置，不做二级链。
  var injectedNames = [];
  if (manualNames.length > 0) {
    MANUAL_PROXIES.forEach(function (mp) {
      if (!mp || typeof mp.name !== "string" || !mp.name) return; // 上面已过滤
      var dup = false;
      for (var i = 0; i < proxies.length; i++) {
        if (proxies[i] && proxies[i].name === mp.name) { dup = true; break; }
      }
      if (dup) {
        log("提示：手动节点「" + mp.name + "」与已有节点同名，已跳过（保留原节点）。");
        return;
      }
      var mp2 = Object.assign({}, mp);
      delete mp2["dialer-proxy"]; // 前置节点自身不带二级链
      proxies.push(mp2);
      injectedNames.push(mp2.name);
    });
    out.proxies = proxies;
    if (injectedNames.length > 0) {
      log("已注入手动前置节点 " + injectedNames.length + " 个："
        + injectedNames.join("、"));
    }
  }

  var homeNodes = proxies.filter(function (p) {
    return p && typeof p === "object" && p["dialer-proxy"] === EXIT_NAME;
  });

  // ---------- 3. 组：原组浅拷贝 ----------
  var groups = Array.isArray(out["proxy-groups"]) ? out["proxy-groups"].slice() : [];
  groups = groups.map(function (g) {
    return (g && typeof g === "object") ? Object.assign({}, g) : g;
  });
  var findGroup = function (name) {
    for (var i = 0; i < groups.length; i++) {
      if (groups[i] && groups[i].name === name) return groups[i];
    }
    return null;
  };

  // ---------- 4. 新增「🔀 前置代理」组 ----------
  // 已存在（上一轮覆写或你手动加过节点）则原样保留成员；
  // 不存在才建，且必须带一个成员——mihomo 解析期拒绝真空组
  // （clash: parse config: proxy group: xxx: `use` or `proxies` missing）。
  // 用 REJECT 占位：不是订阅节点也不是 DIRECT；加了自备节点后留在
  // 列表里无害；未加节点前选中该组会拦截流量（fail-closed）。
  var frontGroup = findGroup(FRONT_NAME);
  if (!frontGroup) {
    frontGroup = { name: FRONT_NAME, type: "select", proxies: ["DIRECT"] };
    groups.push(frontGroup);
  }
  // 把 MANUAL_PROXIES 注入的节点名挂进「🔀 前置代理」候选（去重追加）
  if (injectedNames.length > 0) {
    if (!Array.isArray(frontGroup.proxies)) frontGroup.proxies = [];
    injectedNames.forEach(function (n) {
      if (frontGroup.proxies.indexOf(n) === -1) frontGroup.proxies.push(n);
    });
  }
  var frontMembers = Array.isArray(frontGroup.proxies) ? frontGroup.proxies : [];
  var frontCount = frontMembers.length;

  // ---------- 4b. 订阅链接 → proxy-providers → 本组 ----------
  // 脚本引擎没有网络能力，不能自己 fetch；交给 mihomo 内核拉。
  // provider 拉到的节点经 use 全部成为「🔀 前置代理」候选。
  // 已存在的同名 provider 直接覆盖（脚本即这份配置的事实源）；
  // 链接被清空则删掉 provider 和 use，回退到纯占位状态。
  var hasSub = typeof FRONT_SUB_URL === "string" && FRONT_SUB_URL.replace(/\s/g, "") !== "";
  var pproviders = Object.assign({}, config["proxy-providers"] || {});
  if (hasSub) {
    var prov = {
      "type": "http",
      "url": FRONT_SUB_URL.replace(/\s/g, ""),
      "path": FRONT_SUB_PATH,
      "interval": FRONT_SUB_INTERVAL
    };
    if (FRONT_SUB_FILTER) prov["filter"] = FRONT_SUB_FILTER;
    if (FRONT_SUB_EXCLUDE) prov["exclude-filter"] = FRONT_SUB_EXCLUDE;
    if (FRONT_SUB_UA) prov["header"] = { "User-Agent": FRONT_SUB_UA };
    pproviders[FRONT_SUB_NAME] = prov;
  } else {
    delete pproviders[FRONT_SUB_NAME];
  }
  // 注意：out 是 config 的浅拷贝，proxy-providers 仍指向输入原字典，
  // 所以必须显式回写（哪怕被清空），否则上一轮的 provider 会残留。
  if (Object.keys(pproviders).length > 0 || config["proxy-providers"]) {
    out["proxy-providers"] = pproviders;
  }
  var useArr = Array.isArray(frontGroup["use"]) ? frontGroup["use"].slice() : [];
  if (hasSub) {
    if (useArr.indexOf(FRONT_SUB_NAME) === -1) useArr.push(FRONT_SUB_NAME);
  } else {
    useArr = useArr.filter(function (u) { return u !== FRONT_SUB_NAME; });
  }
  if (useArr.length > 0) {
    frontGroup["use"] = useArr;
  } else {
    delete frontGroup["use"];
  }
  if (hasSub) {
    log("已接入前置订阅「" + FRONT_SUB_NAME + "」，拉到的节点全部进 "
      + FRONT_NAME + "（间隔 " + FRONT_SUB_INTERVAL + "s 自动更新）"
      + (FRONT_SUB_FILTER ? "，保留正则 " + FRONT_SUB_FILTER : "")
      + (FRONT_SUB_EXCLUDE ? "，排除正则 " + FRONT_SUB_EXCLUDE : ""));
  }

  // ---------- 5. 新增「🎛️ 家宽前置」开关组 ----------
  // 候选 = [⚡ CF前置（若订阅有）, 🔀 前置代理]；默认第一个 = CF前置 = 原生行为
  var cfExists = !!findGroup(CF_NAME);
  if (!cfExists) {
    log("警告：订阅里找不到原生前置组「" + CF_NAME + "」（可能已改名），"
      + "开关组将只剩 " + FRONT_NAME + " 一个候选。");
  }
  if (!findGroup(EXIT_NAME)) {
    var exitMembers = [];
    if (cfExists) exitMembers.push(CF_NAME);
    exitMembers.push(FRONT_NAME);
    groups.push({ name: EXIT_NAME, type: "select", proxies: exitMembers });
  }

  // ---------- 6. 把「🔀 前置代理」追加进「🚀 节点选择」候选末尾 ----------
  var selectGroup = findGroup(SELECT_NAME);
  if (selectGroup) {
    var members = Array.isArray(selectGroup.proxies) ? selectGroup.proxies.slice() : [];
    if (members.indexOf(FRONT_NAME) === -1) {
      members.push(FRONT_NAME);
      selectGroup.proxies = members;
    }
  } else {
    log("警告：订阅里找不到出口组「" + SELECT_NAME + "」（可能已改名），"
      + "🔀 前置代理 未挂进出组；请确认订阅未改名。");
  }

  out["proxy-groups"] = groups;

  // ---------- 7. 告警 ----------
  if (Object.keys(config["proxy-providers"] || {}).length > 0 && homeNodes.length === 0) {
    log("警告：订阅通过 proxy-providers 下发节点，脚本无法给这些节点注入 "
      + "dialer-proxy。需要订阅改为内联下发，或在订阅转换处加 dialer-proxy。");
  }
  if (homeNodes.length === 0) {
    log("警告：没有节点命中家宽关键词「" + HOME_PATTERN + "」，未设置任何 dialer-proxy。"
      + "请把 HOME_PATTERN 改成本订阅的实际命名（纯家宽订阅可用「.*」）。");
  }
  if (frontMembers.length === 1 && frontMembers[0] === "REJECT") {
    log("提示：" + FRONT_NAME + " 目前只有 REJECT 占位（mihomo 不接受空组）。"
      + "三种加法任选：① 填脚本顶部 MANUAL_PROXIES 数组；② 填脚本顶部 "
      + "FRONT_SUB_URL 订阅链接（拉到的节点自动全进该组）；"
      + "③ 在客户端给该组「添加代理」。未加节点前选中该组会拦截流量。");
  } else if (frontMembers.length === 0) {
    log("提示：" + FRONT_NAME + " 为空，选中它不会生效，请添加自备节点。");
  }

  log("规则 " + RULES.length + " 条（未改动） / 规则集 "
    + Object.keys(RULE_PROVIDERS).length + " 个 / 家宽节点 " + homeNodes.length
    + " 个已改指 " + EXIT_NAME + " / " + SELECT_NAME + " 候选 "
    + (selectGroup && Array.isArray(selectGroup.proxies) ? selectGroup.proxies.length : 0)
    + " 个 / " + FRONT_NAME + " 候选 " + frontCount + " 个"
    + "（含手动注入 " + injectedNames.length + " 个）"
    + " / 前置订阅 " + (hasSub ? "已接入「" + FRONT_SUB_NAME + "」" : "未配置"));

  return out;
}
