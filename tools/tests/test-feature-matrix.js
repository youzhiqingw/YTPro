/* 功能矩阵回归测试（Node 直跑：node tools/tests/test-feature-matrix.js）
   目的：对 README「Features」里可在本地源码验证的功能逐项做行为级/静态检查，
   与已有的 test-download-default / test-settings-wiring / test-fullscreen /
   test-manifest-queries / test-versions / test-upstream-sync 互补。

   约定（AGENTS.md 第 4 节）：
   - PASS/FAIL 只针对「本地源码里确实存在实现」的功能；
   - GAP 表示功能在本地源码中缺失或无法离线验证（不伪造通过，单独列出）；
   - 需要真机/系统能力的项（下载器交接、PiP 窗口、系统通知）只验证 JS 侧接线，
     真机表现不在本文件的断言范围内。

   本文件从 scripts/script.js 提取真实函数体，在桩环境执行，不复制实现。 */
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var root = path.join(__dirname, "..", "..");
var src = fs.readFileSync(path.join(root, "scripts", "script.js"), "utf8");

var results = [];
function pass(name, cond, detail) {
  results.push({ state: cond ? "PASS" : "FAIL", name: name, detail: detail || "" });
}
function gap(name, detail) {
  results.push({ state: "GAP", name: name, detail: detail || "" });
}

/* 与既有测试一致的函数提取器（按花括号配平） */
function extractFn(name) {
  var marker = "function " + name + "(";
  var i = src.indexOf(marker);
  if (i < 0) { return null; }
  /* 保留 async 修饰符（checkSponsors/fDislikes 等需要 await） */
  if (src.slice(Math.max(0, i - 6), i) === "async ") {
    i -= 6;
  }
  var d = 0, j = src.indexOf("{", i);
  for (var k = j; k < src.length; k++) {
    if (src[k] === "{") { d++; }
    else if (src[k] === "}") { d--; if (d === 0) { return src.slice(i, k + 1); } }
  }
  return null;
}
/* 提取顶层 var 对象字面量语句（按花括号配平到分号；值内字符串不含花括号，配平安全）。
   2026-11-29 视觉统一：ytProHeart 重绘收敛到 ytproAbHeartHTML，桩需一并注入
   YTPRO_AB_INNER / ytproAbIcon。 */
function extractVar(name) {
  var marker = "var " + name + "={";
  var i = src.indexOf(marker);
  if (i < 0) { return null; }
  var d = 0, j = src.indexOf("{", i);
  for (var k = j; k < src.length; k++) {
    if (src[k] === "{") { d++; }
    else if (src[k] === "}") { d--; if (d === 0) { return src.slice(i, src.indexOf(";", k) + 1); } }
  }
  return null;
}

/* 提取匿名 IIFE（media gesture）：marker 是紧邻 IIFE 的注释，取其后的 "(function(){"，按花括号配平 */
function extractIife(marker) {
  var mi = src.indexOf(marker);
  if (mi < 0) { return null; }
  var start = src.indexOf("(function(){", mi);
  if (start < 0 || start - mi > 5000) { return null; }
  var d = 0;
  for (var i = start; i < src.length; i++) {
    if (src[i] === "{") { d++; }
    else if (src[i] === "}") {
      d--;
      if (d === 0) { return src.slice(start, i + 1) + ")()"; }
    }
  }
  return null;
}

function el() {
  return {
    style: {}, children: [], innerHTML: "", id: "", textContent: "",
    removed: 0, clicked: 0,
    remove: function () { this.removed++; },
    click: function () { this.clicked++; },
    setAttribute: function (k, v) { this[k] = v; },
    getAttribute: function (k) { return this[k]; },
    removeAttribute: function (k) { delete this[k]; },
    appendChild: function (n) { this.children.push(n); return n; },
    insertBefore: function (n, ref) { this.inserted = { node: n, ref: ref }; return n; },
    addEventListener: function (t, fn) { (this._on = this._on || {}); (this._on[t] = this._on[t] || []).push(fn); },
    fire: function (t, ev) { var l = (this._on && this._on[t]) || []; for (var i = 0; i < l.length; i++) { l[i](ev); } },
    getBoundingClientRect: function () { return { width: 1280, height: 720 }; }
  };
}

function ls(initial) {
  var store = {};
  var api = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); api[k] = String(v); },
    removeItem: function (k) { delete store[k]; delete api[k]; }
  };
  for (var k in (initial || {})) {
    store[k] = String(initial[k]);
    api[k] = String(initial[k]); /* 兼容 localStorage['VP9'] 形式的读取 */
  }
  return api;
}

function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

