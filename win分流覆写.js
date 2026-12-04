/* ============================================================
 * Clash 完美分流 · Windows PC 全能版 (2026 Pro Max) —— Mihomo 脚本覆写版
 * 适用内核：Mihomo (Clash.Meta) —— 专为 Clash Verge Rev / Mihomo Party / FlClash Windows 版打造
 * 规则生态：
 *   - MetaCubeX/meta-rules-dat (@meta 分支全量 .mrs 二进制规则集)
 *   - TG-Twilight/AWAvenue-Ads-Rule (秋风广告规则 .mrs 二进制版)
 *   - v2fly/domain-list-community & SukkaW & DustinWin 2026 最新分流规则补强
 *
 * 【Windows PC 专属升级亮点】
 *   1. 完整内置 Windows PC 最佳实践 TUN / DNS / Sniffer（域名嗅探）与内核参数：
 *      - TUN 启用 mixed 双栈 + Full Cone NAT（改善游戏联机），strict-route: false 保障局域网共享/WSL2 互通。
 *      - DNS 启用 Fake-IP + respect-rules + 纯 .mrs 联动 nameserver-policy（零 geosite.dat 依赖），
 *        内置 Windows 联网小地球防假死、NTP、STUN/游戏联机免 Fake-IP 白名单。
 *      - Sniffer 启用 TLS/HTTP/QUIC 纯 IP 域名还原（parse-pure-ip: true），精准接管桌面 AI 与 CLI 流量。
 *      - 绝不覆盖 mixed-port / external-controller / secret 等客户端控制面板通信端口。
 *   2. 全面纯 `.mrs` 化：48 个官方 .mrs 规则集，零 GEOSITE/GEOIP 残留，彻底杜绝 dat 版本差异报错。
 *   3. Windows 桌面进程级分流：
 *      - 新增 cn-processes（qBittorrent / Aria2 / 迅雷 / 网盘 / ToDesk / 向日葵 / 国服客户端）直连防跑空流量与防封；
 *      - 新增 game-processes（Steam / Epic / 战网 / Riot / Ubisoft / EA / Rockstar / Discord）裸 IP/UDP 抓包；
 *      - 补全 Windows 隐私遥测拦截（win_spy）、系统更新直连（win_update）、PT/BT、OneDrive、Docker、X/Twitter。
 *   4. 双层 .mrs 广告拦截（AWAvenue 秋风 + MetaCubeX 全量）+ 2026 最新 AI 分流与无港自动优选。
 * ============================================================ */

// ================= 顶部可调配置开关区 =================
// CDN 镜像源（国内直连若偶发超时，可切换为 https://fastly.jsdelivr.net/gh 或 https://cdn.jsdelivr.net/gh）
const CDN_HOST = "https://testingcf.jsdelivr.net/gh";
// 规则集拉取通道：默认 DIRECT（不消耗节点流量且避免循环依赖）；若直连不通可改为 "🎯 节点选择"
const RULE_PROXY = "DIRECT";
// 规则集更新周期（秒），86400 = 24 小时
const RULE_INTERVAL = 86400;

// Windows PC 核心网络模块开关（true = 由本脚本自动注入最佳实践配置；false = 保留客户端自身设置）
const ENABLE_TUN = true;      // 虚拟网卡模式（接管全系统/游戏/CLI 流量）
const ENABLE_DNS = true;      // Fake-IP + 防污染/防泄漏 DNS（纯 .mrs 联动）
const ENABLE_SNIFFER = true;  // 域名嗅探（修复桌面端纯 IP 连接漏匹配规则）
const ENABLE_IPV6 = false;    // 默认关闭 IPv6，避免双栈绕路或泄漏（需要 IPv6 节点可改为 true）

const MRS_BASE = `${CDN_HOST}/MetaCubeX/meta-rules-dat@meta/geo`;
const AWAVENUE_ADS_URL = `${CDN_HOST}/TG-Twilight/AWAvenue-Ads-Rule@main/Filters/AWAvenue-Ads-Rule-Clash.mrs`;
const DIRECT_DOH = ["https://doh.pub/dns-query", "https://dns.alidns.com/dns-query"];

// ================= Windows PC 内置网络配置 =================
const TUN_CONFIG = {
  "enable": true,
  "stack": "mixed",                    // TCP 走系统栈性能最优，UDP 走 gvisor 栈兼容性最佳
  "auto-route": true,
  "auto-detect-interface": true,
  "strict-route": false,               // 关闭严格路由以保障 Windows 局域网共享 (SMB)、打印机、RDP 与 WSL2 正常互通
  "endpoint-independent-nat": true,    // 开启端点无关 NAT (Full Cone)，改善 PC 游戏联机与 P2P 打洞
  "dns-hijack": ["any:53", "tcp://any:53"]
  // 注意：切勿把 192.168.0.0/16 等私有网段写入 route-exclude-address，否则发往路由器的 :53 DNS 会绕过 dns-hijack 导致 Fake-IP 失效；
  // 非 53 端口局域网流量进入 TUN 后会自动命中 RULES 第一层的 private_ip 直连。
};

const SNIFFER_CONFIG = {
  "enable": true,
  "override-destination": false,       // 仅按嗅探域名做路由分流，不改写目标地址，防止证书或 CDN 异常
  "force-dns-mapping": true,
  "parse-pure-ip": true,               // 关键：捕获桌面端 ChatGPT / Claude / Cursor / Antigravity / Telegram 的纯 IP 连接
  "sniff": {
    "HTTP": { "ports": [80, "8080-8880"] },
    "TLS": { "ports": [443, 8443] },
    "QUIC": { "ports": [443, 8443] }
  },
  "skip-domain": [
    "Mijia Cloud",
    "+.push.apple.com",
    "+.wechat.com",
    "+.weixin.qq.com",
    "+.qq.com",
    "+.local",
    "+.lan",
    "+.home.arpa",
    "+.msftconnecttest.com",
    "+.msftncsi.com"
  ]
};

