/* YTPro 网络/合同冒烟测试（不随包发布）。
   从 scripts/script.js 抽取真实代码块，用桩替代 DOM/桥，验证：
     - fetch 广告拦截返回合法 Response（可 response.json()）
     - fetch 改写 JSON 后 content-length 用字节数
     - XHR 冻结回放只派发一次事件，且按 responseType 返回正确类型
     - AV1 开关方向
     - navigation / Shorts 作用域 / FAB host / 非全屏上报 的静态保护
   运行：node scripts/test/network-contract.test.js */
var fs = require("fs");
/*源文件是 CRLF，统一成 LF 以便用 \n 作为切片标记。*/
var src = fs.readFileSync(__dirname + "/../script.js", "utf8").replace(/\r\n/g, "\n");

var failures = [];
function check(name, cond) {
  console.log((cond ? "PASS " : "FAIL ") + name);
  if (!cond) { failures.push(name); }
}
function finish() {
  console.log(failures.length ? "\n" + failures.length + " FAILED" : "\nALL PASS");
  process.exit(failures.length ? 1 : 0);
}

function sliceBetween(startMarker, endMarker, inclusive) {
  var s = src.indexOf(startMarker);
  if (s < 0) { throw new Error("start not found: " + startMarker); }
  var e = src.indexOf(endMarker, s);
  if (e < 0) { throw new Error("end not found: " + endMarker); }
  return src.slice(s, inclusive ? e + endMarker.length : e);
}

/* =============== 1. AV1 / 编解码器开关方向 =============== */
function testCodecs() {
  var block = sliceBetween(
    "function makeModifiedTypeChecker(origChecker) {",
    "return origChecker(type);\n};\n}",
    true
  );
  var store = {};
  /*同时支持 getItem/setItem 与括号访问（codec 检查器用 localStorage['AV1']）。*/
  var localStorage = {
    getItem: function (k) { return (k in this) ? this[k] : null; },
    setItem: function (k, v) { this[k] = String(v); },
    removeItem: function (k) { delete this[k]; }
  };
  var orig = function (t) { return "maybe"; };
  eval(block);
  var checker = makeModifiedTypeChecker(orig);

  store["AV1"] = "true";
  localStorage["AV1"] = "true";
  check("AV1=true 时不该禁用 av01", checker("av01.1.01M.08") === "maybe");
  store["AV1"] = "false";
  localStorage["AV1"] = "false";
  check("AV1=false 时禁用 av01", checker("av01.1.01M.08") === "");
  check("AV1=false 时禁用 av99", checker("av99.1.01M.08") === "");
  delete store["AV1"];
  delete localStorage["AV1"];
  check("AV1 未设置时不禁用", checker("av01.1.01M.08") === "maybe");

  store["H264"] = "false";
  localStorage["H264"] = "false";
  check("H264=false 仍禁用 avc", checker("avc1.42E01E") === "");
  delete store["H264"];
  delete localStorage["H264"];
  check("H264 未设置时不禁用 avc", checker("avc1.42E01E") === "maybe");
}

/* =============== 2. fetch 广告拦截与 content-length =============== */
async function testFetch() {
  var block = sliceBetween("const _origFetch = window.fetch;", "})();", false);
  var passedThrough = 0;
  var window = {
    fetch: function () {
      passedThrough++;
      return Promise.resolve(new Response(JSON.stringify({ ok: true, title: "中文标题", adSlots: [{ x: 1 }] }), {
        status: 200,
        statusText: "OK",
        headers: { "content-type": "application/json" }
      }));
    }
  };
  eval(block);
  var patched = window.fetch;

  /* 2a. 广告 URL：必须返回 Response，且 json() 得到空对象 */
  var adRes = await patched("https://googleads.g.doubleclick.net/pagead/ads");
  check("fetch ad: 返回 Response 实例", adRes instanceof Response);
  var adJson = await adRes.json();
  check("fetch ad: json() 不抛错且为空对象", adJson && Object.keys(adJson).length === 0);

  /* 2b. youtubei：剥离广告字段，content-length 为 UTF-8 字节数 */
  var res = await patched("https://www.youtube.com/youtubei/v1/player?key=x");
  var data = await res.json();
  check("fetch youtubei: 剥离 adSlots", data.adSlots === undefined);
  check("fetch youtubei: 保留业务字段", data.ok === true);
  var body = JSON.stringify(data);
  check("fetch youtubei: 中文 body 字节数 != 字符数（测试有效性）",
    Buffer.byteLength(body, "utf8") !== body.length);
  var declared = parseInt(res.headers.get("content-length"), 10);
  check("fetch youtubei: content-length 为字节数", declared === Buffer.byteLength(body, "utf8"));

  /* 2c. 非拦截 URL：原样透传 */
  var before = passedThrough;
  var pass = await patched("https://www.youtube.com/youtubei/v1/browse?x=1");
  check("fetch 透传: 调用原始 fetch", passedThrough === before + 1);
  check("fetch 透传: 返回原始 Response", (await pass.json()).ok === true);
}

