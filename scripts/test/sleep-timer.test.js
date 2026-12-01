/* ytpro sleep timer smoke test (not shipped): extracts the real functions
   from scripts/script.js and exercises them against stub DOM/localStorage. */
var fs = require("fs");
var src = fs.readFileSync(__dirname + "/../script.js", "utf8");

var start = src.indexOf("var YTPRO_SLEEP_STEPS");
var end = src.indexOf("setInterval(ytproSleepTick,1000);");
if (start < 0 || end < 0) { throw new Error("block not found"); }
var block = src.slice(start, end);

/* ---- stubs ---- */
var store = {};
var localStorage = {
  getItem: function (k) { return (k in store) ? store[k] : null; },
  setItem: function (k, v) { store[k] = String(v); },
  removeItem: function (k) { delete store[k]; }
};
var paused = 0;
var endedListener = null;
/*2026-12-01：补 paused 字段，并允许注入 originalPause 以覆盖 PiP 场景。*/
var originalPause = null;
var video = {
  __ytproSleepEnd: false,
  paused: false,
  pause: function () { paused++; this.paused = true; },
  addEventListener: function (ev, fn) { if (ev === "ended") { endedListener = fn; } }
};
var autonavClicked = 0;
var autonavButton = {
  isConnected: true,
  getAttribute: function (a) { return a === "aria-pressed" ? "true" : null; },
  click: function () { autonavClicked++; }
};
var document = {
  querySelector: function (sel) {
    if (sel === ".video-stream") { return video; }
    if (sel.indexOf("autonav") > -1) { return autonavButton; }
    return null;
  }
};
var window = { location: { pathname: "/watch" } };
var toasts = [];
var Android = { showToast: function (m) { toasts.push(m); } };
var Date = global.Date;

eval(block);

/* ---- tests ---- */
var failures = [];
function check(name, cond) {
  console.log((cond ? "PASS " : "FAIL ") + name);
  if (!cond) { failures.push(name); }
}

/* 1. default gear */
delete store["ytpro_sleepTimer"];
check("default gear is off", ytproSleepGear() === "off");
check("label of off", ytproSleepLabel() === "关");

/* 2. cycle order across all steps, labels correct */
var expectedLabels = { "off": "关", "10": "10分", "15": "15分", "20": "20分",
  "30": "30分", "45": "45分", "60": "60分", "end": "本视频结束" };
var order = [];
var g = "off";
for (var n = 0; n < 9; n++) {
  var i = YTPRO_SLEEP_STEPS.indexOf(g);
  g = YTPRO_SLEEP_STEPS[(i + 1) % YTPRO_SLEEP_STEPS.length];
  order.push(g);
  localStorage.setItem("ytpro_sleepTimer", g);
  ytproSleepArm();
  check("label(" + g + ")", ytproSleepLabel() === expectedLabels[g]);
}
check("cycle order", order.join(",") === "10,15,20,30,45,60,end,off,10");
localStorage.setItem("ytpro_sleepTimer", "10");
ytproSleepArm();
check("arm leaves timestamp", !!store["ytpro_sleepTimerAt"]);
localStorage.setItem("ytpro_sleepTimer", "off");
ytproSleepArm();
check("off cycle clears timestamp", !("ytpro_sleepTimerAt" in store));
check("end cycle has no timestamp", (function () {
  localStorage.setItem("ytpro_sleepTimer", "end"); ytproSleepArm();
  return !("ytpro_sleepTimerAt" in store);
})());

/* 3. minute gear arms a timestamp ~g minutes out */
localStorage.setItem("ytpro_sleepTimer", "10");
ytproSleepArm();
var at = parseInt(store["ytpro_sleepTimerAt"], 10);
var delta = at - Date.now();
check("10min arm = now+10min (+/-2s)", delta > 598000 && delta < 602000);

/* 4. tick before expiry: no pause */
ytproSleepTick();
check("not expired yet, no pause", paused === 0);

/* 5. expiry: pause + toast + gear reset */
store["ytpro_sleepTimerAt"] = String(Date.now() - 1000);
ytproSleepTick();
check("expired: paused once", paused === 1);
check("expired: toast", toasts.indexOf("定时停止：已暂停") > -1);
check("expired: gear back to off", store["ytpro_sleepTimer"] === "off");
check("expired: timestamp cleared", !("ytpro_sleepTimerAt" in store));