const DNS_CONFIG = {
  "enable": true,
  "listen": "127.0.0.1:1053",
  "ipv6": ENABLE_IPV6,
  "enhanced-mode": "fake-ip",
  "fake-ip-range": "198.18.0.1/16",
  "prefer-h3": false,                  // 搭配 respect-rules: true 时必须关闭 HTTP/3，避免循环死锁
  "respect-rules": true,
  "default-nameserver": ["223.5.5.5", "119.29.29.29"],
  "nameserver": DIRECT_DOH.slice(),
  "proxy-server-nameserver": DIRECT_DOH.slice(),
  "direct-nameserver": DIRECT_DOH.concat(["223.5.5.5", "119.29.29.29"]),
  "direct-nameserver-follow-policy": true,
  "fake-ip-filter-mode": "blacklist",
  "fake-ip-filter": [
    // 局域网与保留后缀
    "*.lan",
    "*.local",
    "*.localdomain",
    "*.example",
    "*.invalid",
    "*.localhost",
    "*.test",
    "*.arpa",
    "*.home.arpa",
    // Windows 网络状态连通性检测（防任务栏出现“无 Internet”小地球假死）
    "+.msftconnecttest.com",
    "+.msftncsi.com",
    "dns.msftncsi.com",
    // NTP 时间同步（必须直连拿真实 IP）
    "time.*.com",
    "time.*.gov",
    "time.*.edu.cn",
    "time.*.apple.com",
    "ntp.*.com",
    "ntp.aliyun.com",
    "+.pool.ntp.org",
    "time1.cloud.tencent.com",
    // 游戏联机 / STUN / TURN P2P 打洞
    "+.stun.*.*",
    "+.stun.*.*.*",
    "+.stun.*.*.*.*",
    "stun.l.google.com",
    "xbox.*.microsoft.com",
    "+.xboxlive.com",
    "*.turn.twilio.com",
    "*.stun.twilio.com",
    "+.srv.nintendo.net",
    "+.stun.playstation.net",
    "*.battlenet.com.cn",
    "+.wotgame.cn",
    "+.wggames.cn",
    "+.wowsgame.cn",
    "+.wargaming.net",
    // 国内桌面端本地回调 / 设备发现 / 网银组件
    "localhost.ptlogin2.qq.com",
    "localhost.sec.qq.com",
    "+.work.weixin.qq.com",
    "+.market.xiaomi.com",
    "Mijia Cloud",
    "+.cmbchina.com",
    "+.cmbimg.com"
  ],
  // 全部通过 rule-set: 复用已加载的域名型 .mrs，不依赖客户端本地 geosite.dat
  "nameserver-policy": {
    "rule-set:private_domain": DIRECT_DOH.slice(),
    "rule-set:cn_domain": DIRECT_DOH.slice(),
    "rule-set:apple_cn": DIRECT_DOH.slice(),
    "rule-set:microsoft_cn": DIRECT_DOH.slice(),
    "rule-set:games_cn": DIRECT_DOH.slice(),
    "rule-set:steam_cn": DIRECT_DOH.slice(),
    "rule-set:ai_cn_mrs": DIRECT_DOH.slice()
  }
};

// 辅助函数：生成 MetaCubeX 官方 .mrs 二进制规则集配置
function createMrsProvider(type, name) {
  const isIp = type === "geoip";
  // 本地缓存文件名做跨平台安全转义（避免 ! 与 @ 在部分客户端路径中异常）
  const safeName = name.replace(/!/g, "not-").replace(/@/g, "-");
  return {
    "type": "http",
    "behavior": isIp ? "ipcidr" : "domain",
    "format": "mrs",
    "interval": RULE_INTERVAL,
    "proxy": RULE_PROXY,
    "url": `${MRS_BASE}/${type}/${name}.mrs`,
    "path": `./ruleset/${type}_${safeName}.mrs`
  };
}