/* =============== 3. XHR 冻结回放 =============== */
function testXHR() {
  var block = sliceBetween(
    "const XHR = window.XMLHttpRequest;",
    "return origSend.apply(this, arguments);\n};",
    true
  );

  function FakeXHR() {
    this._listeners = {};
    this.responseType = "";
    this.onreadystatechange = null;
    this.onload = null;
    this.onloadend = null;
    this.readyState = 0;
    this.status = 0;
    this.statusText = "";
    this.responseText = "";
    this.response = "";
  }
  FakeXHR.prototype.open = function () {};
  FakeXHR.prototype.send = function () {};
  FakeXHR.prototype.addEventListener = function (ev, fn) {
    if (!this._listeners[ev]) { this._listeners[ev] = []; }
    this._listeners[ev].push(fn);
  };
  FakeXHR.prototype.dispatchEvent = function (ev) {
    var prop = "on" + ev.type;
    if (typeof this[prop] === "function") { this[prop].call(this, ev); }
    (this._listeners[ev.type] || []).forEach(function (fn) { fn.call(this, ev); }, this);
    return true;
  };

  var store = { freezeHome: "true" };
  var localStorage = {
    getItem: function (k) { return (k in store) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  };
  function ytproFetchBodyText(b) { return String(b); }
  function ytproIsHomeBrowse() { return true; }
  function ytproLoadHomeSnapshot() { return JSON.stringify({ title: "中文标题", n: 1 }); }
  function ytproSaveHomeSnapshot() {}
  function ytproFreezeDbg() {}
  var window = { XMLHttpRequest: FakeXHR };
  eval(block);

  /* 3a. arraybuffer：只派发一次，response 为 ArrayBuffer */
  var x = new FakeXHR();
  x.responseType = "arraybuffer";
  var onload = 0, onrs = 0, onle = 0;
  x.onload = function () { onload++; };
  x.onreadystatechange = function () { onrs++; };
  x.onloadend = function () { onle++; };
  x.open("POST", "https://www.youtube.com/youtubei/v1/browse?x=1");
  x.send("{\"x\":1}");
  check("xhr replay: onload 只触发一次", onload === 1);
  check("xhr replay: onreadystatechange 只触发一次", onrs === 1);
  check("xhr replay: onloadend 只触发一次", onle === 1);
  check("xhr replay: arraybuffer 返回 ArrayBuffer", x.response instanceof ArrayBuffer);
  check("xhr replay: status=200", x.status === 200);

  /* 3b. json：response 为对象 */
  var j = new FakeXHR();
  j.responseType = "json";
  j.open("POST", "https://www.youtube.com/youtubei/v1/browse?x=1");
  j.send("{\"x\":1}");
  check("xhr replay: json 返回对象", j.response && j.response.title === "中文标题");

  /* 3c. text（默认）：response 为字符串 */
  var t = new FakeXHR();
  t.open("POST", "https://www.youtube.com/youtubei/v1/browse?x=1");
  t.send("{\"x\":1}");
  check("xhr replay: 默认返回字符串", typeof t.response === "string" && t.response.indexOf("中文标题") > -1);

  /* 3d. addEventListener 通道也只触发一次 */
  var a = new FakeXHR();
  a.responseType = "text";
  var aCount = 0;
  a.addEventListener("load", function () { aCount++; });
  a.open("POST", "https://www.youtube.com/youtubei/v1/browse?x=1");
  a.send("");
  check("xhr replay: addEventListener(load) 只触发一次", aCount === 1);

  /* 3e. 广告 URL：直接 return，不派发事件 */
  var ad = new FakeXHR();
  var adEvents = 0;
  ad.onload = function () { adEvents++; };
  ad.open("GET", "https://googleads.g.doubleclick.net/pagead/ads");
  ad.send("");
  check("xhr ad: 不派发 load", adEvents === 0);
}

/* =============== 4. 静态保护：navigation / Shorts / FAB / 非全屏 =============== */
function testStatic() {
  check("navigation 主页面有能力检测",
    /if\s*\(\s*window\.navigation\s*&&\s*typeof\s+window\.navigation\.addEventListener/.test(src));
  check("navigation iframe 有能力检测",
    /if\s*\(\s*iwindow\.navigation\s*&&\s*typeof\s+iwindow\.navigation\.addEventListener/.test(src));

  var defIdx = src.indexOf("function ytproSendToDownloader");
  var pkcIdx = src.indexOf("async function pkc()");
  var shortsUseIdx = src.indexOf("ytproBindBuiltinDownload(ysDown)");
  var watchUseIdx = src.indexOf("ytproBindBuiltinDownload(ytproDownVidElem)");
  check("Shorts 下载助手定义在 pkc 内", defIdx > pkcIdx && defIdx > 0);
  check("Shorts 下载助手定义早于 Shorts 使用", defIdx > 0 && defIdx < shortsUseIdx);
  check("watch 下载助手调用仍存在", watchUseIdx > defIdx);

  var injectIdx = src.indexOf("injectMoreVidButton();");
  var rereadIdx = src.indexOf("host=document.getElementById(\"ytproFullFabs\");", injectIdx);
  check("FAB 同步在注入后重新读取 host", injectIdx > 0 && rereadIdx > injectIdx);

  check("非全屏不主动上报方向",
    /ytproStrict\s*!==\s*null\s*&&\s*\(document\.fullscreenElement\s*\|\|\s*document\.webkitFullscreenElement\)/.test(src));

  var hideIdx = src.indexOf("var YTPRO_HIDE_STYLES");
  var commIdx = src.indexOf("\"hide-community-posts\"", hideIdx);
  var commBlock = src.slice(commIdx, src.indexOf("\"hide-mix-playlist\"", commIdx));
  check("社区帖规则拆成两条独立声明", (commBlock.match(/display:none\!important/g) || []).length === 2);
  check("社区帖 :has() 规则独立成行", commBlock.indexOf(":has(ytm-post-renderer){display:none") > -1);

  var mixIdx = src.indexOf("\"hide-mix-playlist\"", hideIdx);
  var mixBlock = src.slice(mixIdx, src.indexOf("};", mixIdx));
  check("Mixes 规则拆成两条独立声明", (mixBlock.match(/display:none\!important/g) || []).length === 2);
}

(async function () {
  testCodecs();
  await testFetch();
  testXHR();
  testStatic();
  finish();
})();