(async function main() {

  /* ================= 1. 广告拦截（adsBlock） ================= */
  var adsSrc = extractFn("adsBlock");
  pass("广告拦截：adsBlock 存在", !!adsSrc);
  if (adsSrc) {
    function runAds(shortsOn) {
      var video = el();
      video.removeAttribute = function (k) { this.removedAttr = this.removedAttr || []; this.removedAttr.push(k); };
      var adVideo = { currentTime: 0, duration: 120 };
      var skipBtn = el();
      var ads = [el()], prom = el(), comp = el(), paid = el(),
          reel = el(), lockup = el(), bigShorts = el();
      var intent = { href: "intent://xyz#Intent;scheme=https;end", style: {} };
      var normal = { href: "https://m.youtube.com/watch?v=1", style: {} };
      var doc = {
        getElementsByClassName: function (n) {
          if (n === "video-stream") { return [video]; }
          if (n === "ad-interrupting") { return [{ getElementsByTagName: function () { return [adVideo]; } }]; }
          if (n === "ytp-ad-skip-button-modern") { return [skipBtn]; }
          if (n === "big-shorts-singleton") { return [bigShorts]; }
          return [];
        },
        getElementsByTagName: function (n) {
          if (n === "ad-slot-renderer") { return ads; }
          if (n === "ytm-promoted-sparkles-web-renderer") { return [prom]; }
          if (n === "ytm-companion-ad-renderer") { return [comp]; }
          if (n === "ytm-paid-content-overlay-renderer") { return [paid]; }
          if (n === "ytm-reel-shelf-renderer") { return [reel]; }
          if (n === "ytm-shorts-lockup-view-model") { return [lockup]; }
          return [];
        },
        querySelectorAll: function (sel) { return sel === "a" ? [intent, normal] : []; }
      };
      var store = ls({ shorts: shortsOn ? "true" : "false" });
      var fn = new Function("document", "localStorage", adsSrc + "\nreturn adsBlock;");
      fn(doc, store)();
      return { video: video, adVideo: adVideo, skipBtn: skipBtn, ads: ads, prom: prom, comp: comp,
        paid: paid, reel: reel, lockup: lockup, bigShorts: bigShorts, intent: intent, normal: normal };
    }
    var adOff = runAds(false);
    pass("广告拦截：移除 ad-slot-renderer", adOff.ads[0].removed === 1);
    pass("广告拦截：跳过可跳过广告（currentTime 置为时长并点击跳过）",
      adOff.adVideo.currentTime === 120 && adOff.skipBtn.clicked === 1);
    pass("广告拦截：移除推广卡/伴随广告/付费内容浮层",
      adOff.prom.removed === 1 && adOff.comp.removed === 1 && adOff.paid.style.display === "none");
    pass("广告拦截：隐藏 intent:// 打开 App 链接，保留普通链接",
      adOff.intent.style.display === "none" && adOff.normal.style.display === undefined);
    pass("广告拦截：解除 video 的 disablepictureinpicture（PiP 前提）",
      !!adOff.video.removedAttr && adOff.video.removedAttr.indexOf("disablepictureinpicture") > -1,
      JSON.stringify(adOff.video.removedAttr));

    /* 隐藏 Shorts 是 adsBlock 内的独立开关 */
    var adShortsOff = runAds(false);
    pass("隐藏 Shorts：开关关闭时不移除 Shorts 内容",
      adShortsOff.bigShorts.removed === 0 && adShortsOff.reel.removed === 0 && adShortsOff.lockup.removed === 0);
    var adShortsOn = runAds(true);
    pass("隐藏 Shorts：开关开启时移除 big-shorts/reel-shelf/shorts-lockup",
      adShortsOn.bigShorts.removed === 1 && adShortsOn.reel.removed === 1 && adShortsOn.lockup.removed === 1);
  }

  /* ================= 2. 显示点踩数（Return YouTube Dislike） ================= */
  var locSrc = extractFn("getDislikesInLocale");
  pass("点踩数：getDislikesInLocale 存在", !!locSrc);
  if (locSrc) {
    function runLocale(num, lang) {
      var doc = { documentElement: { lang: lang }, querySelectorAll: function () { return []; } };
      var nav = { language: lang || "en-US" };
      var fn = new Function("document", "navigator", locSrc + "\nreturn getDislikesInLocale;");
      return fn(doc, nav)(num);
    }
    pass("点踩数：三位数原样显示", runLocale(999, "zh-CN") === "999", "got " + runLocale(999, "zh-CN"));
    pass("点踩数：中文紧凑格式（12345 → 1.2万）", runLocale(12345, "zh-CN") === "1.2万",
      "got " + runLocale(12345, "zh-CN"));
    pass("点踩数：百万级紧凑格式（1500000 → 150万）", runLocale(1500000, "zh-CN") === "150万",
      "got " + runLocale(1500000, "zh-CN"));
  }

  var fdisSrc = extractFn("fDislikes");
  pass("点踩数：fDislikes 存在", !!fdisSrc);
  if (fdisSrc) {
    async function runDislikes(url) {
      var fetched = null;
      var fetchStub = function (u) {
        fetched = u;
        return Promise.resolve({ json: function () { return Promise.resolve({ dislikes: 12345 }); } });
      };
      var api = new Function("fetch", "URL", "getDislikesInLocale",
        fdisSrc + "\nreturn { run: fDislikes, get: function () { return dislikes; } };")(
        fetchStub, URL, function () { return "1.2万"; });
      await api.run(url);
      await delay(10);
      return { url: fetched, value: api.get() };
    }
    var dWatch = await runDislikes("https://m.youtube.com/watch?v=abc12345678");
    pass("点踩数：watch 页请求带正确 videoId",
      dWatch.url === "https://returnyoutubedislikeapi.com/votes?videoId=abc12345678", "got " + dWatch.url);
    pass("点踩数：接口返回后写入本地化文本", dWatch.value === "1.2万", "got " + dWatch.value);
    var dShorts = await runDislikes("https://m.youtube.com/shorts/XYZ98765432");
    pass("点踩数：Shorts 页从 pathname 取 videoId",
      dShorts.url === "https://returnyoutubedislikeapi.com/votes?videoId=XYZ98765432", "got " + dShorts.url);
  }

  var mountDisSrc = extractFn("ytproMountWatchDislikes");
  pass("点踩数：ytproMountWatchDislikes 存在", !!mountDisSrc);
  if (mountDisSrc) {
    var likeEl = el();
    var parent = el();
    likeEl.parentNode = parent;
    var newSpan = null;
    var doc = {
      getElementsByClassName: function (n) {
        return n === "slim-video-information-like-count" ? [likeEl] : [];
      },
      getElementById: function () { return null; },
      createElement: function () { newSpan = el(); return newSpan; },
      getElementsByTagName: function () { return []; }
    };
    new Function("document", mountDisSrc + "\nreturn ytproMountWatchDislikes;")(doc)("1.2万");
    pass("点踩数：新链把「1.2万 点踩」插到点赞数后",
      !!newSpan && newSpan.id === "diskl" && newSpan.innerHTML.indexOf("1.2万 点踩") > -1,
      newSpan ? newSpan.innerHTML : "no node");
  }

  /* 2026-11-29 DOM 漂移回退链：mweb 图标类从 yt-spec-button-shape-next__icon 改名为
     ytSpecButtonShapeNextIcon。旧类在前（灰度回滚仍有效），新类回退。 */
  var insertAfterSrc = extractFn("insertAfter");
  if (mountDisSrc && insertAfterSrc) {
    var insertAfterFn = new Function(insertAfterSrc + "\nreturn insertAfter;")();
    function runOldChain(iconClass) {
      var inserted = null;
      var icon = el();
      icon.parentNode = { insertBefore: function (n, r) { inserted = { node: n, ref: r }; return n; } };
      var btn = el(), btnVm = el(), toggle = el();
      btnVm.children = [btn];
      toggle.children = [btnVm];
      toggle.getElementsByClassName = function (n) { return n === iconClass ? [icon] : []; };
      var diskls = [];
      var doc = {
        getElementById: function () { return null; },
        createElement: function () { var s = el(); s.setAttribute("id", "diskl"); diskls.push(s); return s; },
        getElementsByTagName: function (n) { return n === "dislike-button-view-model" ? [{ children: [toggle] }] : []; },
        getElementsByClassName: function () { return []; }
      };
      new Function("document", "insertAfter", mountDisSrc + "\nreturn ytproMountWatchDislikes;")(doc, insertAfterFn)("1.2万");
      return { inserted: inserted, diskl: diskls[0] };
    }
    var oc1 = runOldChain("yt-spec-button-shape-next__icon");
    pass("点踩数：旧链旧图标类仍生效（灰度回滚兼容）",
      !!oc1.inserted && oc1.inserted.node.id === "diskl" && oc1.diskl.innerHTML === "1.2万",
      oc1.inserted ? "ok" : "not inserted");
    var oc2 = runOldChain("ytSpecButtonShapeNextIcon");
    pass("点踩数：旧链新图标类（ytSpecButtonShapeNextIcon，2026-11 实测 DOM）下成功插入",
      !!oc2.inserted && oc2.inserted.node.id === "diskl" && oc2.diskl.innerHTML === "1.2万",
      oc2.inserted ? "ok" : "not inserted");
  }

  /* 标题提取（ytproCurrentTitle）：2026-11-29 新选择器优先 + 旧选择器回退 */
  var curTitleSrc = extractFn("ytproCurrentTitle");
  pass("标题：ytproCurrentTitle 存在", !!curTitleSrc);
  if (curTitleSrc) {
    function runTitle(classes) {
      var doc = { getElementsByClassName: function (n) { return classes[n] ? [classes[n]] : []; } };
      var win = { location: { pathname: "/watch" } };
      var fn = new Function("document", "window", curTitleSrc + "\nreturn ytproCurrentTitle;");
      return fn(doc, win)();
    }
    pass("标题：新 DOM（ytVideoMetadataViewModelTitle）返回标题",
      runTitle({ ytVideoMetadataViewModelTitle: { textContent: "New Title" } }) === "New Title");
    pass("标题：旧 DOM（slim-video-metadata-header）回退有效",
      runTitle({ "slim-video-metadata-header": { textContent: "Old  Title" } }) === "Old Title");
    pass("标题：两者都缺时静默返回空串", runTitle({}) === "");
  }

  /* ================= 3. SponsorBlock（自动跳过赞助片段） ================= */
  var sponSrc = extractFn("checkSponsors");
  /*2026-12-01：checkSponsors 新增类别过滤依赖 ytproSbCatEnabled，测试注入真实实现*/
  var sbCatSrc = extractFn("ytproSbCatEnabled");
  pass("跳过赞助：checkSponsors 存在", !!sponSrc);
  if (sponSrc) {
    async function runSponsor(autoOn, atTime, cats, segs) {
      var fetched = null, skipped = 0, banners = [];
      var player = { currentTime: atTime, duration: 300, ontimeupdate: null };
      var resp = segs || [{ segment: [10, 20] }, { segment: [40, 50] }];
      var fetchStub = function (u) {
        fetched = u;
        return Promise.resolve({ json: function () { return Promise.resolve(resp); } });
      };
      var initial = { autoSpn: autoOn ? "true" : "false" };
      if (cats) { initial["ytpro_sbCats"] = JSON.stringify(cats); }
      var lsApi = ls(initial);
      var sbCatFn = new Function("localStorage", sbCatSrc + "\nreturn ytproSbCatEnabled;")(lsApi);
      var api = new Function("fetch", "URL", "waitForElement", "skipSponsor", "addSkipper", "localStorage", "sTime", "ytproSbCatEnabled",
        sponSrc + "\nreturn { run: checkSponsors, segs: function () { return sTime; } };")(
        fetchStub, URL,
        function () { return Promise.resolve(player); },
        function () { skipped++; },
        function (t) { banners.push(t); },
        lsApi,
        [],
        sbCatFn);
      await api.run("https://m.youtube.com/watch?v=abc12345678");
      if (player.ontimeupdate) { player.ontimeupdate(); }
      return { url: fetched, segs: api.segs(), player: player, skipped: skipped, banners: banners };
    }
    var sOn = await runSponsor(true, 10);
    pass("跳过赞助：请求 sponsor.ajay.app 并解析片段",
      sOn.url === "https://sponsor.ajay.app/api/skipSegments?videoID=abc12345678" && sOn.segs.length === 2,
      "url=" + sOn.url + " segs=" + sOn.segs.length);
    pass("跳过赞助：autoSpn=true 时片头跳到片段终点并提示",
      sOn.player.currentTime === 20 && sOn.banners.length === 1, "t=" + sOn.player.currentTime);
    var sOff = await runSponsor(false, 40);
    pass("跳过赞助：autoSpn=false 时不跳转、不提示",
      sOff.player.currentTime === 40 && sOff.banners.length === 0, "t=" + sOff.player.currentTime);
    /*SB 分类跳过（docs/design/SB分类跳过.md）：API 缺 category 的段按「放行」处理*/
    var sNoCat = await runSponsor(true, 10, { sponsor: false });
    pass("SB 类别：类别配置对缺 category 的段不生效（仍跳）",
      sNoCat.player.currentTime === 20, "t=" + sNoCat.player.currentTime);
    var sCatOff = await runSponsor(true, 10, { sponsor: false },
      [{ segment: [10, 20], category: "sponsor" }, { segment: [40, 50], category: "intro" }]);
    pass("SB 类别：关闭的类别不跳",
      sCatOff.player.currentTime === 10 && sCatOff.banners.length === 0, "t=" + sCatOff.player.currentTime);
    var sCatOn = await runSponsor(true, 10, {},
      [{ segment: [10, 20], category: "sponsor" }, { segment: [40, 50], category: "intro" }]);
    pass("SB 类别：默认（未配置）全部照跳",
      sCatOn.player.currentTime === 20 && sCatOn.banners.length === 1, "t=" + sCatOn.player.currentTime);
  }

  /* ================= 4. 最小化视频（minimize） ================= */
  var minSrc = extractFn("minimize");
  pass("最小化视频：minimize 存在", !!minSrc);
  if (minSrc) {
    function makeMinState() {
      var iframe = el();
      var attrs = {};
      var player = {
        style: {},
        getBoundingClientRect: function () { return { height: 300 }; },
        setAttribute: function (k, v) { attrs[k] = v; },
        getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
        removeAttribute: function (k) { delete attrs[k]; }
      };
      var doc = {
        getElementById: function (id) {
          if (id === "miniIframe") { return iframe; }
          if (id === "player-container-id") { return player; }
          return null;
        },
        createElement: function () { return el(); }
      };
      var win = { screen: { height: 800 }, location: { href: "https://m.youtube.com/watch?v=1" } };
      var gcs = function () { return { top: "12px" }; };
      var fn = new Function("document", "window", "getComputedStyle", "c", minSrc + "\nreturn minimize;");
      return { run: function (yes) { fn(doc, win, gcs, "#000")(yes); }, iframe: iframe, player: player, attrs: attrs };
    }
    var m = makeMinState();
    m.run(true);
    pass("最小化视频：开启时显示小窗并把播放器缩放/置顶",
      m.iframe.style.display === "block" && m.player.style.transform === "scale(0.65)" &&
      m.player.style.zIndex === "9999" && m.player.style.top === (800 - 300 * 2.5) + "px",
      JSON.stringify(m.player.style));
    m.run(false);
    pass("最小化视频：关闭时隐藏小窗并还原播放器",
      m.iframe.style.display === "none" && m.player.style.transform === "scale(1)" &&
      m.player.style.top === "12px" && m.player.style.zIndex === "normal" &&
      !("ogTop" in m.attrs), JSON.stringify(m.player.style) + " attrs=" + JSON.stringify(m.attrs));
  }

  /* ================= 5. 画中画（PIPlayer） ================= */
  var pipSrc = extractFn("PIPlayer");
  pass("画中画：PIPlayer 存在", !!pipSrc);
  if (pipSrc) {
    function runPip(pip, rect) {
      var pipArg = null, playCount = 0, layout = 0, hidden = 0, resized = 0, props = {};
      var v = {
        getBoundingClientRect: function () { return rect; },
        play: function () { playCount++; },
        style: { setProperty: function (k, val) { props[k] = val; } }
      };
      var doc = {
        getElementsByClassName: function () { return [v]; },
        fullscreenElement: null,
        webkitFullscreenElement: null,
        exitFullscreen: function () {}
      };
      var win = { dispatchEvent: function () { resized++; } };
      var api = new Function("document", "window", "Android", "applyPipLayout", "hidePipInjected",
        "pauseAllowed", "isPIP",
        pipSrc + "\nreturn { run: PIPlayer, state: function () { return { pauseAllowed: pauseAllowed, isPIP: isPIP }; } };")(
        doc, win, { pipvid: function (o) { pipArg = o; } },
        function () { layout++; }, function () { hidden++; }, true, false);
      api.run(pip);
      return { pipArg: pipArg, playCount: playCount, layout: layout, hidden: hidden,
        resized: resized, props: props, state: api.state() };
    }
    var pPortrait = runPip(true, { width: 720, height: 1280 });
    pass("画中画：竖屏视频上报 portrait", pPortrait.pipArg === "portrait", "got " + pPortrait.pipArg);
    var pLand = runPip(true, { width: 1280, height: 720 });
    pass("画中画：横屏视频上报 landscape", pLand.pipArg === "landscape", "got " + pLand.pipArg);
    var pEnter = runPip(false, { width: 1280, height: 720 });
    pass("画中画：进入 PiP 时解除暂停拦截、套 PiP 布局并隐藏注入控件",
      pEnter.state.isPIP === true && pEnter.state.pauseAllowed === false &&
      pEnter.playCount === 1 && pEnter.layout === 1 && pEnter.hidden === 1 && pEnter.resized === 1,
      JSON.stringify(pEnter.state));
    pass("画中画：PiP 下强制 object-fit: contain",
      pEnter.props["object-fit"] === "contain", JSON.stringify(pEnter.props));
  }

  /* ================= 6. 手势：全屏左右竖滑调亮度/音量 ================= */
  var gestureSrc = extractIife("media gesture v4");
  pass("手势：亮度/音量竖滑 IIFE 存在", !!gestureSrc);
  if (gestureSrc) {
    function runGesture(opts) {
      var listeners = {};
      var brt = [], vol = [];
      var prevented = 0, stopped = 0, seekResets = 0;
      var body = {
        __ytproMediaGesture: false,
        addEventListener: function (t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
        appendChild: function () {}
      };
      var fsEl = { appendChild: function () {} };
      var doc = {
        body: body,
        fullscreenElement: opts.fs === false ? null : fsEl,
        webkitFullscreenElement: null,
        getElementById: function () { return null; },
        createElement: function () { return el(); }
      };
      var win = { innerWidth: 400, innerHeight: 800 };
      var store = ls({ ytpro_mediaGestures: opts.enabled === false ? "false" : "true" });
      var Android = {
        getBrightness: function () { return 50; },
        getVolume: function () { return 0.5; },
        setBrightness: function (v) { brt.push(v); },
        setVolume: function (v) { vol.push(v); }
      };
      new Function("window", "document", "localStorage", "Android", "holdActive", "isHoldTarget",
        "seekSwipeLocked", "seekSwipeReset", "cancelHold", gestureSrc)(
        win, doc, store, Android, false, function () { return true; }, false,
        function () { seekResets++; }, function () {});
      function fire(type, cx, cy) {
        var ev = {
          touches: [{ clientX: cx, clientY: cy, pageX: cx, pageY: cy, identifier: 1 }],
          preventDefault: function () { prevented++; },
          stopPropagation: function () { stopped++; }
        };
        var l = listeners[type] || [];
        for (var i = 0; i < l.length; i++) { l[i](ev); }
      }
      fire("touchstart", opts.x0, 400);
      fire("touchmove", opts.x1, opts.y1);
      fire("touchend", opts.x1, opts.y1);
      return { brt: brt, vol: vol, prevented: prevented, stopped: stopped, seekResets: seekResets };
    }
    var gBright = runGesture({ x0: 40, x1: 40, y1: 300 });
    pass("手势：左边缘上滑调高亮度（桥接 setBrightness 被调用）",
      gBright.brt.length === 1 && Math.abs(gBright.brt[0] - 0.589) < 0.01,
      JSON.stringify(gBright.brt));
    pass("手势：确认竖滑后阻止原生事件（preventDefault/stopPropagation）",
      gBright.prevented > 0 && gBright.stopped > 0);
    var gVol = runGesture({ x0: 360, x1: 360, y1: 300 });
    pass("手势：右边缘上滑调高音量（桥接 setVolume 被调用）",
      gVol.vol.length === 1 && Math.abs(gVol.vol[0] - 0.589) < 0.01, JSON.stringify(gVol.vol));
    var gMid = runGesture({ x0: 200, x1: 200, y1: 300 });
    pass("手势：中间 20% 区域不接管（留给原生）", gMid.brt.length === 0 && gMid.vol.length === 0);
    var gNoFs = runGesture({ x0: 40, x1: 40, y1: 300, fs: false });
    pass("手势：非全屏不接管", gNoFs.brt.length === 0 && gNoFs.vol.length === 0);
    var gOff = runGesture({ x0: 40, x1: 40, y1: 300, enabled: false });
    pass("手势：开关关闭时不接管", gOff.brt.length === 0 && gOff.vol.length === 0);
    var gHoriz = runGesture({ x0: 40, x1: 140, y1: 395 });
    pass("手势：横向滑动不被竖滑抢占", gHoriz.brt.length === 0 && gHoriz.vol.length === 0);
  }

  /* ================= 7. 强制缩放 / 画面比例 ================= */
  var vpElSrc = extractFn("ytproViewportMetaEl");
  var vpSrc = extractFn("ytproApplyViewport");
  pass("强制缩放：viewport 相关函数存在", !!vpElSrc && !!vpSrc);
  if (vpElSrc && vpSrc) {
    function runMeta(fzoom) {
      var meta = el();
      meta.parentNode = {};
      var doc = { getElementsByName: function () { return [meta]; } };
      var api = new Function("document", "localStorage", "var ytproViewportMeta=null;\n" + vpElSrc + vpSrc +
        "\nreturn { apply: ytproApplyViewport, content: function () { return ytproViewportMeta ? ytproViewportMeta.content : null; } };")(
        doc, ls({ fzoom: fzoom }));
      api.apply();
      return api.content();
    }
    var cOff = runMeta("false");
    pass("强制缩放：关闭时锁死缩放（maximum-scale=1 + user-scalable=no）",
      cOff.indexOf("maximum-scale=1.0") > -1 && cOff.indexOf("user-scalable=no") > -1, "got " + cOff);
    var cOn = runMeta("true");
    pass("强制缩放：开启时不写死 viewport（允许双指缩放）", cOn === "", "got " + cOn);
  }

  var aspectSrc = extractFn("aspectMode");
  var applyAspectSrc = extractFn("applyAspect");
  var cycleSrc = extractFn("cycleAspect");
  pass("画面比例：aspectMode/applyAspect/cycleAspect 存在",
    !!aspectSrc && !!applyAspectSrc && !!cycleSrc);
  if (aspectSrc && applyAspectSrc && cycleSrc) {
    function runCycle(start) {
      var store = ls({ aspectMode: start });
      var v = { style: {} };
      var doc = { getElementsByClassName: function () { return [v]; } };
      var api2 = new Function("localStorage", "document", "updateAspectButton",
        aspectSrc + applyAspectSrc + cycleSrc +
        "\nreturn { cycle: cycleAspect, mode: aspectMode, fit: function () { applyAspect(); return document.__v.style.objectFit; } };");
      doc.__v = v;
      var a = api2(store, doc, function () {});
      var seq = [];
      seq.push(a.mode());
      a.fit(); seq.push(v.style.objectFit);
      a.cycle(); seq.push(a.mode()); seq.push(v.style.objectFit);
      a.cycle(); seq.push(a.mode()); seq.push(v.style.objectFit);
      a.cycle(); seq.push(a.mode()); seq.push(v.style.objectFit);
      return seq;
    }
    var seq = runCycle("fit");
    pass("画面比例：fit → fill → crop → fit 循环并写 object-fit",
      seq[0] === "fit" && seq[1] === "contain" &&
      seq[2] === "fill" && seq[3] === "fill" &&
      seq[4] === "crop" && seq[5] === "cover" &&
      seq[6] === "fit" && seq[7] === "contain",
      JSON.stringify(seq));
  }

  /* ================= 8. 自定义收藏（心动模式） ================= */
  var heartSrc = extractFn("ytProHeart");
  var remHeartSrc = extractFn("remHeart");
  /* 2026-11-29 视觉统一：ytProHeart 重绘走 ytproAbHeartHTML，依赖 YTPRO_AB_INNER /
     ytproAbIcon，桩内一并注入，保持抽取式测试与真实源码一致。 */
  var abInnerSrc = extractVar("YTPRO_AB_INNER");
  var abIconSrc = extractFn("ytproAbIcon");
  var abHeartSrc = extractFn("ytproAbHeartHTML");
  pass("自定义收藏：ytProHeart/remHeart 存在",
    !!heartSrc && !!remHeartSrc && !!abInnerSrc && !!abIconSrc && !!abHeartSrc);
  if (heartSrc && remHeartSrc && abInnerSrc && abIconSrc && abHeartSrc) {
    /* 2026-11-29 作用域修复：ytProHeart 在 if 块外（全局），ytproCurrentTitle 在块内，
       Chrome 79+ 块内函数声明不提升，跨作用域调用会抛 ReferenceError（真机复现：收藏失效）。
       因此 ytProHeart 改为内联读标题，不再引用 ytproCurrentTitle。这里不再注入该函数，
       让测试能真实反映跨作用域问题。titleClass 用于构造「仅某类标题容器」的桩。 */
    function runHeart(store, title, times, titleClass, btnClass) {
      var canvas = {
        style: {},
        getContext: function () { return { drawImage: function () {} }; },
        toDataURL: function () { return "data:image/jpeg;base64,AAA"; }
      };
      var doc = {
        createElement: function () { return canvas; },
        getElementsByClassName: function (n) {
          /* 只返回指定标题容器（其他类返回空，模拟真实 DOM 的单一容器） */
          if (n === "video-stream") { return [{ paused: false }]; }
          if (titleClass) { return n === titleClass ? [{ textContent: title }] : []; }
          return [{ textContent: title }];
        }
      };
      var win = { location: { search: "?v=abc123", pathname: "/watch", href: "https://m.youtube.com/watch?v=abc123" } };
      var fn = new Function("document", "window", "localStorage", "c",
        abInnerSrc + abIconSrc + abHeartSrc + heartSrc + "\nreturn ytProHeart;");
      var btn = { innerHTML: "", className: btnClass || "" };
      for (var i = 0; i < times; i++) { fn(doc, win, store, "#fff")(btn); }
      return btn;
    }
    /* 旧 DOM 桩：slim-video-metadata-header（修复后仍应有效） */
    var hStore = ls({});
    runHeart(hStore, 'T|itle?*<>/:"', 1);
    var saved = null;
    try { saved = JSON.parse(hStore.getItem("hearts") || "{}"); } catch (e) {}
    pass("自定义收藏：收藏后写入 hearts（videoId → 缩略图/标题）",
      !!saved && !!saved.abc123 && saved.abc123.thumb === "data:image/jpeg;base64,AAA" &&
      saved.abc123.title === "Title", saved ? JSON.stringify(saved) : "parse fail");
    runHeart(hStore, "Title", 1);
    var after = JSON.parse(hStore.getItem("hearts") || "{}");
    pass("自定义收藏：再次点击取消收藏（键被删除）", !after.abc123, JSON.stringify(after));

    /* 2026-11-29 新 DOM 桩：标题容器仅存在 ytVideoMetadataViewModelTitle（实测漂移后形态）。
       这条用例在修复前会 FAIL（跨作用域 ReferenceError，hearts 写不进去）。 */
    var hStore2 = ls({});
    var h2Err = null;
    try { runHeart(hStore2, 'T|itle?*<>/:"', 1, "ytVideoMetadataViewModelTitle"); } catch (e) { h2Err = e && e.message; }
    var saved2 = null;
    try { saved2 = JSON.parse(hStore2.getItem("hearts") || "{}"); } catch (e) {}
    pass("自定义收藏：新 DOM（仅 ytVideoMetadataViewModelTitle）下写入净化标题",
      h2Err === null && !!saved2 && !!saved2.abc123 && saved2.abc123.title === "Title",
      (h2Err ? h2Err + " | " : "") + (saved2 ? JSON.stringify(saved2) : "parse fail"));

    /* 旧 DOM 桩（灰度回滚）：仅 slim-video-metadata-header 时也应写入 */
    var hStore3 = ls({});
    var h3Err = null;
    try { runHeart(hStore3, "Old DOM Title", 1, "slim-video-metadata-header"); } catch (e) { h3Err = e && e.message; }
    var saved3 = null;
    try { saved3 = JSON.parse(hStore3.getItem("hearts") || "{}"); } catch (e) {}
    pass("自定义收藏：旧 DOM（仅 slim-video-metadata-header）下仍写入标题",
      h3Err === null && !!saved3 && saved3.abc123.title === "Old DOM Title",
      (h3Err ? h3Err + " | " : "") + (saved3 ? JSON.stringify(saved3) : "parse fail"));

    var removed = 0;
    var node = { parentElement: { parentElement: { remove: function () { removed++; } } } };
    var rStore = ls({ hearts: JSON.stringify({ abc123: { title: "t" }, keep: { title: "k" } }) });
    new Function("localStorage", remHeartSrc + "\nreturn remHeart;")(rStore)(node, "abc123");
    var afterRem = JSON.parse(rStore.getItem("hearts"));
    pass("自定义收藏：从收藏列表移除单项且保留其他项",
      removed === 1 && !afterRem.abc123 && !!afterRem.keep, JSON.stringify(afterRem));

    /* 2026-11-29 视觉统一回归：新样式按钮（ytpro-ab-btn 类）点击后走统一
       stroke 模板（currentColor + 标签区分状态）；旧目标（无该类，如 Shorts）
       仍走原 fill 模板。 */
    var hStore4 = ls({});
    var btn4 = runHeart(hStore4, "Title", 1, null, "ytpro-ab-btn");
    pass("自定义收藏：新样式按钮点击后渲染统一 stroke 模板 + 已收藏",
      btn4.innerHTML.indexOf('stroke="currentColor"') > -1 &&
      btn4.innerHTML.indexOf(">已收藏<") > -1 &&
      btn4.innerHTML.indexOf("margin-left") < 0,
      btn4.innerHTML.slice(0, 120));
    var btn5 = runHeart(hStore4, "Title", 1, null, "ytpro-ab-btn");
    pass("自定义收藏：新样式按钮再次点击取消（标签回到收藏，模板不变）",
      btn5.innerHTML.indexOf('stroke="currentColor"') > -1 &&
      btn5.innerHTML.indexOf(">收藏<") > -1 &&
      btn5.innerHTML.indexOf("已收藏") < 0,
      btn5.innerHTML.slice(0, 120));
    var btn6 = runHeart(ls({}), "Title", 1, null, "");
    pass("自定义收藏：旧目标（无新类）仍走原 fill 模板 + margin-left 标签",
      btn6.innerHTML.indexOf('fill="#fff"') > -1 &&
      btn6.innerHTML.indexOf("margin-left:8px") > -1,
      btn6.innerHTML.slice(0, 120));
  }

  /* ============ 8b. isPlaying 状态上报（现代 WebView HOME→PiP 修复） ============ */
  var reportSrc = extractFn("ytproReportPlayingInstall");
  pass("isPlaying 上报：ytproReportPlayingInstall 存在", !!reportSrc);
  if (reportSrc) {
    /* 2026-11-29 真机复测：仅靠 play/pause 事件不可靠（自动播放的 play 早于安装，
       之后持续播放不再触发；mediaSession.playbackState 恒 none），故保留事件监听并
       增加 500ms 轮询兜底，直接读 video-stream 的 paused。这里为轮询注入桩
       setInterval + 可控的 getElementsByClassName。 */
    function runReport(times, pollVideos) {
      var calls = [];
      var android = { reportPlaying: function (v) { calls.push(v); } };
      var listeners = {};
      var captureFlags = {};
      var timers = [];
      var doc = {
        addEventListener: function (type, fn, capture) {
          (listeners[type] = listeners[type] || []).push(fn);
          captureFlags[type] = capture;
        },
        getElementsByClassName: function (n) {
          return (n === "video-stream" && pollVideos) ? pollVideos : [];
        }
      };
      var sandbox = {
        document: doc,
        Android: android,
        setInterval: function (fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; }
      };
      var fn = new Function("document", "Android", "setInterval", reportSrc + "\nreturn ytproReportPlayingInstall;")
        .call(sandbox, doc, android, sandbox.setInterval);
      for (var i = 0; i < (times || 1); i++) { fn(); }
      return { calls: calls, listeners: listeners, captureFlags: captureFlags, android: android, timers: timers };
    }
    var ri = runReport();
    pass("isPlaying 上报：play/pause 走 document 捕获监听",
      ri.listeners.play && ri.listeners.play.length === 1 && ri.listeners.pause && ri.listeners.pause.length === 1 &&
      ri.captureFlags.play === true && ri.captureFlags.pause === true,
      JSON.stringify({ play: ri.listeners.play ? ri.listeners.play.length : 0, pause: ri.listeners.pause ? ri.listeners.pause.length : 0 }));
    pass("isPlaying 上报：挂了轮询兜底（500ms，读 video.paused）",
      ri.timers.length === 1 && ri.timers[0].ms === 500,
      JSON.stringify(ri.timers.map(function (t) { return t.ms; })));
    if (ri.listeners.play && ri.listeners.pause) {
      ri.listeners.play[0]({ target: { className: "video-stream html5-main-video" } });
      ri.listeners.pause[0]({ target: { className: "video-stream" } });
      ri.listeners.play[0]({ target: { className: "ytm-video" } });
      ri.listeners.play[0]({ target: {} });
      ri.listeners.play[0]({ target: { className: { toString: function () { return "video-stream"; } } } });
      pass("isPlaying 上报：video-stream 播/停上报，杂散 video 被过滤",
        JSON.stringify(ri.calls) === "[true,false,true]",
        "got " + JSON.stringify(ri.calls));
    }
    var ri2 = runReport(2);
    pass("isPlaying 上报：重复安装判重（不重复挂监听/轮询）",
      ri2.listeners.play.length === 1 && ri2.listeners.pause.length === 1 && ri2.timers.length === 1,
      "got " + ri2.listeners.play.length + "/" + ri2.listeners.pause.length + "/" + ri2.timers.length);
    /* 轮询兜底：视频在播（paused=false）时自动播放后无 play 事件也能上报 true；
       播放中持续轮询不重复上报（last 去重）。 */
    var rp = runReport(1, [{ paused: false }]);
    if (rp.timers.length === 1) {
      rp.timers[0].fn();
      rp.timers[0].fn();
      rp.timers[0].fn();
      pass("isPlaying 上报：轮询读到 paused=false 上报 true 且不重复上报",
        JSON.stringify(rp.calls) === "[true]", "got " + JSON.stringify(rp.calls));
    }
    /* 暂停 → 轮询上报 false；页面无 video-stream（已离开播放页）时不乱报 */
    var rp2 = runReport(1, [{ paused: true }]);
    if (rp2.timers.length === 1) {
      rp2.timers[0].fn();
      pass("isPlaying 上报：轮询读到 paused=true 上报 false",
        JSON.stringify(rp2.calls) === "[false]", "got " + JSON.stringify(rp2.calls));
    }
    var rp3 = runReport(1, []);
    if (rp3.timers.length === 1) {
      rp3.timers[0].fn();
      pass("isPlaying 上报：无 video-stream 时轮询不上报", rp3.calls.length === 0, JSON.stringify(rp3.calls));
    }
    /* 事件与轮询混合：事件先报 true，轮询再读同一状态不重复上报 */
    var rp4 = runReport(1, [{ paused: false }]);
    if (rp4.listeners.play && rp4.timers.length === 1) {
      rp4.listeners.play[0]({ target: { className: "video-stream" } });
      rp4.timers[0].fn();
      pass("isPlaying 上报：事件与轮询同一状态只上报一次",
        JSON.stringify(rp4.calls) === "[true]", "got " + JSON.stringify(rp4.calls));
    }
    /* 桥缺失（旧 APK / 未注入环境）时静默：Android 对象无 reportPlaying，
       监听器触发与轮询都应被内部 try/catch 吞掉，不抛错 */
    var nbListeners = {};
    var nbTimers = [];
    var noBridgeDoc = {
      addEventListener: function (type, fn) { (nbListeners[type] = nbListeners[type] || []).push(fn); },
      getElementsByClassName: function () { return [{ paused: false }]; }
    };
    var noBridgeErr = null;
    try {
      var nbInstall = new Function("document", "Android", "setInterval", reportSrc + "\nreturn ytproReportPlayingInstall;")
        .call({ document: noBridgeDoc, Android: {}, setInterval: function (f) { nbTimers.push(f); } },
               noBridgeDoc, {}, function (f) { nbTimers.push(f); });
      nbInstall();
      nbListeners.play[0]({ target: { className: "video-stream" } });
      nbListeners.pause[0]({ target: { className: "video-stream" } });
      nbTimers.forEach(function (f) { f(); });
    } catch (e) { noBridgeErr = e && e.message; }
    pass("isPlaying 上报：Android.reportPlaying 缺失时静默不抛错", noBridgeErr === null, noBridgeErr || "ok");
  }

  /* ================= 9. 编解码器管理 ================= */
  var codecSrc = extractFn("makeModifiedTypeChecker");
  pass("编解码器：makeModifiedTypeChecker 存在", !!codecSrc);
  if (codecSrc) {
    function check(store, type) {
      var orig = function () { return "probably"; };
      var fn = new Function("localStorage", codecSrc + "\nreturn makeModifiedTypeChecker;")(ls(store))(orig);
      return fn(type);
    }
    pass("编解码器：默认放行（H264/VP9/AV1）",
      check({}, 'video/mp4; codecs="avc1.42E01E"') === "probably" &&
      check({}, "video/webm; codecs=vp9") === "probably" &&
      check({}, "video/mp4; codecs=av01.0.05M.08") === "probably");
    pass("编解码器：VP9=false 屏蔽 vp9/vp09",
      check({ VP9: "false" }, "video/webm; codecs=vp9") === "" &&
      check({ VP9: "false" }, "video/mp4; codecs=vp09.00.10.08") === "");
    pass("编解码器：VP8=false 屏蔽 vp8", check({ VP8: "false" }, "video/webm; codecs=vp8") === "");
    pass("编解码器：H264=false 屏蔽 avc", check({ H264: "false" }, 'video/mp4; codecs="avc1"') === "");
    /*2026-12-01 修正：AV1 与其他编码一致，仅 'false' 时屏蔽（原实现反向）。*/
    pass("编解码器：AV1=true 放行 av01", check({ AV1: "true" }, "video/mp4; codecs=av01.0.05M.08") === "probably");
    pass("编解码器：AV1=false 屏蔽 av01", check({ AV1: "false" }, "video/mp4; codecs=av01.0.05M.08") === "");
    pass("编解码器：Opus/Mp4a 开关生效",
      check({ Opus: "false" }, "audio/webm; codecs=opus") === "" &&
      check({ Mp4a: "false" }, "audio/mp4; codecs=mp4a.40.2") === "");
    pass("编解码器：block_60fps 屏蔽高帧率、保留 30fps",
      check({ block_60fps: "true" }, "video/webm; codecs=vp9; framerate=60") === "" &&
      check({ block_60fps: "true" }, "video/webm; codecs=vp9; framerate=30") === "probably");
  }

  /* ================= 10. 下载入口（含 Shorts） ================= */
  var bindSrc = extractFn("ytproBindBuiltinDownload");
  pass("下载器：ytproBindBuiltinDownload 存在", !!bindSrc);
  if (bindSrc) {
    function runBind(press) {
      var entry = el();
      var timers = [];
      var win = { location: { hash: "" } };
      var ev = {
        prevented: 0, stopped: 0,
        preventDefault: function () { this.prevented++; },
        stopImmediatePropagation: function () { this.stopped++; }
      };
      var api = new Function("window", "setTimeout", "clearTimeout",
        bindSrc + "\nreturn { bind: ytproBindBuiltinDownload };")(
        win,
        function (fn, ms) { timers.push({ fn: fn, ms: ms, cleared: false }); return timers.length; },
        function (id) { if (timers[id - 1]) { timers[id - 1].cleared = true; } });
      api.bind(entry);
      entry.fire("touchstart", {});
      var longPressMs = timers.length ? timers[0].ms : -1;
      if (press === "long") {
        if (timers[0]) { timers[0].fn(); }
      } else if (press === "short") {
        entry.fire("touchend", {});
      }
      entry.fire("click", ev);
      return { hash: win.location.hash, longPressMs: longPressMs, ev: ev,
        cleared: !!(timers[0] && timers[0].cleared) };
    }
    var bLong = runBind("long");
    pass("下载器：长按 500ms 打开内置面板并吞掉随后的点击",
      bLong.longPressMs === 500 && bLong.hash === "download" &&
      bLong.ev.prevented === 1 && bLong.ev.stopped === 1,
      JSON.stringify(bLong));
    var bShort = runBind("short");
    pass("下载器：短按不打开内置面板、不拦截点击",
      bShort.hash === "" && bShort.cleared === true && bShort.ev.prevented === 0,
      JSON.stringify(bShort));

    var ctxEntry = el();
    var ctxWin = { location: { hash: "" } };
    var ctxApi = new Function("window", "setTimeout", "clearTimeout",
      bindSrc + "\nreturn ytproBindBuiltinDownload;")(ctxWin, function () { return 1; }, function () {});
    ctxApi(ctxEntry);
    var ctxEv = { prevented: 0, preventDefault: function () { this.prevented++; } };
    ctxEntry.fire("contextmenu", ctxEv);
    pass("下载器：桌面右键打开内置面板",
      ctxWin.location.hash === "download" && ctxEv.prevented === 1);
  }

  /* Shorts 下载按钮与普通下载按钮走同一条交接链（静态接线检查） */
  var ysIdx = src.indexOf('ysDown.addEventListener("click"');
  var ysSnippet = ysIdx > -1 ? src.slice(ysIdx, ysIdx + 400) : "";
  pass("短视频下载器：Shorts 下载按钮接到 ytproSendToDownloader",
    ysIdx > -1 && ysSnippet.indexOf("ytproSendToDownloader") > -1 &&
    src.indexOf("ytproBindBuiltinDownload(ysDown)") > -1);

  /* ================= 11. Shorts 收藏/下载挂载 ================= */
  var hostSrc = extractFn("ytproShortsActionBarHost");
  var mountBarSrc = extractFn("ytproMountShortsBar");
  pass("Shorts 操作栏：宿主探测与挂载函数存在", !!hostSrc && !!mountBarSrc);
  if (hostSrc && mountBarSrc) {
    function runMount(host, isNew) {
      var doc = {
        getElementsByClassName: function (n) {
          if (isNew && n === "ytwReelActionBarViewModelHost") { return [host]; }
          if (!isNew && n === "reel-player-overlay-actions") { return [host]; }
          return [];
        }
      };
      var ys = el(), ysDown = el(), ysHeart = el();
      var api = new Function("document", hostSrc + mountBarSrc +
        "\nreturn { host: ytproShortsActionBarHost, mount: ytproMountShortsBar };");
      var a = api(doc);
      var h = a.host();
      a.mount(ys, ysDown, ysHeart);
      return { isNew: h ? h.isNew : null, inserted: !!host.inserted, ys: ys };
    }
    var newHost = { children: [el()], insertBefore: function (n, ref) { this.inserted = { node: n, ref: ref }; } };
    var rNew = runMount(newHost, true);
    pass("Shorts 操作栏：新版宿主按 收藏/下载 顺序插入最前",
      rNew.isNew === true && rNew.inserted && newHost.inserted.ref === newHost.children[0] &&
      rNew.ys.children.length === 2 && rNew.ys.children[0].__isHeart === undefined,
      JSON.stringify({ isNew: rNew.isNew, order: rNew.ys.children.length }));
    var oldHost = { children: [el(), el(), el()], insertBefore: function (n, ref) { this.inserted = { node: n, ref: ref }; } };
    var rOld = runMount(oldHost, false);
    pass("Shorts 操作栏：旧版宿主回退并保留 下载/收藏 顺序",
      rOld.isNew === false && rOld.inserted && oldHost.inserted.ref === oldHost.children[1]);
  }

  /* ================= 12. 后台音频播放（bgplay.js） ================= */
  var bgCalls = [];
  var bgVideo = { currentTime: 42.5, duration: 300 };
  var sandbox = {
    console: console,
    navigator: {},
    window: { location: { href: "https://m.youtube.com/watch?v=abc" } },
    document: {
      getElementsByClassName: function () { return [bgVideo]; },
      createElement: function () {
        return {
          style: {},
          getContext: function () { return { drawImage: function () {} }; },
          toDataURL: function () { return "data:image/png;base64,QUJD"; }
        };
      }
    },
    setTimeout: function (fn) { return setTimeout(fn, 0); },
    pauseAllowed: true,
    PIPause: false,
    Android: {
      bgStart: function () { bgCalls.push(["start"].concat([].slice.call(arguments))); },
      bgUpdate: function () { bgCalls.push(["update"].concat([].slice.call(arguments))); },
      bgPlay: function () { bgCalls.push(["play"].concat([].slice.call(arguments))); },
      bgPause: function () { bgCalls.push(["pause"].concat([].slice.call(arguments))); },
      bgStop: function () { bgCalls.push(["stop"]); }
    }
  };
  sandbox.window.setTimeout = sandbox.setTimeout;
  sandbox.Image = function () {
    var self = this;
    this.crossOrigin = "";
    Object.defineProperty(this, "src", {
      set: function () { setTimeout(function () { if (self.onload) { self.onload(); } }, 0); },
      configurable: true
    });
  };
  try {
    vm.runInNewContext(fs.readFileSync(path.join(root, "scripts", "bgplay.js"), "utf8"), sandbox, { filename: "bgplay.js" });
    sandbox.navigator.mediaSession.metadata = { title: "T", artist: "A", artwork: [{ src: "https://x/y.png" }] };
    await delay(250);
    var startCall = bgCalls.filter(function (c) { return c[0] === "start"; })[0];
    pass("后台音频：首次 metadata 触发 bgStart（标题/艺人/时长/封面）",
      !!startCall && startCall[2] === "T" && startCall[3] === "A" && startCall[4] === 300000,
      JSON.stringify(startCall));
    bgCalls.length = 0;
    sandbox.navigator.mediaSession.playbackState = "playing";
    await delay(120);
    var playCall = bgCalls.filter(function (c) { return c[0] === "play"; })[0];
    pass("后台音频：playing 状态把当前进度上报原生", !!playCall && playCall[1] === 42500,
      JSON.stringify(playCall));
    bgCalls.length = 0;
    sandbox.navigator.mediaSession.playbackState = "paused";
    await delay(120);
    pass("后台音频：暂停且在允许暂停时上报 bgPause",
      bgCalls.some(function (c) { return c[0] === "pause" && c[1] === 42500; }), JSON.stringify(bgCalls));
    bgCalls.length = 0;
    sandbox.pauseAllowed = false;
    sandbox.navigator.mediaSession.playbackState = "paused";
    await delay(120);
    pass("后台音频：PiP/内部暂停时不把暂停透传给通知栏",
      !bgCalls.some(function (c) { return c[0] === "pause"; }), JSON.stringify(bgCalls));
    bgCalls.length = 0;
    sandbox.navigator.mediaSession.metadata = { title: "T2", artist: "A2", artwork: [] };
    await delay(250);
    pass("后台音频：服务运行中再次更新走 bgUpdate（不重复 bgStart）",
      bgCalls.some(function (c) { return c[0] === "update"; }) &&
      !bgCalls.some(function (c) { return c[0] === "start"; }), JSON.stringify(bgCalls));
  } catch (e) {
    pass("后台音频：bgplay.js 可在桩环境加载", false, String(e && e.message));
  }

  /* ================= 13. 性能节流（issue #155：MutationObserver） ================= */
  var flushSrc = extractFn("ytproObserverFlush");
  var runSrc = extractFn("ytproObserverRun");
  pass("性能节流：ytproObserverFlush/ytproObserverRun 存在", !!flushSrc && !!runSrc);
  if (flushSrc) {
    function runFlush(pending) {
      var raf = 0, ran = 0;
      var api = new Function("ytproObserverPending", "ytproObserverTimer",
        "requestAnimationFrame", "ytproObserverRun",
        flushSrc +
        "\nreturn { flush: ytproObserverFlush, pending: function () { return ytproObserverPending; }, timer: function () { return ytproObserverTimer; } };")(
        pending, "TIMER", function (cb) { raf++; cb(); }, function () { ran++; });
      api.flush();
      return { raf: raf, ran: ran, pending: api.pending(), timer: api.timer() };
    }
    var f1 = runFlush(true);
    pass("性能节流：有待执行变化时用 rAF 执行一次并清空挂起标记",
      f1.raf === 1 && f1.ran === 1 && f1.pending === false && f1.timer === null, JSON.stringify(f1));
    var f2 = runFlush(false);
    pass("性能节流：无挂起变化时不做无效执行",
      f2.raf === 0 && f2.ran === 0 && f2.timer === null, JSON.stringify(f2));
  }
  var observerCb = src.match(/const observer = new MutationObserver\(function\(\)\{([\s\S]*?)\n\}\);/);
  pass("性能节流：观察器回调只在未挂起时排一个 200ms 定时器（不重置计时器）",
    !!observerCb && observerCb[1].indexOf("if(!ytproObserverPending)") > -1 &&
    observerCb[1].indexOf("setTimeout(ytproObserverFlush, 200)") > -1);
  pass("性能节流：节流后的回调仍包含广告/比例/设置入口等原有工作",
    !!runSrc && ["adsBlock()", "applyAspect()", "addSettingsTab()", "injectSpeedControls()"]
      .every(function (n) { return runSrc.indexOf(n) > -1; }));

  /* ================= 14. 依赖与包体积 ================= */
  var gradle = fs.readFileSync(path.join(root, "app", "build.gradle"), "utf8");
  var runtimeDeps = gradle.match(/^\s*implementation\s+'[^']+'/gm) || [];
  pass("依赖：运行时依赖仅 androidx.webkit（保持精简）",
    runtimeDeps.length === 1 && runtimeDeps[0].indexOf("androidx.webkit:webkit") > -1,
    JSON.stringify(runtimeDeps));
  pass("兼容性：minSdk 仍为 21", /minSdkVersion\s+21/.test(gradle));

  var apkPath = path.join(root, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
  var scriptBytes = fs.statSync(path.join(root, "scripts", "script.js")).size;
  if (fs.existsSync(apkPath)) {
    var apkBytes = fs.statSync(apkPath).size;
    gap("APK 体积「<50KB」：实测 debug APK " + apkBytes + " B（≈" +
      Math.round(apkBytes / 1024) + " KB），注入脚本 script.js " + scriptBytes +
      " B（≈" + Math.round(scriptBytes / 1024) + " KB）——该说法不成立（构建产物为本地现状，release 未构建）");
  } else {
    gap("APK 体积：未找到已构建 APK，无法实测（待构建后核实）");
  }

  /* ================= 15. README 声称但本地源码缺失的功能 ================= */
  var aiHits = (src.match(/摘要|summar|gemini|openai|chatgpt|prompt/gi) || []);
  if (!aiHits.length) {
    gap("视频摘要和定制提示：scripts/ 与本地源码无任何 AI/摘要/提示词实现（关键字 0 命中）");
  } else {
    pass("视频摘要和定制提示：找到相关实现关键字", true, aiHits.slice(0, 5).join(","));
  }
  var thumbHits = (src.match(/maxresdefault|hqdefault|Android\.downvid\([^)]*thumb|downThumb/gi) || []);
  if (!thumbHits.length) {
    gap("缩略图下载器：本地 JS 没有缩略图下载实现（README 有该特性；内置下载面板来自远端 npm/ytpro，离线无法核实）");
  } else {
    pass("缩略图下载器：本地存在下载实现", true, thumbHits.slice(0, 5).join(","));
  }
  var capHits = (src.match(/captionTracks|timedtext|\.vtt|\.srt|downloadCaptions/gi) || []);
  if (!capHits.length) {
    gap("字幕下载器：本地 JS 没有字幕下载实现（README 有该特性；内置下载面板来自远端 npm/ytpro，离线无法核实）");
  } else {
    pass("字幕下载器：本地存在下载实现", true, capHits.slice(0, 5).join(","));
  }

  /* ================= 汇总 ================= */
  var passCount = 0, failCount = 0, gapCount = 0;
  results.forEach(function (r) {
    if (r.state === "PASS") { passCount++; console.log("PASS  " + r.name + (r.detail ? "  [" + r.detail + "]" : "")); }
    else if (r.state === "FAIL") { failCount++; console.log("FAIL  " + r.name + (r.detail ? "  [" + r.detail + "]" : "")); }
    else { gapCount++; console.log("GAP   " + r.name + (r.detail ? "  [" + r.detail + "]" : "")); }
  });
  console.log("");
  console.log("汇总：" + passCount + " PASS / " + failCount + " FAIL / " + gapCount + " GAP");
  if (failCount) { process.exit(1); }
})();
