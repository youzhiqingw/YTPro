/* YTPro SponsorBlock 分类跳过冒烟测试（不随包发布）。
   从 scripts/script.js 抽取真实代码块，用桩替代 fetch/DOM/桥，验证：
     - ytproSbCatEnabled 的容错与「未知类别放行」语义
     - checkSponsors 把 category 附加到 sTime[x].cat
     - ontimeupdate 只在主开关开且类别未关时跳过
     - skipSponsor 不给被关闭的类别画绿条
   运行：node scripts/test/sb-categories.test.js */
var fs = require("fs");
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

function sliceFrom(startMarker, endMarker) {
  var s = src.indexOf(startMarker);
  if (s < 0) { throw new Error("start not found: " + startMarker); }
  var e = src.indexOf(endMarker, s);
  if (e < 0) { throw new Error("end not found: " + endMarker); }
  return src.slice(s, e);
}

var CAT_BLOCK = sliceFrom("var YTPRO_SB_CATEGORIES=", "/*Skips the bad part :)*/");
var SKIP_BAR_BLOCK = sliceFrom("async function skipSponsor(){", "/*Fetch The Dislikes*/");
var CHECK_BLOCK = sliceFrom("async function checkSponsors(Url){", "//DEBUG");

function lsStub(store) {
  return {
    getItem: function (k) { return (k in store) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  };
}

(async function () {

  /* =============== 1. 类别常量与谓词 =============== */
  var store = {};
  var localStorage = lsStub(store);
  eval(CAT_BLOCK);

  var keys = [];
  for (var i = 0; i < YTPRO_SB_CATEGORIES.length; i++) { keys.push(YTPRO_SB_CATEGORIES[i].key); }
  check("类别常量共 8 项", keys.length === 8);
  check("类别键顺序正确",
    keys.join(",") === "sponsor,selfpromo,interaction,intro,outro,preview,music_offtopic,filler");
  check("每项都有中文 label", YTPRO_SB_CATEGORIES.every(function (c) { return !!c.label; }));

  delete store["ytpro_sbCats"];
  check("键不存在：全部视为开启", ytproSbCatEnabled("sponsor") === true);
  store["ytpro_sbCats"] = "{不是合法 JSON";
  check("解析失败：视为开启", ytproSbCatEnabled("sponsor") === true);
  store["ytpro_sbCats"] = '{"intro":false}';
  check("明确 false：该类别关闭", ytproSbCatEnabled("intro") === false);
  check("未列出的类别：放行", ytproSbCatEnabled("sponsor") === true);
  check("未知类别（API 缺字段）：放行", ytproSbCatEnabled(undefined) === true);
  check("未来新增类别：放行", ytproSbCatEnabled("some_new_category") === true);
  store["ytpro_sbCats"] = '{"intro":true,"filler":false}';
  check("显式 true：开启", ytproSbCatEnabled("intro") === true);
  check("显式 false：关闭", ytproSbCatEnabled("filler") === false);

  /* =============== 2+3. checkSponsors 附带 category + ontimeupdate 跳过 =============== */
  var store2 = { ytpro_sbCats: "{}", autoSpn: "true" };
  localStorage = lsStub(store2);
  var sTime = [];
  var responseJson = [
    { segment: [10, 20], category: "sponsor" },
    { segment: [30, 40], category: "intro" },
    { segment: [50, 60] } /* 老响应缺 category */
  ];
  var fetchCalls = 0;
  /*用局部 var 遮蔽全局 fetch，eval 进来的 checkSponsors 才会用到桩*/
  var fetch = function () {
    fetchCalls++;
    return Promise.resolve({ json: function () { return Promise.resolve(responseJson); } });
  };
  var captured = null;
  var fakePlayer = {
    set ontimeupdate(fn) { captured = fn; },
    get ontimeupdate() { return captured; },
    currentTime: 0
  };
  var waitForElement = function () { return Promise.resolve(fakePlayer); };
  var addSkipper = function () {};
  var skipSponsor = function () {};
  var document = { getElementsByClassName: function () { return [fakePlayer]; } };

  eval(CAT_BLOCK);
  eval(CHECK_BLOCK);

  await checkSponsors("https://m.youtube.com/watch?v=abc");
  check("checkSponsors 请求了一次 API", fetchCalls === 1);
  check("sTime 有 3 段", sTime.length === 3);
  check("第 1 段带上 category", sTime[0].cat === "sponsor");
  check("第 2 段带上 category", sTime[1].cat === "intro");
  check("sTime[x] 仍是 [start,end] 数组", sTime[0][0] === 10 && sTime[0][1] === 20);
  check("缺 category 的段为 undefined", sTime[2].cat === undefined);
  check("ontimeupdate 处理器已挂", typeof captured === "function");

  fakePlayer.currentTime = 10;   /* 命中 sponsor 段起点 */
  captured();
  check("默认（全类别开）：跳到段尾", fakePlayer.currentTime === 20);

  store2["ytpro_sbCats"] = '{"sponsor":false}';
  fakePlayer.currentTime = 10;
  captured();
  check("sponsor 关闭：不跳", fakePlayer.currentTime === 10);

  fakePlayer.currentTime = 30;   /* intro 段起点，intro 仍开 */
  captured();
  check("intro 未关：照跳", fakePlayer.currentTime === 40);

  store2["ytpro_sbCats"] = '{"intro":false}';
  fakePlayer.currentTime = 30;
  captured();
  check("intro 关闭：不跳", fakePlayer.currentTime === 30);

  store2["autoSpn"] = "false";
  store2["ytpro_sbCats"] = "{}";
  fakePlayer.currentTime = 10;
  captured();
  check("主开关关：任何类别都不跳", fakePlayer.currentTime === 10);

  /* =============== 4. skipSponsor 绿条过滤 =============== */
  var store3 = { ytpro_sbCats: "{}" };
  localStorage = lsStub(store3);
  sTime = [[10, 20], [30, 40], [50, 60]];
  sTime[0].cat = "sponsor";
  sTime[1].cat = "intro";
  sTime[2].cat = "filler";
  var appendedTo = null;
  var fakePlayer2 = { duration: 100 };
  document = {
    createElement: function () {
      return {
        children: [], attrs: {}, style: {},
        setAttribute: function (k, v) { this.attrs[k] = v; },
        appendChild: function (c) { this.children.push(c); }
      };
    },
    getElementById: function () { return null; },
    getElementsByClassName: function () {
      return [{
        duration: 100,
        appendChild: function (c) { appendedTo = c; }
      }];
    }
  };
  waitForElement = function () { return Promise.resolve(null); };

  eval(CAT_BLOCK);
  eval(SKIP_BAR_BLOCK);

  await skipSponsor();
  check("全类别开：画 3 条绿条", appendedTo.children.length === 3);

  store3["ytpro_sbCats"] = '{"intro":false}';
  appendedTo = null;
  await skipSponsor();
  check("intro 关闭：只画 2 条", appendedTo.children.length === 2);

  store3["ytpro_sbCats"] = '{"sponsor":false,"filler":false}';
  appendedTo = null;
  await skipSponsor();
  check("只留 intro：画 1 条", appendedTo.children.length === 1);

  store3["ytpro_sbCats"] = '{"sponsor":false,"intro":false,"filler":false}';
  appendedTo = null;
  await skipSponsor();
  check("全部关闭：画 0 条", appendedTo.children.length === 0);

  /* =============== 5. 胶囊样式：轨道必须是裸颜色，不能被 style.background 静默忽略 =============== */
  /*2026-12-01 真机回归：ytproSbCatState(part 0) 曾返回 "background:#xxx;" 整串，
  面板模板 style="..." 里正常，但点击处理 el.style.background=整串 被浏览器丢弃，
  轨道颜色不刷新。这里断言 part 0 只返回颜色值，两种用法都成立。*/
  var STATE_BLOCK = sliceFrom("function ytproSbCatState(k,part){", "function ytproToggleSbCat(k){");
  var store4 = { ytpro_sbCats: "{}" };
  localStorage = lsStub(store4);
  isD = true; /*跟随 script.js 全局：深色主题下关=灰轨、开=白轨*/
  eval(STATE_BLOCK);

  var onColor = ytproSbCatState("sponsor", 0);
  check("轨道开=裸颜色（不带 background: 前缀）", /^#[0-9a-fA-F]{3,6}$/.test(onColor));

  /*未列出的类别按「放行」语义视为开启，要拿「关」的颜色必须显式写 false*/
  store4["ytpro_sbCats"] = '{"sponsor":false}';
  var offColor = ytproSbCatState("sponsor", 0);
  check("轨道关=裸颜色（不带 background: 前缀）", /^#[0-9a-fA-F]{3,6}$/.test(offColor));
  check("开/关轨道颜色不同", onColor !== offColor);

  var knob = ytproSbCatState("sponsor", 1);
  check("圆点样式含 background 声明", knob.indexOf("background:") === 0);
  check("圆点样式含定位", knob.indexOf("right:2px") > -1 || knob.indexOf("left:2px") > -1);

  finish();
})().catch(function (e) {
  console.log("FAIL 执行异常: " + (e && e.message));
  finish();
});
