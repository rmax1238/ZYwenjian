/* ============================================================
 * Clash 完美分流 · Android 移动全能版 (2026 Pro Max) —— Mihomo 脚本覆写版
 * 适用内核：Mihomo (Clash.Meta) —— 专为 FlClash Android / Clash Meta for Android (CMFA) / Clash Mi 打造
 * 规则生态：
 *   - MetaCubeX/meta-rules-dat (@meta 分支全量 .mrs 二进制规则集)
 *   - TG-Twilight/AWAvenue-Ads-Rule (秋风广告规则 .mrs 二进制版)
 *   - v2fly/domain-list-community & SukkaW 2026 最新分流规则补强
 *
 * 【Android 专属优化亮点】
 *   1. 适配 Android VpnService 与包名级进程分流：
 *      - 自动开启 find-process-mode: "always"（Mihomo 在 Android 下匹配 App 包名必需），
 *        可通过顶部 ENABLE_APP_ROUTING 开关一键控制。
 *      - 通过 Object.assign 合并注入 TUN 参数，绝不覆盖 FlClash/CMFA 底层传入的 VpnService file-descriptor；
 *        默认开启 strict-route: true 防止底层 DNS 与 App IPv6 流量绕过虚拟网卡泄漏。
 *   2. 消除 Wi-Fi 感叹号与保障 FCM 推送不断连：
 *      - fake-ip-filter 覆盖 Android 原生（connectivitycheck.gstatic.com / *.xn--ngstr-lra8j.com /
 *        services.googleapis.cn）及小米/OPPO/vivo 等国产 ROM 联网探测域，彻底告别信号栏叹号/叉号。
 *      - 将 Google FCM 推送域名 mtalk.google.com（含 alt1~alt8）加入免 Fake-IP 与 sniffer 跳过名单，
 *        同时路由直指 🔍 谷歌服务，维持长连接高可靠推送。
 *   3. “先去广、后直连”的 Android App 分流链路：
 *      - 双层 .mrs 广告拦截排在 cn-apps 之前：国产 App 开屏广告与第三方追踪 SDK 先被精准拦截，
 *        App 本体正常业务再由 cn-apps 包名直连（覆盖微信/支付宝/政务/六大行招行/电商地图/国服手游），
 *        杜绝银行 App 环境风控与定位漂移。
 *      - 为 ChatGPT / Claude / Gemini / Copilot / Grok / Perplexity / Poe / YouTube / Netflix /
 *        Telegram / Play Store 等海外 App 注入包名规则，捕获私有协议与裸 IP 连接。
 *   4. 移动端省电调优：url-test 间隔 600 秒 + lazy: true；绝不覆盖 mixed-port / external-controller / secret。
 * ============================================================ */

// ================= 顶部可调配置开关区 =================
// CDN 镜像源（国内直连若偶发超时，可切换为 https://fastly.jsdelivr.net/gh 或 https://cdn.jsdelivr.net/gh）
const CDN_HOST = "https://testingcf.jsdelivr.net/gh";
// 规则集拉取通道：默认 DIRECT（不消耗节点流量且避免循环依赖）；若直连不通可改为 "🎯 节点选择"
const RULE_PROXY = "DIRECT";
// 规则集更新周期（秒），86400 = 24 小时
const RULE_INTERVAL = 86400;

// Android 平台核心网络与包名分流开关（true = 由本脚本自动注入/合并配置；false = 保留客户端自身设置）
const ENABLE_TUN = true;          // 虚拟网卡参数合并注入（自动保留 VpnService file-descriptor 句柄）
const ENABLE_DNS = true;          // Fake-IP + 防污染/防泄漏 DNS（纯 .mrs 联动）
const ENABLE_SNIFFER = true;      // 域名嗅探（修复 App 纯 IP 连接漏匹配规则）
const ENABLE_IPV6 = false;        // 默认关闭 IPv6，避免蜂窝/Wi-Fi 双栈绕路或泄漏（需要可改为 true）
const ENABLE_APP_ROUTING = true;  // 开启 Android App 包名分流（并自动联动 find-process-mode: "always"）