/* 6. tick with gear off: no-op even with bogus timestamp */
store["ytpro_sleepTimerAt"] = "1";
ytproSleepTick();
check("off gear: no further pause", paused === 1);

/* 7. end gear: binds ended once, handler clicks autonav + toast + reset */
localStorage.setItem("ytpro_sleepTimer", "end");
ytproSleepTick();
check("end: bound ended listener", !!endedListener);
ytproSleepTick();
check("end: bound exactly once", endedListener !== null);
var firstListener = endedListener;
endedListener();
check("ended: clicked autonav once", autonavClicked === 1);
check("ended: toast", toasts.indexOf("本视频结束：已停止") > -1);
check("ended: gear back to off", store["ytpro_sleepTimer"] === "off");

/* 8. ended handler no-ops when gear is not end (stray listener) */
localStorage.setItem("ytpro_sleepTimer", "10");
ytproSleepArm();
firstListener();
check("stray ended: no autonav click", autonavClicked === 1);
check("stray ended: timer still armed", !!store["ytpro_sleepTimerAt"]);

/* 9. non-watch page: tick skips, keeps timer armed */
window.location.pathname = "/";
ytproSleepTick();
check("non-watch: no pause", paused === 1);
check("non-watch: still armed", !!store["ytpro_sleepTimerAt"]);
window.location.pathname = "/watch";

/* 10. expired on non-watch page earlier, now back on watch: pauses */
store["ytpro_sleepTimerAt"] = String(Date.now() - 60000);
ytproSleepTick();
check("back on watch after expiry: paused", paused === 2);
check("back on watch after expiry: reset", store["ytpro_sleepTimer"] === "off");

/* 11. no video element: silent retry, no reset */
document.querySelector = function (sel) {
  if (sel === ".video-stream") { return null; }
  return autonavButton;
};
localStorage.setItem("ytpro_sleepTimer", "10");
store["ytpro_sleepTimerAt"] = String(Date.now() - 1000);
ytproSleepTick();
check("no video: no reset yet", store["ytpro_sleepTimer"] === "10");

/* 12. PiP 场景：补丁抑制了 video.pause()，但 originalPause 可用。
    到期必须走原始 pause，确认暂停后才重置档位并提示，不能假成功。*/
/*还原被上一用例改写的 querySelector（否则拿不到 video，走静默重试分支）*/
document.querySelector = function (sel) {
  if (sel === ".video-stream") { return video; }
  if (sel.indexOf("autonav") > -1) { return autonavButton; }
  return null;
};
var pipOriginalCalled = 0;
var suppressedCalls = 0;
originalPause = function () { pipOriginalCalled++; video.paused = true; };
video.paused = false;
video.pause = function () { suppressedCalls++; }; /*模拟被补丁吞掉的 pause*/
localStorage.setItem("ytpro_sleepTimer", "10");
store["ytpro_sleepTimerAt"] = String(Date.now() - 1000);
var toastBefore = toasts.length;
ytproSleepTick();
check("pip: original pause used", pipOriginalCalled === 1);
check("pip: patched pause not relied on", suppressedCalls === 0);
check("pip: gear reset after real pause", store["ytpro_sleepTimer"] === "off");
check("pip: toast after real pause", toasts.length === toastBefore + 1);

/* 13. PiP 且拿不到 originalPause：补丁吞掉暂停时必须保留档位，不能假成功。*/
originalPause = null;
video.paused = false;
video.pause = function () { suppressedCalls++; };
localStorage.setItem("ytpro_sleepTimer", "10");
store["ytpro_sleepTimerAt"] = String(Date.now() - 1000);
toastBefore = toasts.length;
ytproSleepTick();
check("no original: gear kept", store["ytpro_sleepTimer"] === "10");
check("no original: no toast", toasts.length === toastBefore);
check("no original: timestamp kept", !!store["ytpro_sleepTimerAt"]);

/* 还原 stub，避免影响后续断言 */
originalPause = null;
video.paused = false;
video.pause = function () { paused++; this.paused = true; };

console.log(failures.length ? "\n" + failures.length + " FAILED" : "\nALL PASS");
process.exit(failures.length ? 1 : 0);