const RULE_PROVIDERS = {
  // ---- 1. 基础 / 私有 / 国内外全局分流 (MetaCubeX 官方 MRS) ----
  "private_domain": createMrsProvider("geosite", "private"),
  "private_ip": createMrsProvider("geoip", "private"),
  "geolocation_not_cn": createMrsProvider("geosite", "geolocation-!cn"),
  "cn_domain": createMrsProvider("geosite", "cn"),
  "cn_ip": createMrsProvider("geoip", "cn"),

  // ---- 2. 双层去广告拦截 (秋风广告规则 MRS + MetaCubeX 全量广告 MRS) ----
  "ads_awavenue": {
    "type": "http",
    "behavior": "domain",
    "format": "mrs",
    "interval": RULE_INTERVAL,
    "proxy": RULE_PROXY,
    "url": AWAVENUE_ADS_URL,
    "path": "./ruleset/awavenue_ads.mrs"
  },
  "ads_meta": createMrsProvider("geosite", "category-ads-all"),

  // ---- 3. 国内直连与 Windows 系统专项 (游戏 / Steam / 系统更新 / NTP / PT / BT / 苹果 / 微软国内 CDN) ----
  "games_cn": createMrsProvider("geosite", "category-games@cn"),
  "steam_cn": createMrsProvider("geosite", "steam@cn"),
  "apple_cn": createMrsProvider("geosite", "apple-cn"),
  "microsoft_cn": createMrsProvider("geosite", "microsoft@cn"),
  "win_update": createMrsProvider("geosite", "win-update"),
  "win_spy": createMrsProvider("geosite", "win-spy"),
  "ntp": createMrsProvider("geosite", "category-ntp"),
  "pt": createMrsProvider("geosite", "category-pt"),
  "tracker": createMrsProvider("geosite", "tracker"),
  "ai_cn_mrs": createMrsProvider("geosite", "category-ai-cn"),

  // ---- 4. AI 专项官方 MRS (同步 v2fly/domain-list-community 最新拆分) ----
  "apple_intelligence": createMrsProvider("geosite", "apple-intelligence"),
  "openai": createMrsProvider("geosite", "openai"),
  "anthropic": createMrsProvider("geosite", "anthropic"),
  "google_gemini": createMrsProvider("geosite", "google-gemini"),
  "google_deepmind": createMrsProvider("geosite", "google-deepmind"),
  "github_copilot": createMrsProvider("geosite", "github-copilot"),
  "xai": createMrsProvider("geosite", "xai"),
  "ai": createMrsProvider("geosite", "category-ai-!cn"),

  // ---- 5. 开发 / 容器 / 游戏 / 流媒体 / 通讯 / 巨头服务官方 MRS ----
  "github": createMrsProvider("geosite", "github"),
  "docker": createMrsProvider("geosite", "docker"),
  "games": createMrsProvider("geosite", "category-games"),
  "discord": createMrsProvider("geosite", "discord"),
  "youtube": createMrsProvider("geosite", "youtube"),
  "disney": createMrsProvider("geosite", "disney"),
  "netflix": createMrsProvider("geosite", "netflix"),
  "netflix_ip": createMrsProvider("geoip", "netflix"),
  "spotify": createMrsProvider("geosite", "spotify"),
  "tiktok": createMrsProvider("geosite", "tiktok"),
  "bahamut": createMrsProvider("geosite", "bahamut"),
  "biliintl": createMrsProvider("geosite", "biliintl"),
  "twitch": createMrsProvider("geosite", "twitch"),
  "hbo": createMrsProvider("geosite", "hbo"),
  "primevideo": createMrsProvider("geosite", "primevideo"),
  "apple": createMrsProvider("geosite", "apple"),
  "google": createMrsProvider("geosite", "google"),
  "google_ip": createMrsProvider("geoip", "google"),
  "telegram": createMrsProvider("geosite", "telegram"),
  "telegram_ip": createMrsProvider("geoip", "telegram"),
  "onedrive": createMrsProvider("geosite", "onedrive"),
  "microsoft": createMrsProvider("geosite", "microsoft"),
  "twitter": createMrsProvider("geosite", "twitter"),

  // ---- 6. 本地内联零延迟规则集 (Inline 精选补强，冷启动秒命中) ----
  "game-cn": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      // 腾讯 / 网易 / B站 / 米哈游 / 鹰角 / 库洛 / 国内平台
      "DOMAIN-SUFFIX,wegame.com",
      "DOMAIN-SUFFIX,wegame.com.cn",
      "DOMAIN-SUFFIX,wegameplus.com",
      "DOMAIN-SUFFIX,tencent-gcloud.com",
      "DOMAIN-SUFFIX,tencentstart.com",
      "DOMAIN-SUFFIX,roblox.qq.com",
      "DOMAIN-SUFFIX,roco.qq.com",
      "DOMAIN-SUFFIX,gouhuo.qq.com",
      "DOMAIN-SUFFIX,qq163.net",
      "DOMAIN-SUFFIX,webgame163.com",
      "DOMAIN-SUFFIX,bilibiligame.net",
      "DOMAIN-SUFFIX,bilibiligame.cn",
      "DOMAIN-SUFFIX,mihoyo.com",
      "DOMAIN-SUFFIX,hoyoverse.com",
      "DOMAIN-SUFFIX,mihoyomall.com",
      "DOMAIN-SUFFIX,mihoyogift.com",
      "DOMAIN-SUFFIX,mihoyocg.com",
      "DOMAIN-SUFFIX,wanmei.com",
      "DOMAIN-SUFFIX,wmsj.cn",
      "DOMAIN-SUFFIX,sdo.com",
      "DOMAIN-SUFFIX,yostar.cn",
      "DOMAIN-SUFFIX,hypergryph.com",
      "DOMAIN-SUFFIX,kurogames.com",
      "DOMAIN-SUFFIX,leagueoflegends.cn",
      "DOMAIN-SUFFIX,lpl.com.cn",
      "DOMAIN-SUFFIX,bluearchive-cn.com",
      // Steam / GOG / 主机国内 CDN 下载直连（满速下载不耗节点流量）
      "DOMAIN-SUFFIX,gog.qtlglb.com",
      "DOMAIN-SUFFIX,steamcontent.com",
      "DOMAIN-SUFFIX,dl.steam.clngaa.com",
      "DOMAIN-SUFFIX,st.dl.bscstorage.net",
      "DOMAIN-SUFFIX,st.dl.eccdnx.com",
      "DOMAIN-SUFFIX,st.dl.pinyuncloud.com",
      "DOMAIN-SUFFIX,steampowered.com.8686c.com",
      "DOMAIN-SUFFIX,steamstatic.com.8686c.com",
      "DOMAIN-SUFFIX,alibaba.cdn.steampipe.steamcontent.com",
      "DOMAIN-SUFFIX,queniujq.cn",
      "DOMAIN-SUFFIX,pphimalayanrt.com",
      "DOMAIN-SUFFIX,client-update.queniuqe.com",
      "DOMAIN-SUFFIX,wmsjsteam.com",
      "DOMAIN-SUFFIX,steamchina.com",
      "DOMAIN-SUFFIX,xboxlive.cn",
      "DOMAIN-SUFFIX,nintendoswitch.cn",
      "DOMAIN-SUFFIX,nintendoswitch.com.cn",
      "DOMAIN-SUFFIX,nintendolabo.cn",
      "DOMAIN-SUFFIX,mariokart.cn",
      "DOMAIN-SUFFIX,mariokart.com.cn",
      "DOMAIN-SUFFIX,supermariobros.com.cn",
      "DOMAIN-SUFFIX,supersmashbros.cn",
      "DOMAIN-SUFFIX,supersmashbros.com.cn",
      "DOMAIN-SUFFIX,legendofzelda.cn",
      "DOMAIN-SUFFIX,legendofzelda.com.cn"
    ]
  },
  "ai-openai": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      "DOMAIN-SUFFIX,openai.com",
      "DOMAIN-SUFFIX,openai.org",
      "DOMAIN-SUFFIX,chatgpt.com",
      "DOMAIN-SUFFIX,chat.com",
      "DOMAIN-SUFFIX,chatgpt.site",
      "DOMAIN-SUFFIX,oaistatic.com",
      "DOMAIN-SUFFIX,oaiusercontent.com",
      "DOMAIN-SUFFIX,oaistatsig.com",
      "DOMAIN-SUFFIX,sora.com",
      "DOMAIN-SUFFIX,searchgpt.com",
      "DOMAIN-SUFFIX,crixet.com",
      "DOMAIN,openai-api.arkoselabs.com",
      "DOMAIN,client-api.arkoselabs.com",
      "DOMAIN,api.statsig.com",
      "DOMAIN-SUFFIX,statsigapi.net",
      "DOMAIN-SUFFIX,featuregates.org",
      "DOMAIN-SUFFIX,observeit.net",
      "DOMAIN,openaicom-api-bdcpf8c6d2e9atf6.z01.azurefd.net",
      "DOMAIN-SUFFIX,openaiapi-site.azureedge.net",
      "DOMAIN-SUFFIX,openaicom.imgix.net",
      "DOMAIN-SUFFIX,chatgpt.livekit.cloud",
      "DOMAIN-SUFFIX,host.livekit.cloud",
      "DOMAIN-SUFFIX,turn.livekit.cloud"
    ]
  },
  "ai-claude": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      "DOMAIN-SUFFIX,anthropic.com",
      "DOMAIN-SUFFIX,claude.ai",
      "DOMAIN-SUFFIX,claude.com",
      "DOMAIN-SUFFIX,claude.dev",
      "DOMAIN-SUFFIX,claude.new",
      "DOMAIN-SUFFIX,claude.site",
      "DOMAIN-SUFFIX,clau.de",
      "DOMAIN-SUFFIX,claudeusercontent.com",
      "DOMAIN-SUFFIX,claudemcpclient.com",
      "DOMAIN-SUFFIX,claudepages.dev",
      "DOMAIN-SUFFIX,claudeacademy.com",
      "DOMAIN,servd-anthropic-website.b-cdn.net",
      // Anthropic 自有 IP 段（已合并冗余 /23，统一由 /21 覆盖）
      "IP-CIDR,160.79.104.0/21,no-resolve",
      "IP-CIDR6,2607:6bc0::/48,no-resolve"
    ]
  },
  "ai-gemini": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      // Gemini / AI Studio / DeepMind / NotebookLM / Jules / Antigravity / Cloud Code
      "DOMAIN-SUFFIX,gemini.google",
      "DOMAIN-SUFFIX,gemini.google.com",
      "DOMAIN-SUFFIX,gemini.gstatic.com",
      "DOMAIN-SUFFIX,bard.google.com",
      "DOMAIN-SUFFIX,aistudio.google.com",
      "DOMAIN-SUFFIX,makersuite.google.com",
      "DOMAIN-SUFFIX,notebooklm.google",
      "DOMAIN-SUFFIX,notebooklm.google.com",
      "DOMAIN-SUFFIX,notebooklm.googleapis.com",
      "DOMAIN-SUFFIX,notebooklm-pa.googleapis.com",
      "DOMAIN-SUFFIX,jules.google",
      "DOMAIN-SUFFIX,jules.google.com",
      "DOMAIN-SUFFIX,labs.google",
      "DOMAIN-SUFFIX,antigravity.google",
      "DOMAIN-SUFFIX,antigravity.dev",
      "DOMAIN-SUFFIX,antigravity-unleash.goog",
      "DOMAIN-SUFFIX,antigravity.googleapis.com",
      "DOMAIN-SUFFIX,antigravity-pa.googleapis.com",
      "DOMAIN-SUFFIX,cloudcode-pa.googleapis.com",
      "DOMAIN-SUFFIX,daily-cloudcode-pa.googleapis.com",
      "DOMAIN-SUFFIX,cloudaicompanion.googleapis.com",
      "DOMAIN-SUFFIX,aisandbox-pa.googleapis.com",
      "DOMAIN-SUFFIX,robinfrontend-pa.googleapis.com",
      "DOMAIN-SUFFIX,webchannel-robinfrontend-pa.googleapis.com",
      "DOMAIN-SUFFIX,geller-pa.googleapis.com",
      "DOMAIN-SUFFIX,optimizationguide-pa.googleapis.com",
      "DOMAIN-SUFFIX,proactivebackend-pa.googleapis.com",
      "DOMAIN-SUFFIX,translate.googleapis.com",
      "DOMAIN-SUFFIX,deepmind.com",
      "DOMAIN-SUFFIX,deepmind.google",
      "DOMAIN-SUFFIX,generativeai.google",
      "DOMAIN,alkalimakersuite-pa.clients6.google.com",
      "DOMAIN,generativelanguage.googleapis.com",
      "DOMAIN,ai.google.dev"
    ]
  },
  "ai-copilot": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      "DOMAIN-SUFFIX,copilot.microsoft.com",
      "DOMAIN-SUFFIX,copilot.cloud.microsoft",
      "DOMAIN-SUFFIX,m365.cloud.microsoft",
      "DOMAIN,sydney.bing.com",
      "DOMAIN-SUFFIX,edgeservices.bing.com",
      "DOMAIN,r.bing.com",
      "DOMAIN,services.bingapis.com",
      "DOMAIN,www.bing.com",
      "DOMAIN,api.msn.com",
      "DOMAIN,assets.msn.com",
      "DOMAIN-SUFFIX,gateway.bingviz.microsoft.net",
      "DOMAIN-SUFFIX,gateway.bingviz.microsoftapp.net",
      "DOMAIN-SUFFIX,api.microsoftapp.net",
      "DOMAIN-SUFFIX,bing-shopping.microsoft-falcon.io",
      "DOMAIN-SUFFIX,githubcopilot.com",
      "DOMAIN-SUFFIX,copilot.github.com",
      "DOMAIN-SUFFIX,copilot-proxy.githubusercontent.com",
      "DOMAIN-SUFFIX,copilot-stg.com"
    ]
  },
  "ai-extra": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      // Apple Intelligence 关键中继补强（与 apple_intelligence.mrs 配合防地区拦截）
      "DOMAIN,apple-relay.apple.com",
      "DOMAIN,apple-relay.cloudflare.com",
      "DOMAIN,apple-relay.fastly-edge.com",

      // 2025-2026 核心 AI 编程 / Agent / 搜索 / 聚合平台 (v2fly / SukkaW 精选)
      "DOMAIN-SUFFIX,cursor.sh",
      "DOMAIN-SUFFIX,cursor.com",
      "DOMAIN-SUFFIX,cursorapi.com",
      "DOMAIN-SUFFIX,cursor-cdn.com",
      "DOMAIN-SUFFIX,cursorvm.com",
      "DOMAIN-SUFFIX,codeium.com",
      "DOMAIN-SUFFIX,codeiumdata.com",
      "DOMAIN-SUFFIX,windsurf.ai",
      "DOMAIN-SUFFIX,windsurf.com",
      "DOMAIN-SUFFIX,kiro.dev",
      "DOMAIN-SUFFIX,trae.ai",
      "DOMAIN-SUFFIX,augmentcode.com",
      "DOMAIN-SUFFIX,zed.dev",
      "DOMAIN-SUFFIX,cline.bot",
      "DOMAIN-SUFFIX,warp.dev",
      "DOMAIN-SUFFIX,ampcode.com",
      "DOMAIN-SUFFIX,factory.ai",
      "DOMAIN-SUFFIX,jetbrains.ai",
      "DOMAIN-SUFFIX,grazie.ai",
      "DOMAIN-SUFFIX,grazie.aws.intellij.net",
      "DOMAIN-SUFFIX,grok.com",
      "DOMAIN-SUFFIX,grok.x.com",
      "DOMAIN-SUFFIX,x.ai",
      "DOMAIN-SUFFIX,perplexity.ai",
      "DOMAIN-SUFFIX,pplx.ai",
      "DOMAIN-SUFFIX,openrouter.ai",
      "DOMAIN-SUFFIX,poe.com",
      "DOMAIN-SUFFIX,poecdn.net",
      "DOMAIN-SUFFIX,coze.com",
      "DOMAIN-SUFFIX,ciciai.com",
      "DOMAIN-SUFFIX,dola.com",
      "DOMAIN-SUFFIX,dify.ai",
      "DOMAIN-SUFFIX,v0.dev",
      "DOMAIN-SUFFIX,v0.app",
      "DOMAIN-SUFFIX,bolt.new",
      "DOMAIN-SUFFIX,lovable.dev",
      "DOMAIN-SUFFIX,replit.com",
      "DOMAIN-SUFFIX,devin.ai",
      "DOMAIN-SUFFIX,manus.im",
      "DOMAIN-SUFFIX,manus.app",
      "DOMAIN-SUFFIX,genspark.ai",
      "DOMAIN-SUFFIX,huggingface.co",
      "DOMAIN-SUFFIX,hf.co",
      "DOMAIN-SUFFIX,hf.space",
      "DOMAIN-SUFFIX,civitai.com",
      "DOMAIN-SUFFIX,midjourney.com",
      "DOMAIN-SUFFIX,groq.com",
      "DOMAIN-SUFFIX,cerebras.ai",
      "DOMAIN-SUFFIX,sambanova.ai",
      "DOMAIN-SUFFIX,mistral.ai",
      "DOMAIN-SUFFIX,cohere.com",
      "DOMAIN-SUFFIX,cohere.ai",
      "DOMAIN-SUFFIX,character.ai",
      "DOMAIN-SUFFIX,elevenlabs.io",
      "DOMAIN-SUFFIX,coarena.ai",
      "DOMAIN-SUFFIX,hark.com",

      // 创意 / 音视频 / 算力云 / 向量库 / 评测平台
      "DOMAIN-SUFFIX,stability.ai",
      "DOMAIN-SUFFIX,replicate.com",
      "DOMAIN-SUFFIX,replicate.delivery",
      "DOMAIN-SUFFIX,leonardo.ai",
      "DOMAIN-SUFFIX,ideogram.ai",
      "DOMAIN-SUFFIX,krea.ai",
      "DOMAIN-SUFFIX,tensor.art",
      "DOMAIN-SUFFIX,fal.ai",
      "DOMAIN-SUFFIX,fal.run",
      "DOMAIN-SUFFIX,photoroom.com",
      "DOMAIN-SUFFIX,runwayml.com",
      "DOMAIN-SUFFIX,lumalabs.ai",
      "DOMAIN-SUFFIX,pika.art",
      "DOMAIN-SUFFIX,viggle.ai",
      "DOMAIN-SUFFIX,hedra.com",
      "DOMAIN-SUFFIX,klingai.com",
      "DOMAIN-SUFFIX,hailuoai.video",
      "DOMAIN-SUFFIX,suno.com",
      "DOMAIN-SUFFIX,suno.ai",
      "DOMAIN-SUFFIX,udio.com",
      "DOMAIN-SUFFIX,riffusion.com",
      "DOMAIN-SUFFIX,play.ht",
      "DOMAIN-SUFFIX,murf.ai",
      "DOMAIN-SUFFIX,speechify.com",
      "DOMAIN-SUFFIX,deepgram.com",
      "DOMAIN-SUFFIX,assemblyai.com",
      "DOMAIN-SUFFIX,heygen.com",
      "DOMAIN-SUFFIX,synthesia.io",
      "DOMAIN-SUFFIX,d-id.com",
      "DOMAIN-SUFFIX,descript.com",
      "DOMAIN-SUFFIX,captions.ai",
      "DOMAIN-SUFFIX,otter.ai",
      "DOMAIN-SUFFIX,fireflies.ai",
      "DOMAIN-SUFFIX,tldv.io",
      "DOMAIN-SUFFIX,granola.ai",
      "DOMAIN-SUFFIX,tokenharbor.ai",
      "DOMAIN-SUFFIX,together.ai",
      "DOMAIN-SUFFIX,together.xyz",
      "DOMAIN-SUFFIX,deepinfra.com",
      "DOMAIN-SUFFIX,anyscale.com",
      "DOMAIN-SUFFIX,lepton.ai",
      "DOMAIN-SUFFIX,fireworks.ai",
      "DOMAIN-SUFFIX,baseten.co",
      "DOMAIN-SUFFIX,modal.com",
      "DOMAIN-SUFFIX,weights.gg",
      "DOMAIN-SUFFIX,phind.com",
      "DOMAIN-SUFFIX,you.com",
      "DOMAIN-SUFFIX,tavily.com",
      "DOMAIN-SUFFIX,exa.ai",
      "DOMAIN-SUFFIX,lmarena.ai",
      "DOMAIN-SUFFIX,lmsys.org",
      "DOMAIN-SUFFIX,pinecone.io",
      "DOMAIN-SUFFIX,weaviate.io",
      "DOMAIN-SUFFIX,qdrant.tech",
      "DOMAIN-SUFFIX,zilliz.com",
      "DOMAIN-SUFFIX,llamaindex.ai",
      "DOMAIN-SUFFIX,langfuse.com",
      "DOMAIN-SUFFIX,e2b.dev",
      "DOMAIN-SUFFIX,gamma.app",
      "DOMAIN-SUFFIX,tome.app",
      "DOMAIN-SUFFIX,invideo.io",
      "DOMAIN-SUFFIX,pictory.ai",
      "DOMAIN-SUFFIX,fliki.ai"
    ]
  },
  "ai-cn": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      // 国产大模型 / 编程助手 / 多模型网关直连
      "DOMAIN-SUFFIX,deepseek.com",
      "DOMAIN-SUFFIX,deepseek.cn",
      "DOMAIN-SUFFIX,moonshot.cn",
      "DOMAIN-SUFFIX,kimi.com",
      "DOMAIN-SUFFIX,kimi.ai",
      "DOMAIN-SUFFIX,kimi.moonshot.cn",
      "DOMAIN-SUFFIX,bigmodel.cn",
      "DOMAIN-SUFFIX,zhipuai.cn",
      "DOMAIN-SUFFIX,chatglm.cn",
      "DOMAIN-SUFFIX,qingyan.cn",
      "DOMAIN-SUFFIX,doubao.com",
      "DOMAIN-SUFFIX,marscode.cn",
      "DOMAIN-SUFFIX,trae.com.cn",
      "DOMAIN-SUFFIX,volces.com",
      "DOMAIN-SUFFIX,volcengine.com",
      "DOMAIN-SUFFIX,tongyi.com",
      "DOMAIN-SUFFIX,tongyi.aliyun.com",
      "DOMAIN-SUFFIX,qianwen.com",
      "DOMAIN-SUFFIX,qwenlm.ai",
      "DOMAIN-SUFFIX,dashscope.aliyuncs.com",
      "DOMAIN-SUFFIX,bailian.console.aliyun.com",
      "DOMAIN-SUFFIX,minimaxi.com",
      "DOMAIN-SUFFIX,minimax.chat",
      "DOMAIN-SUFFIX,hailuoai.com",
      "DOMAIN-SUFFIX,yiyan.baidu.com",
      "DOMAIN-SUFFIX,wenxin.baidu.com",
      "DOMAIN-SUFFIX,ernie.baidu.com",
      "DOMAIN-SUFFIX,aip.baidubce.com",
      "DOMAIN-SUFFIX,hunyuan.tencent.com",
      "DOMAIN-SUFFIX,yuanbao.tencent.com",
      "DOMAIN-SUFFIX,ima.qq.com",
      "DOMAIN-SUFFIX,baichuan-ai.com",
      "DOMAIN-SUFFIX,stepfun.com",
      "DOMAIN-SUFFIX,yuewen.cn",
      "DOMAIN-SUFFIX,01.ai",
      "DOMAIN-SUFFIX,yi.com",
      "DOMAIN-SUFFIX,sensetime.com",
      "DOMAIN-SUFFIX,sensenova.cn",
      "DOMAIN-SUFFIX,xinghuo.xfyun.cn",
      "DOMAIN-SUFFIX,siliconflow.cn",
      "DOMAIN-SUFFIX,modelscope.cn",
      "DOMAIN-SUFFIX,coze.cn",
      "DOMAIN-SUFFIX,jimeng.jianying.com",
      "DOMAIN-SUFFIX,klingai.kuaishou.com",
      "DOMAIN-SUFFIX,metaso.cn",
      "DOMAIN-SUFFIX,tiangong.cn",
      "DOMAIN-SUFFIX,n.cn",
      "DOMAIN-SUFFIX,taotoken.net"
    ]
  },

  // ---- 7. Windows PC 专属进程级规则集 (Inline，依赖 find-process-mode: strict) ----
  // 国内高频下载 / BT / 网盘 / 国产远控 / 国服专属客户端直连（使用精确 PROCESS-NAME 防止误伤如 thunderbird.exe）
  "cn-processes": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      // BT / P2P / 下载器直连（防止跑空节点流量或触发机场 BT 审计）
      "PROCESS-NAME,qbittorrent.exe",
      "PROCESS-NAME,transmission-qt.exe",
      "PROCESS-NAME,transmission-daemon.exe",
      "PROCESS-NAME,aria2c.exe",
      "PROCESS-NAME,BitComet.exe",
      "PROCESS-NAME,BitComet_x64.exe",
      "PROCESS-NAME,uTorrent.exe",
      "PROCESS-NAME,BitTorrent.exe",
      "PROCESS-NAME,Thunder.exe",
      "PROCESS-NAME,ThunderPlatform.exe",
      "PROCESS-NAME,DownloadSDKServer.exe",
      // 国内主流网盘客户端满速直连
      "PROCESS-NAME,baidunetdisk.exe",
      "PROCESS-NAME,baidunetdiskhost.exe",
      "PROCESS-NAME,aDrive.exe",
      "PROCESS-NAME,aliyundrive.exe",
      // 国产远程桌面直连（避免绕道代理导致高延迟掉帧）
      "PROCESS-NAME,ToDesk.exe",
      "PROCESS-NAME,ToDesk_Service.exe",
      "PROCESS-NAME,SunloginClient.exe",
      "PROCESS-NAME,GameViewer.exe",
      // 国服专属游戏平台与国服原神客户端直连（国际服为 GenshinImpact.exe，互不冲突）
      "PROCESS-NAME,WeGame.exe",
      "PROCESS-NAME,wegame.exe",
      "PROCESS-NAME,rail.exe",
      "PROCESS-NAME,TenioDL.exe",
      "PROCESS-NAME,YuanShen.exe"
    ]
  },
  // 海外游戏平台与语音客户端进程识别（捕获游戏裸 IP / UDP / P2P 联机流量）
  // 约束说明：因 game-cn 与 steam_cn 排在进程规则之前，Steam 国内 CDN 下载仍走直连满速；
  // 若需要玩国服 LOL / 无畏契约 / 国服战网，可在「🎮 游戏平台」组临时切换为 DIRECT 或注释对应行。
  "game-processes": {
    "type": "inline",
    "behavior": "classical",
    "payload": [
      "PROCESS-NAME-WILDCARD,*Steam*",
      "PROCESS-NAME-WILDCARD,*EpicGames*",
      "PROCESS-NAME-WILDCARD,*EpicWebHelper*",
      "PROCESS-NAME-WILDCARD,*Battle.net*",
      "PROCESS-NAME-WILDCARD,*RiotClient*",
      "PROCESS-NAME-WILDCARD,*LeagueClient*",
      "PROCESS-NAME-WILDCARD,*VALORANT*",
      "PROCESS-NAME-WILDCARD,*Ubisoft*",
      "PROCESS-NAME-WILDCARD,*upc.exe*",
      "PROCESS-NAME-WILDCARD,*EADesktop*",
      "PROCESS-NAME-WILDCARD,*EABackgroundService*",
      "PROCESS-NAME-WILDCARD,*Origin.exe*",
      "PROCESS-NAME-WILDCARD,*GalaxyClient*",
      "PROCESS-NAME-WILDCARD,*Rockstar*",
      "PROCESS-NAME-WILDCARD,*SocialClub*",
      "PROCESS-NAME-WILDCARD,*Discord*"
    ]
  }
};