const MRS_BASE = `${CDN_HOST}/MetaCubeX/meta-rules-dat@meta/geo`;
const AWAVENUE_ADS_URL = `${CDN_HOST}/TG-Twilight/AWAvenue-Ads-Rule@main/Filters/AWAvenue-Ads-Rule-Clash.mrs`;
const DIRECT_DOH = ["https://doh.pub/dns-query", "https://dns.alidns.com/dns-query"];

// ================= Android 内置网络配置 =================
const TUN_CONFIG = {
  "enable": true,
  "stack": "mixed",                    // TCP 走系统栈省电，UDP 走 gvisor 栈兼容性最佳
  "auto-route": true,
  "auto-detect-interface": true,
  "strict-route": true,                // Android 端开启严格路由防止底层 DNS 与 App 绕过 VPN 泄漏（若局域网投屏受阻可改 false）
  "endpoint-independent-nat": false,   // 移动端关闭以节省电量与内核 NAT 表内存
  "dns-hijack": ["any:53", "tcp://any:53"]
};

const SNIFFER_CONFIG = {
  "enable": true,
  "override-destination": false,       // 仅按嗅探域名做路由分流，不改写目标地址，防止证书或 CDN 异常
  "force-dns-mapping": true,
  "parse-pure-ip": true,
  "sniff": {
    "HTTP": { "ports": [80, "8080-8880"] },
    "TLS": { "ports": [443, 8443] },
    "QUIC": { "ports": [443, 8443] }
  },
  "skip-domain": [
    "Mijia Cloud",
    "+.push.apple.com",
    "mtalk.google.com",
    "+.mtalk.google.com",
    "+.wechat.com",
    "+.weixin.qq.com",
    "+.qq.com",
    "+.local",
    "+.lan",
    "+.home.arpa",
    "connectivitycheck.gstatic.com",
    "connectivitycheck.android.com"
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
    "*.localhost",
    "*.arpa",
    "*.home.arpa",
    // Android 原生及国产 ROM 联网状态探测（彻底消除 Wi-Fi 信号栏感叹号/叉号）
    "connectivitycheck.gstatic.com",
    "+.connectivitycheck.gstatic.com",
    "connectivitycheck.android.com",
    "clients3.google.com",
    "clients4.google.com",
    "*.xn--ngstr-lra8j.com",
    "+.services.googleapis.cn",
    "captive.apple.com",
    "connect.rom.miui.com",
    "wifi.vivo.com.cn",
    "+.coloros.com",
    // Google FCM 推送服务（拿真实 IP 维持系统后台 TCP 长连接）
    "mtalk.google.com",
    "alt1.mtalk.google.com",
    "alt2.mtalk.google.com",
    "alt3.mtalk.google.com",
    "alt4.mtalk.google.com",
    "alt5.mtalk.google.com",
    "alt6.mtalk.google.com",
    "alt7.mtalk.google.com",
    "alt8.mtalk.google.com",
    // NTP 时间同步与 STUN 语音通话打洞
    "time.*.com",
    "ntp.*.com",
    "ntp.aliyun.com",
    "time1.cloud.tencent.com",
    "+.pool.ntp.org",
    "+.stun.*.*",
    "+.stun.*.*.*",
    "stun.l.google.com",
    // 国内桌面/移动端本地回调与网银组件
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

  // ---- 2. 双层去广告拦截 (秋风国内/开屏广告 MRS + MetaCubeX 全量广告 MRS) ----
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

  // ---- 3. 国内直连与防封专项 (手游 / NTP / PT / BT / 苹果 / 微软国内 CDN / 官方国产 AI) ----
  "games_cn": createMrsProvider("geosite", "category-games@cn"),
  "apple_cn": createMrsProvider("geosite", "apple-cn"),
  "microsoft_cn": createMrsProvider("geosite", "microsoft@cn"),
  "ntp": createMrsProvider("geosite", "category-ntp"),
  "pt": createMrsProvider("geosite", "category-pt"),
  "tracker": createMrsProvider("geosite", "tracker"),
  "ai_cn_mrs": createMrsProvider("geosite", "category-ai-cn"),

  // ---- 4. AI 专项官方 MRS (同步 v2fly/domain-list-community 最新拆分) ----
  "openai": createMrsProvider("geosite", "openai"),
  "anthropic": createMrsProvider("geosite", "anthropic"),
  "google_gemini": createMrsProvider("geosite", "google-gemini"),
  "google_deepmind": createMrsProvider("geosite", "google-deepmind"),
  "github_copilot": createMrsProvider("geosite", "github-copilot"),
  "xai": createMrsProvider("geosite", "xai"),
  "ai": createMrsProvider("geosite", "category-ai-!cn"),

  // ---- 5. 开发 / 游戏 / 流媒体 / 通讯 / 巨头服务官方 MRS ----
  "github": createMrsProvider("geosite", "github"),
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
      // 国内手游平台 / 腾讯 / 网易 / B站 / 米哈游 / 鹰角 / 库洛 / 悠星
      "DOMAIN-SUFFIX,wegame.com",
      "DOMAIN-SUFFIX,wegame.com.cn",
      "DOMAIN-SUFFIX,tencent-gcloud.com",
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
      "DOMAIN-SUFFIX,bluearchive-cn.com"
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
      // 国产大模型 / 多模型网关直连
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
  }
};

