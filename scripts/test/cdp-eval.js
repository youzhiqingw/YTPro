// Usage: node cdp-eval.js "<js expression>"
// Evaluates JS in the YTPro WebView page via CDP (adb forward tcp:9333).
var WS = process.env.WS_URL || "ws://127.0.0.1:9333/devtools/page/13839E8CBB2D655BA5C432DFA1643D03";
var expr = process.argv[2];
if (expr && expr.indexOf("@") === 0) { expr = require("fs").readFileSync(expr.slice(1), "utf8"); }
if (!expr) { console.error("no expression"); process.exit(1); }
var http = require("http");
function getPage() {
  return new Promise(function (resolve, reject) {
    http.get("http://127.0.0.1:9333/json", function (res) {
      var s = "";
      res.on("data", function (c) { s += c; });
      res.on("end", function () {
        try {
          var pages = JSON.parse(s).filter(function (p) { return p.type === "page"; });
          if (!pages.length) return reject(new Error("no page"));
          resolve(pages[0].webSocketDebuggerUrl);
        } catch (e) { reject(e); }
      });
    }).on("error", reject);
  });
}
getPage().then(function (url) {
  var WebSocket = require("ws");
  var ws = new WebSocket(url, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  var id = 0;
  function send(method, params) {
    return new Promise(function (resolve, reject) {
      var mid = ++id;
      var onMsg = function (data) {
        var msg = JSON.parse(data);
        if (msg.id === mid) {
          ws.removeListener("message", onMsg);
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      };
      ws.on("message", onMsg);
      ws.send(JSON.stringify({ id: mid, method: method, params: params }));
    });
  }
  ws.on("open", function () {
    send("Runtime.enable", {})
      .then(function () { return send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true }); })
      .then(function (r) {
        if (r.exceptionDetails) {
          console.error("EXCEPTION:", JSON.stringify(r.exceptionDetails, null, 2));
          process.exit(2);
        }
        var v = r.result.value;
        console.log(typeof v === "string" ? v : JSON.stringify(v));
        ws.close();
        process.exit(0);
      })
      .catch(function (e) { console.error("ERR:", e.message); process.exit(3); });
  });
  ws.on("error", function (e) { console.error("WS ERR:", e.message); process.exit(4); });
}).catch(function (e) { console.error("HTTP ERR:", e.message); process.exit(5); });