const RULES = [
  // ---- 0. [可选] 全局屏蔽 QUIC (UDP/443)，遇到油管/谷歌缓冲卡顿时可取消下行注释 ----
  // "AND,((DST-PORT,443),(NETWORK,UDP)),REJECT",

  // ---- 1. 局域网与私有地址直连 (全 MRS + IPv4 / IPv6 补全) ----
  "RULE-SET,private_domain,DIRECT",
  "RULE-SET,private_ip,DIRECT,no-resolve",
  "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
  "IP-CIDR,224.0.0.0/4,DIRECT,no-resolve",
  "IP-CIDR,255.255.255.255/32,DIRECT,no-resolve",
  "IP-CIDR6,::1/128,DIRECT,no-resolve",
  "IP-CIDR6,fc00::/7,DIRECT,no-resolve",
  "IP-CIDR6,fe80::/10,DIRECT,no-resolve",

  // ---- 2. 个人自定义置顶规则入口（最高优先级，可覆盖后续所有分类） ----
  // 示例："DOMAIN-SUFFIX,example.com,DIRECT", 或 "PROCESS-NAME,MyApp.exe,DIRECT",
  "DOMAIN-SUFFIX,ping0.cc,🎯 节点选择",

  // ---- 3. Windows 国内进程与 PT / BT 直连防封 ----
  "RULE-SET,cn-processes,DIRECT",
  "RULE-SET,pt,DIRECT",
  "RULE-SET,tracker,DIRECT",

  // ---- 4. 广告与 Windows 隐私遥测拦截（秋风 + MetaCubeX + win-spy） ----
  "RULE-SET,ads_awavenue,🛑 广告拦截",
  "RULE-SET,ads_meta,🛑 广告拦截",
  "RULE-SET,win_spy,🛑 广告拦截",

  // ---- 5. Apple Intelligence 优先于国区苹果直连（防止中继域名被 apple_cn 误截） ----
  "RULE-SET,apple_intelligence,🤖 AI服务",

  // ---- 6. 国内 AI、国服游戏与 Steam 国内 CDN、Windows 更新、NTP、苹果/微软国内 CDN 直连 ----
  // 必须排在 game-processes 之前，保证 Steam 下载满速直连
  "RULE-SET,ai-cn,DIRECT",
  "RULE-SET,ai_cn_mrs,DIRECT",
  "RULE-SET,game-cn,DIRECT",
  "RULE-SET,games_cn,DIRECT",
  "RULE-SET,steam_cn,DIRECT",
  "RULE-SET,win_update,DIRECT",
  "DOMAIN-SUFFIX,windowsupdate.com,DIRECT",
  "DOMAIN-SUFFIX,download.windowsupdate.com,DIRECT",
  "DOMAIN-SUFFIX,delivery.mp.microsoft.com,DIRECT",
  "DOMAIN-SUFFIX,update.microsoft.com,DIRECT",
  "RULE-SET,ntp,DIRECT",
  "RULE-SET,apple_cn,DIRECT",
  "RULE-SET,microsoft_cn,DIRECT",

  // ---- 7. AI 专项精准分流 (最高优先级防误判，默认走无港自动优选) ----
  "RULE-SET,ai-openai,🧠 ChatGPT",
  "RULE-SET,openai,🧠 ChatGPT",
  "RULE-SET,ai-claude,🎭 Claude",
  "RULE-SET,anthropic,🎭 Claude",
  "RULE-SET,ai-gemini,✨ Gemini",
  "RULE-SET,google_gemini,✨ Gemini",
  "RULE-SET,google_deepmind,✨ Gemini",
  "RULE-SET,ai-copilot,🧩 Copilot",
  "RULE-SET,github_copilot,🧩 Copilot",
  "RULE-SET,xai,🤖 AI服务",
  "RULE-SET,ai-extra,🤖 AI服务",
  "RULE-SET,ai,🤖 AI服务",

  // ---- 8. Windows 海外游戏进程、开发容器、流媒体与高频海外服务 ----
  "RULE-SET,game-processes,🎮 游戏平台",
  "RULE-SET,games,🎮 游戏平台",
  "RULE-SET,discord,🎮 游戏平台",
  "RULE-SET,github,🔍 谷歌服务",
  "RULE-SET,docker,🎯 节点选择",
  "RULE-SET,youtube,📺 油管专用",
  "RULE-SET,disney,🎬 流媒体",
  "RULE-SET,netflix,🎬 流媒体",
  "RULE-SET,spotify,🎬 流媒体",
  "RULE-SET,tiktok,🎬 流媒体",
  "RULE-SET,bahamut,🎬 流媒体",
  "RULE-SET,biliintl,🎬 流媒体",
  "RULE-SET,twitch,🎬 流媒体",
  "RULE-SET,hbo,🎬 流媒体",
  "RULE-SET,primevideo,🎬 流媒体",
  "RULE-SET,netflix_ip,🎬 流媒体,no-resolve",
  "RULE-SET,apple,🍎 苹果服务",
  "RULE-SET,google,🔍 谷歌服务",
  "RULE-SET,google_ip,🔍 谷歌服务,no-resolve",
  "RULE-SET,telegram,💬 电报专用",
  "RULE-SET,telegram_ip,💬 电报专用,no-resolve",
  "RULE-SET,onedrive,Ⓜ️ 微软服务",
  "RULE-SET,microsoft,Ⓜ️ 微软服务",
  "RULE-SET,twitter,🎯 节点选择",

  // ---- 9. 国内外全局分流与兜底 (先域名、后 IP、最后兜底，避免无谓 DNS 解析) ----
  "RULE-SET,geolocation_not_cn,🚀 兜底代理",
  "RULE-SET,cn_domain,DIRECT",
  "RULE-SET,cn_ip,DIRECT,no-resolve",
  "MATCH,🚀 兜底代理"
];