// 仅在开启 Android 包名级分流时注册包名规则集，确保关闭时不产生孤儿 provider
if (ENABLE_APP_ROUTING) {
  Object.assign(RULE_PROVIDERS, {
    // ---- 7. Android 专属 App 包名规则集 (需搭配 find-process-mode: always) ----
    "cn-apps": {
      "type": "inline",
      "behavior": "classical",
      "payload": [
        // 社交 / 支付 / 出行 / 政务
        "PROCESS-NAME,com.tencent.mm",                  // 微信
        "PROCESS-NAME,com.tencent.mobileqq",            // QQ
        "PROCESS-NAME,com.eg.android.AlipayGphone",     // 支付宝
        "PROCESS-NAME,com.unionpay",                    // 云闪付
        "PROCESS-NAME,com.MobileTicket",                // 铁路 12306
        "PROCESS-NAME,com.tmri.app.main",               // 交管 12123
        "PROCESS-NAME,cn.gov.tax.its",                  // 个人所得税
        // 六大行 + 招行 / 平安（防止走代理触发风控）
        "PROCESS-NAME,com.icbc",                        // 工商银行
        "PROCESS-NAME,com.chinamworld.main",            // 建设银行
        "PROCESS-NAME,com.android.bankabc",             // 农业银行
        "PROCESS-NAME,com.chinamworld.bocmbci",         // 中国银行
        "PROCESS-NAME,cmb.pb",                          // 招商银行
        "PROCESS-NAME,com.pingan.paces.ccms",           // 平安口袋银行
        // 电商 / 地图 / 本地生活 / 国内影音
        "PROCESS-NAME,com.taobao.taobao",               // 淘宝
        "PROCESS-NAME,com.jingdong.app.mall",           // 京东
        "PROCESS-NAME,com.xunmeng.pinduoduo",           // 拼多多
        "PROCESS-NAME,com.sankuai.meituan",             // 美团
        "PROCESS-NAME,com.autonavi.minimap",            // 高德地图
        "PROCESS-NAME,com.baidu.BaiduMap",              // 百度地图
        "PROCESS-NAME,tv.danmaku.bili",                 // 哔哩哔哩（国内版）
        "PROCESS-NAME,com.ss.android.ugc.aweme",        // 抖音（国内版）
        "PROCESS-NAME,com.xingin.xhs",                  // 小红书
        "PROCESS-NAME,com.netease.cloudmusic",          // 网易云音乐
        // 国服热门手游与手机下载器（国际服包名不同，互不冲突）
        "PROCESS-NAME,com.miHoYo.Yuanshen",             // 原神（国服）
        "PROCESS-NAME,com.miHoYo.hkrpg",                // 崩坏：星穹铁道（国服）
        "PROCESS-NAME,com.hypergryph.arknights",        // 明日方舟
        "PROCESS-NAME,com.kurogame.mingchao",           // 鸣潮（国服）
        "PROCESS-NAME,com.tencent.tmgp.sgame",          // 王者荣耀
        "PROCESS-NAME,com.tencent.tmgp.pubgmhd",        // 和平精英
        "PROCESS-NAME,com.xunlei.downloadprovider",     // 手机迅雷
        "PROCESS-NAME,com.baidu.netdisk"                // 百度网盘
      ]
    },
    "telegram-apps": {
      "type": "inline",
      "behavior": "classical",
      "payload": [
        "PROCESS-NAME,org.telegram.messenger",
        "PROCESS-NAME,org.telegram.messenger.web",
        "PROCESS-NAME,org.telegram.plus",
        "PROCESS-NAME,tw.nekomimi.nekogram",
        "PROCESS-NAME,org.thunderdog.challegram",
        "PROCESS-NAME,com.radolyn.ayugram",
        "PROCESS-NAME,uz.unnarsx.cherrygram"
      ]
    },
    "youtube-apps": {
      "type": "inline",
      "behavior": "classical",
      "payload": [
        "PROCESS-NAME,com.google.android.youtube",
        "PROCESS-NAME,app.revanced.android.youtube",
        "PROCESS-NAME,com.google.android.apps.youtube.music"
      ]
    },
    "media-apps": {
      "type": "inline",
      "behavior": "classical",
      "payload": [
        "PROCESS-NAME,com.netflix.mediaclient",
        "PROCESS-NAME,com.disney.disneyplus",
        "PROCESS-NAME,com.spotify.music",
        "PROCESS-NAME,com.zhiliaoapp.musically",
        "PROCESS-NAME,com.ss.android.ugc.trill",
        "PROCESS-NAME,tv.twitch.android.app",
        "PROCESS-NAME,com.bilibili.app.in",
        "PROCESS-NAME,tw.com.gamer.android.animad"
      ]
    },
    "game-apps": {
      "type": "inline",
      "behavior": "classical",
      "payload": [
        "PROCESS-NAME,com.discord",
        "PROCESS-NAME,com.valvesoftware.android.steam.community"
      ]
    }
  });
}

const RULES = [].concat(
  [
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

    // ---- 2. Android 连通性检测、FCM 推送与个人置顶规则 ----
    "DOMAIN-SUFFIX,services.googleapis.cn,DIRECT",
    "DOMAIN-SUFFIX,xn--ngstr-lra8j.com,DIRECT",
    "DOMAIN-SUFFIX,mtalk.google.com,🔍 谷歌服务",
    "DOMAIN-SUFFIX,ping0.cc,🎯 节点选择",

    // ---- 3. 双层广告拦截（刻意置于 cn-apps 之前：先截杀国产 App 开屏与 SDK 广告，再让 App 本体走直连） ----
    "RULE-SET,ads_awavenue,🛑 广告拦截",
    "RULE-SET,ads_meta,🛑 广告拦截"
  ],
  // ---- 4. 国内 App 包名与 PT / BT 直连防封 ----
  ENABLE_APP_ROUTING ? ["RULE-SET,cn-apps,DIRECT"] : [],
  [
    "RULE-SET,pt,DIRECT",
    "RULE-SET,tracker,DIRECT",

    // ---- 5. 国内 AI、国内手游、NTP 校时、苹果/微软国内 CDN 优先直连 ----
    "RULE-SET,ai-cn,DIRECT",
    "RULE-SET,ai_cn_mrs,DIRECT",
    "RULE-SET,game-cn,DIRECT",
    "RULE-SET,games_cn,DIRECT",
    "RULE-SET,ntp,DIRECT",
    "RULE-SET,apple_cn,DIRECT",
    "RULE-SET,microsoft_cn,DIRECT"
  ],
  // ---- 6. AI 专项精准分流 (先锁定 Android AI 官方 App 包名，再走高精度域名集，默认无港优选) ----
  ENABLE_APP_ROUTING ? [
    "PROCESS-NAME,com.openai.chatgpt,🧠 ChatGPT",
    "PROCESS-NAME,com.anthropic.claude,🎭 Claude",
    "PROCESS-NAME,com.google.android.apps.bard,✨ Gemini",
    "PROCESS-NAME,com.microsoft.copilot,🧩 Copilot",
    "PROCESS-NAME,ai.x.grok,🤖 AI服务",
    "PROCESS-NAME,ai.perplexity.app.android,🤖 AI服务",
    "PROCESS-NAME,com.quora.poe,🤖 AI服务"
  ] : [],
  [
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
    "RULE-SET,ai,🤖 AI服务"
  ],
  // ---- 7. 海外 App 包名、开发、游戏、流媒体与高频海外服务 ----
  ENABLE_APP_ROUTING ? ["PROCESS-NAME,com.android.vending,🔍 谷歌服务"] : [],
  [
    "RULE-SET,github,🔍 谷歌服务"
  ],
  ENABLE_APP_ROUTING ? ["RULE-SET,game-apps,🎮 游戏平台"] : [],
  [
    "RULE-SET,games,🎮 游戏平台",
    "RULE-SET,discord,🎮 游戏平台"
  ],
  ENABLE_APP_ROUTING ? ["RULE-SET,youtube-apps,📺 油管专用"] : [],
  [
    "RULE-SET,youtube,📺 油管专用"
  ],
  ENABLE_APP_ROUTING ? ["RULE-SET,media-apps,🎬 流媒体"] : [],
  [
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
    "RULE-SET,google_ip,🔍 谷歌服务,no-resolve"
  ],
  ENABLE_APP_ROUTING ? ["RULE-SET,telegram-apps,💬 电报专用"] : [],
  [
    "RULE-SET,telegram,💬 电报专用",
    "RULE-SET,telegram_ip,💬 电报专用,no-resolve",
    "RULE-SET,onedrive,Ⓜ️ 微软服务",
    "RULE-SET,microsoft,Ⓜ️ 微软服务",
    "RULE-SET,twitter,🎯 节点选择",

    // ---- 8. 国内外全局分流与兜底 (先域名、后 IP、最后兜底，避免无谓 DNS 解析) ----
    "RULE-SET,geolocation_not_cn,🚀 兜底代理",
    "RULE-SET,cn_domain,DIRECT",
    "RULE-SET,cn_ip,DIRECT,no-resolve",
    "MATCH,🚀 兜底代理"
  ]
);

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

  // Android 移动端省电健康检查配置：10 分钟间隔 + lazy 懒测速
  const health = {
    url: TEST_URL,
    interval: 600,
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

  // ---- 5. 注入 Android 内核基础参数及合并 TUN / DNS / Sniffer（绝不覆盖面板控制字段与 VpnService 句柄） ----
  function cloneConfigObj(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  const overrides = {
    "mode": config.mode || "rule",
    "log-level": "warning",
    "ipv6": ENABLE_IPV6,
    "find-process-mode": ENABLE_APP_ROUTING ? "always" : "off", // Android VpnService 下必须为 always 才能匹配 App 包名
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
    // 必须与原有 config.tun 合并，保留 FlClash / CMFA 传入的 VpnService file-descriptor / device 等底层字段
    overrides["tun"] = Object.assign({}, config.tun || {}, cloneConfigObj(TUN_CONFIG));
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
    "[Android覆写完成] 有效节点 " + names.length + " 个 / 地区组 " + keptRegions.length
    + " 个 / 代理组 " + result["proxy-groups"].length + " 个 / 规则集 "
    + Object.keys(RULE_PROVIDERS).length + " 个 / 规则 " + RULES.length + " 条"
    + " / Android模块(TUN:" + (ENABLE_TUN ? "开" : "关")
    + ", DNS:" + (ENABLE_DNS ? "开" : "关")
    + ", Sniffer:" + (ENABLE_SNIFFER ? "开" : "关")
    + ", 包名分流:" + (ENABLE_APP_ROUTING ? "开" : "关") + ")"
  );

  return result;
}