// 过滤机场非节点信息条目与公告说明（纯 RE2 兼容正则）
const NOTICE_STR = [
  "官网", "流量", "剩余", "到期", "过期", "套餐", "订阅", "重置", "邀请", "客服",
  "返利", "购买", "续费", "试用", "测速", "群组", "机场", "频道", "公告", "维护",
  "说明", "网址", "备用", "失联", "工单", "导航", "面板", "距离下次", "下次重置",
  "最新地址", "更新订阅", "节点异常", "电报群", "tg群",
  "traffic", "expire", "expired", "subscription", "reset", "official", "website"
].join("|");
const NOTICE = new RegExp(NOTICE_STR, "i");

// 辅助函数：生成纯 RE2 兼容的英文地区代码边界正则（精准命中 HK01/US_02，不误伤 Russia/Ukraine/Network）
function codePattern(codes) {
  return "(?:^|[^a-zA-Z])(?:" + codes.join("|") + ")(?:[^a-zA-Z]|$)";
}

const REGIONS = [
  {
    name: "🇭🇰 中国香港节点",
    filter: "🇭🇰|中国香港|香港|深港|沪港|广港|京港|Hong[ -]?Kong|" + codePattern(["HK", "HKG"])
  },
  {
    name: "🇯🇵 日本节点",
    filter: "🇯🇵|日本|东京|大阪|埼玉|川日|沪日|京日|广日|深日|Japan|Tokyo|Osaka|" + codePattern(["JP", "JPN"])
  },
  {
    name: "🇸🇬 新加坡节点",
    filter: "🇸🇬|新加坡|新国|狮城|坡县|Singapore|" + codePattern(["SG", "SGP"])
  },
  {
    name: "🇺🇸 美国节点",
    filter: "🇺🇸|美国|美西|美东|美中|硅谷|洛杉矶|西雅图|圣何塞|芝加哥|纽约|凤凰城|达拉斯|阿什本|华盛顿|俄勒冈|波特兰|United[ -]?States|America|Los[ -]?Angeles|New[ -]?York|San[ -]?Francisco|San[ -]?Jose|Seattle|Silicon|Dallas|Chicago|Phoenix|Oregon|" + codePattern(["US", "USA"])
  },
  {
    name: "🇹🇼 中国台湾节点",
    filter: "🇹🇼|中国台湾|台湾|台北|台中|高雄|新北|彰化|Taiwan|Taipei|" + codePattern(["TW", "TWN"])
  },
  {
    name: "🇰🇷 韩国节点",
    filter: "🇰🇷|韩国|首尔|春川|釜山|Korea|Seoul|" + codePattern(["KR", "KOR"])
  }
].map(function (r) {
  return Object.assign({}, r, { re: new RegExp(r.filter, "i") });
});

const OTHER_NAME = "🌍 其他地区";
const HK_NAME = "🇭🇰 中国香港节点";

const TEST_URL = "https://cp.cloudflare.com/generate_204";
const STD_HEAD = ["🎯 节点选择", "📋 节点手动选择", "♻️ 节点自动选择", "⚖️ 节点负载均衡"];
const DIRECT = "DIRECT";
const REJECT = "REJECT";

// 给 proxy-groups 的 exclude-filter 使用（纯 RE2 兼容，彻底摒弃 (?!...) 负向前瞻）
const HK_EXCLUDE_FILTER = "(?i)(?:" + REGIONS[0].filter + ")";
const ALL_REGIONS_EXCLUDE_FILTER = "(?i)(?:" + REGIONS.map(function (r) { return r.filter; }).join("|") + ")";

function main(config) {
  if (!config || typeof config !== "object") {
    throw new Error("传入的配置对象无效，覆写已中止");
  }

  const providerNames = Object.keys(config["proxy-providers"] || {});
  const rawProxies = Array.isArray(config.proxies) ? config.proxies : [];

  // ---- 1. 筛掉订阅里混入的「官网 / 流量 / 到期」等非节点条目及 DIRECT 占位节点 ----
  const nodes = rawProxies.filter(function (p) {
    return p && typeof p.name === "string"
      && !NOTICE.test(p.name)
      && String(p.type || "").toLowerCase() !== "direct";
  });
  const names = nodes.map(function (p) { return p.name; });
  const byProvider = providerNames.length > 0;

  if (names.length === 0 && !byProvider) {
    throw new Error("订阅里没有解析到任何可用节点，覆写已中止");
  }

  // 若订阅使用 proxy-providers，为其统一注入 exclude-filter 剔除垃圾说明节点（保留原有过滤规则）
  const updatedProxyProviders = Object.assign({}, config["proxy-providers"] || {});
  providerNames.forEach(function (k) {
    const prov = Object.assign({}, updatedProxyProviders[k]);
    prov["exclude-filter"] = prov["exclude-filter"]
      ? "(?:" + prov["exclude-filter"] + ")|(?i:" + NOTICE_STR + ")"
      : "(?i:" + NOTICE_STR + ")";
    updatedProxyProviders[k] = prov;
  });

  // ---- 2. 按地区分桶 ----
  const membersOf = {};
  REGIONS.forEach(function (r) {
    membersOf[r.name] = names.filter(function (n) { return r.re.test(n); });
  });
  const others = names.filter(function (n) {
    return !REGIONS.some(function (r) { return r.re.test(n); });
  });
  const nonHkNames = names.filter(function (n) {
    return !REGIONS[0].re.test(n);
  });

  // 有 proxy-providers 时脚本阶段不可见远端节点名，全量保留地区组并交由内核 filter/exclude-filter 动态筛选
  const keptRegions = REGIONS.filter(function (r) {
    return byProvider || membersOf[r.name].length > 0;
  });
  const keepOther = byProvider || others.length > 0;
  const hasNonHk = byProvider || nonHkNames.length > 0;

  const tail = keptRegions.map(function (r) { return r.name; })
    .concat(keepOther ? [OTHER_NAME] : []);
  const nonHkTail = tail.filter(function (n) { return n !== HK_NAME; });

  const STD = STD_HEAD.concat(tail, [DIRECT]);
  // AI 策略组默认首选「🌐 AI 自动优选 (无港)」，彻底避免走全局自动选择误落入香港节点
  const AI_CANDIDATES = (hasNonHk ? ["🌐 AI 自动优选 (无港)"] : [])
    .concat(nonHkTail, STD_HEAD, [DIRECT]);

  // ---- 3. 组装代理组 ----
  function fixed(name, type, members, extra) {
    return Object.assign({ name: name, type: type, proxies: members }, extra || {});
  }

  // filterOpts: { filter?: string, excludeFilter?: string }
  function pooled(name, type, members, filterOpts, extra) {
    const g = { name: name, type: type };
    if (members && members.length) g.proxies = members;
    if (byProvider) {
      g.use = providerNames;
      g["exclude-type"] = "Direct";
      if (filterOpts && filterOpts.filter) g.filter = filterOpts.filter;
      if (filterOpts && filterOpts.excludeFilter) g["exclude-filter"] = filterOpts.excludeFilter;
    }
    return Object.assign(g, extra || {});
  }

  const health = {
    url: TEST_URL,
    interval: 300,
    timeout: 5000,
    lazy: true,
    "expected-status": 204
  };

  const entryGroups = [
    fixed("🎯 节点选择", "select",
      ["♻️ 节点自动选择", "📋 节点手动选择", "⚖️ 节点负载均衡"].concat(tail, [DIRECT])),
    pooled("📋 节点手动选择", "select", names, null),
    pooled("♻️ 节点自动选择", "url-test", names, null,
      Object.assign({}, health, { tolerance: 50 })),
    pooled("⚖️ 节点负载均衡", "load-balance", names, null,
      Object.assign({}, health, { strategy: "consistent-hashing" }))
  ];

  // AI 专属无港自动测速池（byProvider 下采用 Mihomo 原生 exclude-filter 排除香港节点）
  if (hasNonHk) {
    entryGroups.push(
      pooled("🌐 AI 自动优选 (无港)", "url-test", nonHkNames,
        { excludeFilter: HK_EXCLUDE_FILTER },
        Object.assign({}, health, { tolerance: 50 }))
    );
  }

  const AI_GROUPS = ["🤖 AI服务", "🧠 ChatGPT", "🎭 Claude", "✨ Gemini", "🧩 Copilot"];
  const SERVICE_GROUPS = [
    "📺 油管专用", "🎬 流媒体", "💬 电报专用", "Ⓜ️ 微软服务",
    "🍎 苹果服务", "🔍 谷歌服务", "🎮 游戏平台"
  ];

  const aiGroups = AI_GROUPS.map(function (n) { return fixed(n, "select", AI_CANDIDATES); });
  const serviceGroups = SERVICE_GROUPS.map(function (n) { return fixed(n, "select", STD); });

  const regionGroups = keptRegions.map(function (r) {
    return pooled(r.name, "url-test", membersOf[r.name],
      { filter: "(?i)(?:" + r.filter + ")" },
      Object.assign({}, health, { tolerance: 50 }));
  });
  if (keepOther) {
    regionGroups.push(
      pooled(OTHER_NAME, "select", others, { excludeFilter: ALL_REGIONS_EXCLUDE_FILTER })
    );
  }

  const tailGroups = [
    fixed("🛑 广告拦截", "select", [REJECT, DIRECT]),
    fixed("🚀 兜底代理", "select",
      ["🎯 节点选择", "♻️ 节点自动选择", "⚖️ 节点负载均衡"].concat(tail, [DIRECT]))
  ];

  // ---- 4. 合并 rule-providers（本脚本规则集优先，同时保留订阅自带的其他 provider） ----
  const mergedRuleProviders = Object.assign({}, config["rule-providers"] || {}, RULE_PROVIDERS);

  // ---- 5. 注入 Windows PC 内核基础参数及 TUN / DNS / Sniffer（绝不覆盖客户端面板控制字段与端口） ----
  function cloneConfigObj(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  const overrides = {
    "mode": config.mode || "rule",
    "ipv6": ENABLE_IPV6,
    "find-process-mode": "strict",
    "unified-delay": true,
    "tcp-concurrent": true,
    "global-client-fingerprint": "chrome",
    "profile": Object.assign({}, config.profile || {}, {
      "store-selected": true,
      "store-fake-ip": true
    }),
    "ntp": Object.assign({
      "enable": true,
      "write-to-system": false,
      "server": "ntp.aliyun.com",
      "port": 123,
      "interval": 30
    }, config.ntp || {}),
    "proxy-groups": [].concat(entryGroups, aiGroups, serviceGroups, regionGroups, tailGroups),
    "rules": RULES.slice(),
    "rule-providers": mergedRuleProviders
  };

  if (ENABLE_TUN) {
    overrides["tun"] = cloneConfigObj(TUN_CONFIG);
  }
  if (ENABLE_DNS) {
    overrides["dns"] = cloneConfigObj(DNS_CONFIG);
  }
  if (ENABLE_SNIFFER) {
    overrides["sniffer"] = cloneConfigObj(SNIFFER_CONFIG);
  }

  if (rawProxies.length > 0) {
    // 写回清洗后的节点列表，防止无效信息条目残留
    overrides["proxies"] = nodes;
  }
  if (byProvider) {
    overrides["proxy-providers"] = updatedProxyProviders;
  }

  const result = Object.assign({}, config, overrides);

  console.log(
    "[覆写完成] 有效节点 " + names.length + " 个 / 地区组 " + keptRegions.length
    + " 个 / 代理组 " + result["proxy-groups"].length + " 个 / 规则集 "
    + Object.keys(RULE_PROVIDERS).length + " 个 / 规则 " + RULES.length + " 条"
    + " / Windows模块(TUN:" + (ENABLE_TUN ? "开" : "关")
    + ", DNS:" + (ENABLE_DNS ? "开" : "关")
    + ", Sniffer:" + (ENABLE_SNIFFER ? "开" : "关") + ")"
  );

  return result;
}
