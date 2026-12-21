/*****YTPRO*******
Author: Prateek Chaubey
Version: 4.23
URI: https://github.com/prateek-chaubey/YTPRO
Last Updated On: 1 Dec , 2026
*/




if(window.eruda == null && localStorage.getItem("devMode") == "true"){
//ERUDA
var script = document.createElement('script'); script.src="//youtube.com/ytpro_cdn/npm/eruda"; document.body.appendChild(script); script.onload=()=>{eruda.init();}
}
/**/

if(!YTProVer){

/*Few Stupid Inits*/
var YTProVer="4.32";
var ytoldV="";
var isF=false;   //what is this for?
var isAp=false; // oh it's for bg play 
const originalPause = HTMLMediaElement.prototype.pause; // well long story short , save the original pause function
window.PIPause = false; // for pausing video when in PIP
window.isPIP=false;
window.pauseAllowed = true; // allow pause by default
var sTime=[];
var webUrls=["m.youtube.com","youtube.com","yout.be","accounts.google.com"];

var YTPROCodecs={
video:["AV1","VP8","VP9","H264"],
audio:["Opus","Mp4a"]
}

let touchstartY = 0;
let touchendY = 0;
let initialDistance=null;
let holdTimer=null;
let holdActive=false;
/*长按开始前的固定倍速快照。长按是「临时覆盖」，不写基础倍速；
松开时恢复这个快照，而不是读到什么恢复什么。*/
let holdBaseRate=null;
let holdStartX=0;
let holdStartY=0;
const HOLD_SPEED_DEFAULT=2;
const HOLD_SPEED_MAX=4;
const HOLD_SPEED_MIN=0.5;
const HOLD_DELAY=500;
const HOLD_MOVE_TOL=12;
/*seek swipe（进度条触摸区扩展 / 最小横滑版本）阈值常量，真机调整*/
const SEEK_SWIPE_LOCK=24;      //横向位移达到该值才锁定为横滑（CSS px）
const SEEK_SWIPE_RATIO=1.5;    //横向位移需超过纵向位移的倍数才算横滑
const SEEK_SWIPE_FULL_DURATION=120; //整屏宽对应时长上限（秒）
let seekSwipeActive=false;
let seekSwipeStartX=0;
let seekSwipeStartY=0;
let seekSwipeTarget=0;
let seekSwipeLocked=false;

if(localStorage.getItem("gesM") == null || localStorage.getItem("bgplay") == null){
localStorage.setItem("autoSpn","true");
localStorage.setItem("bgplay","true");
localStorage.setItem("gesM","false");
localStorage.setItem("fzoom","false");
localStorage.setItem("devMode","false");

localStorage.setItem("block_60fps","false");
localStorage.setItem("freezeHome","false");

YTPROCodecs.video.forEach((x)=>{
localStorage.setItem(x,"true");
});

YTPROCodecs.audio.forEach((x)=>{
localStorage.setItem(x,"true");
});

}
if(localStorage.getItem("holdSpeed") == null){localStorage.setItem("holdSpeed","true");}
if(localStorage.getItem("ytproSpeedBtn") == null){localStorage.setItem("ytproSpeedBtn","true");}
if(localStorage.getItem("ytpro_cleanShare") == null){localStorage.setItem("ytpro_cleanShare","true");}
if(localStorage.getItem("ytpro_noAutoplay") == null){localStorage.setItem("ytpro_noAutoplay","true");}
if(localStorage.getItem("ytpro_lite") == null){localStorage.setItem("ytpro_lite","false");}
if(localStorage.getItem("ytpro_hideStyles") == null){localStorage.setItem("ytpro_hideStyles","{}");}
/*SponsorBlock 分类跳过（docs/design/SB分类跳过.md）：JSON 对象，默认空对象=全部开启（现状）*/
if(localStorage.getItem("ytpro_sbCats") == null){localStorage.setItem("ytpro_sbCats","{}");}
if(localStorage.getItem("ytpro_seekSwipe") == null){localStorage.setItem("ytpro_seekSwipe","false");}
if(localStorage.getItem("ytpro_mediaGestures") == null){localStorage.setItem("ytpro_mediaGestures","true");}
/*定时停止播放（docs/design/定时停止播放.md）：档位 off/10/15/20/30/45/60/end，默认关*/
if(localStorage.getItem("ytpro_sleepTimer") == null){localStorage.setItem("ytpro_sleepTimer","off");}
/*全屏锁定（docs/design/全屏锁定.md）：锁胶囊显隐开关，默认显示；锁定状态本身不落存储（每视频重置）*/
if(localStorage.getItem("ytpro_lockBtn") == null){localStorage.setItem("ytpro_lockBtn","true");}
/*播放页操作条视觉统一（2026-11-29）：'' = 新版生效（默认）；"1" = 回退旧样式。*/
if(localStorage.getItem("ytpro_ab_legacy") == null){localStorage.setItem("ytpro_ab_legacy","");}
/*viewport 统一走 ytproApplyViewport()（已判空 + 缓存 meta）；启动时仍只处理
fzoom 开启这一支，避免给默认关闭的用户改动初始 viewport 行为*/
if(localStorage.getItem("fzoom") == "true"){
ytproApplyViewport();
}

/*bgplay 的权威值在原生 SharedPreferences：MainActivity.onCreate 会在缺失时补 true，
YTProWebView.onWindowVisibilityChanged 读它决定是否转发可见性变化。清过 WebView 数据时
localStorage 会回到默认值，可能与原生不一致，所以启动时用原生值覆盖 JS 侧（2026-09-29 方案）。
桥接不可用（非 App 环境、旧 APK 无此方法）时静默跳过，保持 localStorage 原值。*/
try{
localStorage.setItem("bgplay",Android.getBgPlay()?"true":"false");
}catch(e){}

// Freeze Homepage: when ON, returning to home does not re-fetch/re-rank the
// feed because the first home browse response is cached in memory only (not
// persisted) and replayed on return. A manual swipe on the home page drops the
// snapshot so the feed turns live again; a fresh app open therefore always
// shows a brand-new home feed. Scroll-down continuations are never frozen.
var freezeHomeCache=null;
/*Session-only, in-memory snapshot shared by the fetch and XHR paths so either
transport freezes identically. Nothing is written to localStorage: dropping
the snapshot (manual swipe on home, or toggling the switch off) or reloading
the app always yields a fresh home feed.*/
function ytproIsHomeBrowse(url,bodyText){
  if(!url){ return false; }
  if(url.indexOf("youtubei/v1/browse")<0){ return false; }
  /*加载更多（continuation）请求不冻结，否则下滑分页会失效*/
  if(bodyText && bodyText.indexOf("continuation")>-1){ return false; }
  /*browseId 可能以 JSON（带引号）、URLSearchParams（无引号）、URL 参数三种形态出现*/
  if(bodyText){
    if(bodyText.indexOf("FEwhat_to_watch")>-1){ return true; }
    var m=bodyText.match(/[?&]browseId=([^&"']+)/);
    if(m && decodeURIComponent(m[1]).indexOf("FEwhat_to_watch")>-1){ return true; }
  }
  var mu=url.match(/[?&]browseId=([^&"']+)/);
  if(mu && decodeURIComponent(mu[1]).indexOf("FEwhat_to_watch")>-1){ return true; }
  return false;
}
function ytproFreezeDbg(msg){
  if(localStorage.getItem("devMode")=="true"){ try{ console.warn("[ytproFreeze] "+msg); }catch(e){} }
}
/*统一从 fetch/XHR body 提取文本：string / URLSearchParams / ArrayBuffer / 其它可 toString 对象。
ReadableStream / FormData 无法同步读取，返回空串（调用方走 URL 参数兜底匹配）。*/
function ytproFetchBodyText(b){
  if(typeof b==="string"){ return b; }
  if(!b){ return ""; }
  try{
    if(typeof URLSearchParams!=="undefined" && b instanceof URLSearchParams){ return b.toString(); }
    if(typeof ArrayBuffer!=="undefined" && b instanceof ArrayBuffer){
      try{ return new TextDecoder("utf-8").decode(b); }catch(e){ return ""; }
    }
  }catch(e){}
  var s="";
  try{ s=b.toString(); }catch(e){ return ""; }
  if(s && s.indexOf("[object")!==0){ return s; }
  return "";
}
function ytproLoadHomeSnapshot(){
  return freezeHomeCache;
}
function ytproSaveHomeSnapshot(t){
  freezeHomeCache=t;
}
function ytproClearHomeSnapshot(){
  freezeHomeCache=null;
}
/*A manual swipe on the home page means "give me fresh content": any touchmove
on the home path (anything that is not a watch/shorts/search/playlist/... page)
drops the snapshot. Guarded to clear exactly once and never leave the home
context.*/
function ytproIsHomePath(){
  var p=window.location.pathname||"";
  if(!p||p=="/"){ return true; }
  return ["/watch","/shorts","/results","/playlist","/channel","/account","/settings","/feed"].every(function(k){ return p.indexOf(k)<0; });
}
var ytproHomeRefreshLast=null;
var ytproHomeRefreshTimer=null;
function ytproModalOrSheetOpen(){
  try{
    if(typeof ytproModalOpen==="function" && ytproModalOpen()){ return true; }
    var b=document.getElementById("bottom-sheet-container");
    if(b && b.getBoundingClientRect().height>0){ return true; }
  }catch(e){}
  return false;
}
function ytproUpdateHomeRefresh(){
  var enabled=false;
  try{
    enabled=ytproIsHomePath()
      && (window.scrollY||0)<=0
      && !(document.fullscreenElement||document.webkitFullscreenElement)
      && !(typeof window.isPIP!=="undefined" && window.isPIP)
      && !ytproModalOrSheetOpen();
  }catch(e){ enabled=false; }
  if(enabled===ytproHomeRefreshLast){ return; }
  ytproHomeRefreshLast=enabled;
  try{
    if(window.Android && typeof Android.notifyHomeRefresh==="function"){
      Android.notifyHomeRefresh(enabled);
    }
  }catch(e){}
}
function ytproUpdateHomeRefreshDebounced(){
  if(ytproHomeRefreshTimer){ return; }
  ytproHomeRefreshTimer=setTimeout(function(){
    ytproHomeRefreshTimer=null;
    ytproUpdateHomeRefresh();
  },120);
}
window.addEventListener("scroll", ytproUpdateHomeRefreshDebounced, {passive:true});
window.addEventListener("resize", ytproUpdateHomeRefreshDebounced);
setTimeout(ytproUpdateHomeRefresh, 0);
var touchStartY = 0;
var isRefreshGesture = false;

document.body.addEventListener("touchstart", function(e) {
  if(localStorage.getItem("freezeHome")!="true") return;
  touchStartY = e.touches[0].clientY;
  isRefreshGesture = false;
}, {passive: true});

document.body.addEventListener("touchmove", function(e) {
  if(localStorage.getItem("freezeHome")!="true" || !freezeHomeCache) return;
  if(!ytproIsHomePath()) return;
  
  var currentY = e.touches[0].clientY;
  var deltaY = currentY - touchStartY;
  
  if(deltaY > 50 && window.scrollY === 0 && !isRefreshGesture) {
    isRefreshGesture = true;
    freezeHomeCache = null;
    ytproFreezeDbg("下拉刷新，清除缓存");
  }
}, {capture: true, passive: true});
/*首屏兜底：脚本注入时若已在首页且 ytInitialData 已渲染出首页 feed，
直接把它存为快照。解决"初始 browse 请求早于脚本注入、快照永远没机会
被记录"导致的冻结完全失效。数据只在当前确为首页时捕获，避免把
watch/shorts 等页面数据误存为快照。*/
function ytproSeedHomeSnapshot(){
  if(localStorage.getItem("freezeHome")!="true"){ return; }
  if(freezeHomeCache!=null){ return; }
  if(!ytproIsHomePath()){ return; }
  try{
    if(window.ytInitialData && typeof window.ytInitialData==="object"){
      var s=JSON.stringify(window.ytInitialData);
      if(s && s.indexOf("FEwhat_to_watch")>-1){
        ytproSaveHomeSnapshot(s);
        ytproFreezeDbg("seeded snapshot from ytInitialData");
      }
    }
  }catch(e){}
}
ytproSeedHomeSnapshot();
/*SPA 内导航回首页时 ytInitialData 也会更新，再兜底一次*/
window.addEventListener("yt-navigate-finish",ytproSeedHomeSnapshot);
if(!window.__ytproFreezeHome){
window.__ytproFreezeHome=true;
var _ytproFetch=window.fetch.bind(window);
window.fetch=function(input,init){
  if(localStorage.getItem("freezeHome")!="true"){
    return _ytproFetch(input,init);
  }
  try{
    /*fetch 传参有两种形态：fetch(url,{body}) 或 fetch(new Request(url,{body}))。
    统一取出 URL 与 body 文本；body 若是流/FormData 无法同步读，用 URL 参数兜底。*/
    var u=(typeof input==="string")?input:(input&&input.url?input.url:"");
    var reqBody=null;
    if(init && init.body){ reqBody=init.body; }
    else if(input && input.body){ reqBody=input.body; }
    var b=ytproFetchBodyText(reqBody);
    if(!b && u.indexOf("youtubei/v1/browse")>-1 && input && input.body && typeof input.clone==="function"){
      /*Request body 可能是流，clone 后异步读文本再判定*/
      return input.clone().text().then(function(t){
        return ytproFreezeFetch(u,t,input,init);
      }).catch(function(){ return _ytproFetch(input,init); });
    }
    return ytproFreezeFetch(u,b,input,init);
  }catch(e){ return _ytproFetch(input,init); }
};
function ytproFreezeFetch(u,b,input,init){
  if(ytproIsHomeBrowse(u,b)){
    var snap=ytproLoadHomeSnapshot();
    if(snap!=null){
      ytproFreezeDbg("replay cached home feed");
      return Promise.resolve(new Response(snap,{status:200,statusText:"OK",headers:{"Content-Type":"application/json"}}));
    }
    ytproFreezeDbg("record home feed for next freeze");
    return _ytproFetch(input,init).then(function(r){
      var c=r.clone();
      c.text().then(function(t){ ytproSaveHomeSnapshot(t); }).catch(function(){});
      return r;
    });
  }
  return _ytproFetch(input,init);
}
}


if(window.location.pathname.indexOf("shorts") > -1){
ytoldV=window.location.pathname;
}
else{
ytoldV=(new URLSearchParams(window.location.search)).get('v') ;
}


/*Dark and Light Mode*/
var c="#000";
var d="#f2f2f2";
var dc="#fff";
var isD=false;
var dislikes="...";


if(document.cookie.indexOf("f6=40000") > -1){
dc ="#000";c ="#fff";d="rgba(255,255,255,0.1)";
isD=true;
}else{
dc ="#fff";c="#000";d="rgba(0,0,0,0.05)";
isD=false;
}

var downBtn=`<svg xmlns="http://www.w3.org/2000/svg" height="24" width="24" viewBox="0 0 24 24" fill="none">
<path
d="M16.59 9H15V4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5H7.41a1 1 0 0 0-.7 1.7l4.59 4.59a1 1 0 0 0 1.42 0l4.59-4.59a1 1 0 0 0-.72-1.7Z"
stroke="${c}"
stroke-width="1.8"
stroke-linecap="round"
stroke-linejoin="round"
/>
<rect x="5" y="17.2" width="14" height="1.8" rx="0.9" fill="${c}" />
</svg>
`;










function override() {

var videoElem = document.createElement('video');
var origCanPlayType = videoElem.canPlayType.bind(videoElem);
videoElem.__proto__.canPlayType = makeModifiedTypeChecker(origCanPlayType);

var mse = window.MediaSource;

if (mse === undefined) return;
var origIsTypeSupported = mse.isTypeSupported.bind(mse);
mse.isTypeSupported = makeModifiedTypeChecker(origIsTypeSupported);
}


function makeModifiedTypeChecker(origChecker) {


return function (type) {
if (type === undefined) return '';
var disallowed_types = [];
if (localStorage['H264'] === 'false') {
disallowed_types.push('avc');
}
if (localStorage['VP8'] === 'false') {
disallowed_types.push('vp8');
}
if (localStorage['VP9'] === 'false') {
disallowed_types.push('vp9', 'vp09');
}
if (localStorage['AV1'] === 'false') {
disallowed_types.push('av01', 'av99');
}
if (localStorage['Opus'] === 'false') {
disallowed_types.push('opus');
}
if (localStorage['Mp4a'] === 'false') {
disallowed_types.push('mp4a');
}

// If video type is in disallowed_types, say we don't support them
for (var i = 0; i < disallowed_types.length; i++) {
if (type.indexOf(disallowed_types[i]) !== -1) return '';
}

if (localStorage['block_60fps'] === 'true') {
var match = /framerate=(\d+)/.exec(type);
if (match && match[1] > 30) return '';
}

return origChecker(type);
};
}

override();





function insertAfter(referenceNode, newNode) {
try{
referenceNode.parentNode.insertBefore(newNode, referenceNode.nextSibling);
}catch{}
}


/*wait for the element , using observer*/
async function waitForElement(selector,vid) {
return new Promise((resolve) => {
const element = document.querySelector(selector);
if(element){
if(vid && element.src != "") return resolve(element);
if(!vid) return resolve(element);
}
const observer = new MutationObserver(() => {
const el = document.querySelector(selector);
if (el){

if(vid && el.src) resolve(el),observer.disconnect();;
if(!vid) resolve(el),observer.disconnect();;
}
});
observer.observe(document.body, {
childList: true,
subtree: true
});
});
}


/*Add Settings Tab*/
var injectYtproSettingsEntry=(function(){
  /* YTPro settings entry: a native-style row "YT PRO Settings" inserted right
     below the "Premium" benefit row on the account / "You" page. The old fixed
     top-left gear (setDiv) is permanently retired per user requirement
     (2026-09-11): it floated over the video on every page and was confused
     with YouTube's own settings. Never resurrect that gear.
     Tapping this row reuses the existing #settings hash route -> ytproSettings(). */
  var SEL='a, ytm-composite-link, ytm-settings-row, ytm-account-item, [role="link"], [role="listitem"], li';
  /* 兜底专用选择器：只取「我的」页账号菜单专属元素。裸 a/li 会命中首页底部
     导航、顶栏链接、chips 等任意原生元素；本函数又被主 observer 在每个页面
     反复调用，宽选择器曾把克隆行反复插进原生容器，造成页面级 DOM 抖动
     （2026-09-29 真机回归根因）。因此兜底绝不允许用宽选择器。*/
  var FBSEL='ytm-account-item, ytm-settings-row, ytm-composite-link';
  function findScope(){
    try{
      return document.querySelector("ytm-single-column-browse-results-renderer")
        || document.querySelector("ytm-browse")
        || document.querySelector("ytm-app #content");
    }catch(e){ return null; }
  }
  function findPremiumRow(scope){
    if(!scope){ return null; }
    try{
      var nodes=scope.querySelectorAll(SEL);
      for(var i=0;i<nodes.length;i++){
        var el=nodes[i];
        if(!el.isConnected){ continue; }
        var t=(el.textContent||"").trim();
        /* Premium 品牌名一般不本地化;只取像菜单项的短文本,避免命中长卡片 */
        if(t.length>0 && t.length<60 && /premium/i.test(t)){ return el; }
      }
    }catch(e){}
    return null;
  }
  /* 兜底行：Premium 行不存在时（已订阅 Premium、区域差异、页面改版）原来会让
     设置面板完全进不去。这里退化为「我的」页里第一个原生设置风格行，克隆它当
     入口。要求同一父节点下至少有两个同类行，避免误克隆内容卡片或长区块。*/
  function findFallbackRow(scope){
    if(!scope){ return null; }
    try{
      var nodes=scope.querySelectorAll(FBSEL);
      for(var i=0;i<nodes.length;i++){
        var el=nodes[i];
        if(!el.isConnected || !el.parentNode){ continue; }
        var t=(el.textContent||"").trim();
        if(!t || t.length>=60){ continue; }
        if(el.querySelector && el.querySelector("video,img[src*='ytimg']")){ continue; }
        var sibs=el.parentNode.children;
        var same=0;
        for(var j=0;j<sibs.length;j++){
          if(sibs[j].matches && sibs[j].matches(FBSEL)){ same++; }
        }
        if(same<2){ continue; }
        return el;
      }
    }catch(e){}
    return null;
  }
  /* 第三级兜底：未登录时 mweb 没有账号页——「我」标签打开的是媒体库页
     /feed/library，该页既没有 Premium 行也没有任何可克隆的账号行
     （ytm-account-item / ytm-settings-row / ytm-composite-link 实测全为 0，
     2026-09-29 移动 UA 验证）。此时自建一行原生风格「YT PRO Settings」入口，
     插到媒体库内容容器顶部；配色走 YouTube 自身的 --yt-spec-* 变量，深浅色
     自适应。点击仍复用 #settings hash 路由打开现有面板，不新建打开链路。*/
  function buildLibraryRow(scope){
    try{
      /*browser-sim 隔离（用户要求 2026-09-29）：模拟桩 bridge-stub.js 设置
        window.__YTPRO_BROWSER_SIM，真实 App 没有这个标志。「媒体库页顶部」兜底
        只服务真实环境未登录用户；模拟环境不渲染，避免按模拟形态评估真实界面。*/
      if(window.__YTPRO_BROWSER_SIM){ return; }
      var p=window.location.pathname||"";
      if(p.indexOf("/feed/library")<0 && p.indexOf("/feed/you")<0){ return; }
      var host=null;
      try{
        if(scope && scope.matches && scope.matches("ytm-single-column-browse-results-renderer")){ host=scope; }
        else if(scope && scope.querySelector){ host=scope.querySelector("ytm-single-column-browse-results-renderer"); }
      }catch(e){}
      if(!host){ host=document.querySelector("ytm-single-column-browse-results-renderer"); }
      if(!host || !host.isConnected){ return; }
      var row=document.createElement("div");
      row.setAttribute("id","ytproSettingsEntry");
      row.setAttribute("data-ytpro-fallback","1");
      row.setAttribute("role","button");
      row.setAttribute("tabindex","0");
      row.setAttribute("aria-label","YT PRO Settings");
      row.setAttribute("style","display:flex;align-items:center;gap:16px;margin:12px 12px 0 12px;padding:14px 16px;border-radius:12px;background:var(--yt-spec-general-background-b,var(--yt-spec-base-background,#0f0f0f));color:var(--yt-spec-text-primary,#f1f1f1);font-size:1rem;font-weight:500;cursor:pointer;-webkit-tap-highlight-color:transparent;");
      var ico='<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" style="flex:0 0 22px;opacity:.9"><path fill="currentColor" d="M19.14,12.94c0.04,-0.3 0.06,-0.61 0.06,-0.94 0,-0.32 -0.02,-0.64 -0.07,-0.94l2.03,-1.58c0.18,-0.14 0.23,-0.41 0.12,-0.61l-1.92,-3.32c-0.12,-0.22 -0.37,-0.29 -0.59,-0.22l-2.39,0.96c-0.5,-0.38 -1.03,-0.7 -1.62,-0.94l-0.36,-2.54c-0.04,-0.24 -0.24,-0.41 -0.48,-0.41h-3.84c-0.24,0 -0.43,0.17 -0.47,0.41l-0.36,2.54c-0.59,0.24 -1.13,0.57 -1.62,0.94l-2.39,-0.96c-0.22,-0.08 -0.47,0 -0.59,0.22L2.74,8.87c-0.12,0.21 -0.08,0.47 0.12,0.61l2.03,1.58c-0.05,0.3 -0.09,0.63 -0.09,0.94s0.02,0.64 0.07,0.94l-2.03,1.58c-0.18,0.14 -0.23,0.41 -0.12,0.61l1.92,3.32c0.12,0.22 0.37,0.29 0.59,0.22l2.39,-0.96c0.5,0.38 1.03,0.7 1.62,0.94l0.36,2.54c0.05,0.24 0.24,0.41 0.48,0.41h3.84c0.24,0 0.44,-0.17 0.47,-0.41l0.36,-2.54c0.59,-0.24 1.13,-0.56 1.62,-0.94l2.39,0.96c0.22,0.08 0.47,0 0.59,-0.22l1.92,-3.32c0.12,-0.22 0.07,-0.47 -0.12,-0.61l-2.01,-1.58zM12,15.6c-1.98,0 -3.6,-1.62 -3.6,-3.6s1.62,-3.6 3.6,-3.6 3.6,1.62 3.6,3.6 -1.62,3.6 -3.6,3.6z"/></svg>';
      var chev='<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" style="flex:0 0 22px;margin-left:auto;opacity:.6"><path fill="currentColor" d="M10,6L8.59,7.41 13.17,12l-4.58,4.59L10,18l6,-6z"/></svg>';
      row.innerHTML='<span style="display:flex;align-items:center">'+ico+'</span><span>YT PRO Settings</span>'+chev;
      row.addEventListener("click",function(e){
        e.preventDefault();
        e.stopPropagation();
        window.location.hash="settings";
      },{capture:true});
      row.addEventListener("touchstart",function(e){ e.stopPropagation(); },{passive:true,capture:true});
      host.insertBefore(row,host.firstChild);
    }catch(e){}
  }
  return function(){
    var p=window.location.pathname||"";
    if(p.indexOf("/feed/you")<0 && p.indexOf("/feed/library")<0){
      try{
        var stale=document.querySelectorAll("#ytproSettingsEntry");
        for(var si=0;si<stale.length;si++){ stale[si].remove(); }
      }catch(e){}
      return;
    }
    var all=document.querySelectorAll("#ytproSettingsEntry");
    for(var ai=1;ai<all.length;ai++){ try{ all[ai].remove(); }catch(e){} }
    var existing=document.getElementById("ytproSettingsEntry");
    if(existing && existing.isConnected){
      /* already injected; re-inject only if detached (Premium row was rebuilt).
         兜底路径插入的是父节点 firstChild，previousSibling 恒为 null，不能复用
         下面的判据——否则每轮 observer 都会「删除重插」，形成无限 DOM 抖动。
         兜底节点只要仍连在文档里就视为注入完成。*/
      if(existing.getAttribute("data-ytpro-fallback")=="1" ||
         (existing.previousSibling && existing.previousSibling.isConnected)){ return; }
      try{ existing.remove(); }catch(e){}
    }
    var scope=findScope();
    if(!scope){ return; }
    var prem=scope.querySelector("[data-ytpro-anchor='1']");
    if(prem && !prem.isConnected){ prem=null; }
    var useFallback=false;
    if(!prem){ prem=findPremiumRow(scope); }
    if(!prem){
      prem=findFallbackRow(scope);
      useFallback=true;
      if(!prem){
        /* 第三级兜底：未登录的媒体库页自建行；不在媒体库页时保持静默返回 */
        buildLibraryRow(scope);
        return;
      }
    }
    if(!prem.parentNode){ return; }
    try{ prem.setAttribute("data-ytpro-anchor","1"); }catch(e){}
    var item=prem.cloneNode(true);
    item.setAttribute("id","ytproSettingsEntry");
    try{ item.removeAttribute("data-ytpro-anchor"); }catch(e){}
    /* rename the label text, keep icon/chevron structure:
       - Premium 路径：替换匹配 "premium" 的文本节点（保持原有行为）；
       - 兜底路径：把最长的文本节点换成入口名 */
    try{
      var tw=document.createTreeWalker(item,NodeFilter.SHOW_TEXT,null,false);
      var n, best=null, bestLen=0;
      while((n=tw.nextNode())){
        var v=(n.nodeValue||"").trim();
        if(!v){ continue; }
        if(/premium/i.test(v)){ n.nodeValue="YT PRO Settings"; continue; }
        if(useFallback && v.length>bestLen){ best=n; bestLen=v.length; }
      }
      if(useFallback && best){ best.nodeValue="YT PRO Settings"; }
    }catch(e){}
    /* neutralise any href, reuse #settings route to open the YTPro panel */
    try{ item.removeAttribute("href"); }catch(e){}
    try{ item.setAttribute("href","javascript:void(0)"); }catch(e){}
    item.addEventListener("click",function(e){
      e.preventDefault();
      e.stopPropagation();
      window.location.hash="settings";
    },{capture:true});
    item.addEventListener("touchstart",function(e){ e.stopPropagation(); },{passive:true,capture:true});
    if(useFallback){
      item.setAttribute("data-ytpro-fallback","1");
      prem.parentNode.insertBefore(item, prem.parentNode.firstChild);
    }
    else{ prem.parentNode.insertBefore(item, prem.nextSibling); }
  };
})();

var addSettingsTab=()=>{
// 用户强约束(2026-09-11): 常驻浮层齿轮 setDiv 永久移除,不再创建。
// YTPro 设置入口改为"我的"页 Premium 福利下方的原生风格列表项"YT PRO Settings",
// 见 injectYtproSettingsEntry()。之后绝对不可恢复此浮层齿轮。
injectYtproSettingsEntry();
};




/*Dislikes To Locale, Credits: Return YT Dislikes*/
function getDislikesInLocale(num){
var nn=num;
if (num < 1000){
nn = num;
}
else{
const int = Math.floor(Math.log10(num) - 2);
const decimal = int + (int % 3 ? 1 : 0);
const value = Math.floor(num / 10 ** decimal);
nn= value * 10 ** decimal;
}
let userLocales;
if (document.documentElement.lang) {
userLocales = document.documentElement.lang;
} else if (navigator.language) {
userLocales = navigator.language;
} else {
try {
userLocales = new URL(
Array.from(document.querySelectorAll("head > link[rel='search']"))
?.find((n) => n?.getAttribute("href")?.includes("?locale="))
?.getAttribute("href")
)?.searchParams?.get("locale");
} catch {
userLocales = "en";
}
}
return Intl.NumberFormat(userLocales, {
notation: "compact",
compactDisplay: "short",
}).format(nn);
}



/*SponsorBlock 分类跳过（docs/design/SB分类跳过.md）：
按类别分别控制是否自动跳过。sTime[x] 仍是 [start,end]，附加 .cat 存 category 字段；
s2[0]/s2[1] 语义不变，只在画绿条与跳过判断两处读 s2.cat。
默认全部开启 = 现状；键缺失/解析失败/类别未列出 一律视为开启，保证默认行为不变。*/
var YTPRO_SB_CATEGORIES=[
  {key:"sponsor",label:"赞助"},
  {key:"selfpromo",label:"自我推广"},
  {key:"interaction",label:"互动提醒"},
  {key:"intro",label:"片头"},
  {key:"outro",label:"片尾"},
  {key:"preview",label:"预览"},
  {key:"music_offtopic",label:"音乐视频非音乐段"},
  {key:"filler",label:"填充内容"}
];

/*类别是否启用：只有配置里明确写成 false 才关闭；未列出/缺字段/未知类别一律放行*/
function ytproSbCatEnabled(cat){
  var cfg=null;
  try{ cfg=JSON.parse(localStorage.getItem("ytpro_sbCats")||"null"); }catch(e){ cfg=null; }
  if(!cfg || typeof cfg !== "object"){ return true; }
  return cfg[cat] !== false;
}

/*Skips the bad part :)*/
async function skipSponsor(){
var sDiv=document.createElement("div");
sDiv.setAttribute("style",`height:3px;pointer-events:none;width:100%;position:absolute;z-index:99;`)
sDiv.setAttribute("id","sDiv");
var player = document.getElementsByClassName("video-stream")[0];
var dur=player.duration;

if(isNaN(dur)) return;

for(var x in sTime){
var s1=document.createElement("div");
var s2=sTime[x];
/*分类被关闭的段不画绿条（docs/design/SB分类跳过.md）*/
if(!ytproSbCatEnabled(s2.cat)){ continue; }
s1.setAttribute("style",`height:3px;width:${(100/dur) * (s2[1]-s2[0])}%;background:#0f8;position:absolute;z-index:9;left:${(100/dur) * s2[0]}%;`)
sDiv.appendChild(s1);
}




var e=await waitForElement("yt-progress-bar",false);


if(document.getElementById("sDiv") == null){
if(document.getElementsByClassName('ytPlayerProgressBarHost')[0] != null){
document.getElementsByClassName('ytPlayerProgressBarHost')[0].appendChild(sDiv);
}else{
try{document.getElementsByClassName('ytProgressBarLineProgressBarLine')[0].appendChild(sDiv);}catch{}
}
}




}





/*Fetch The Dislikes*/
async function fDislikes(url){ 
var Url=new URL(url);
var vID="";
if(Url.pathname.indexOf("shorts") > -1){
vID=Url.pathname.substr(8,Url.pathname.length);
}
else if(Url.pathname.indexOf("watch") > -1){
vID=Url.searchParams.get("v");
}


fetch("https://returnyoutubedislikeapi.com/votes?videoId="+vID)
.then(response => {
return response.json();
}).then(jsonObject => {
if('dislikes' in jsonObject){
dislikes=getDislikesInLocale(parseInt(jsonObject.dislikes));
}
}).catch(error => {});

}



/*Check For Sponsorships*/
async function checkSponsors(Url){


if(Url.indexOf("watch") > -1){

sTime=[];

await fetch("https://sponsor.ajay.app/api/skipSegments?videoID="+new URL(Url).searchParams.get("v"))
.then(response => {
return response.json();
}).then(jsonObject => {
for(var x in jsonObject){
var time=jsonObject[x].segment;
/*附带 category 供分类过滤；老响应缺字段时为 undefined，谓词按「放行」处理*/
try{ time.cat=jsonObject[x].category; }catch(e){}
sTime.push(time);
}
}).catch(error => {});



/*Skip the Sponsor*/
var player = await waitForElement(".video-stream",true);


player.ontimeupdate=()=>{
skipSponsor();
var cur=player.currentTime;
for(var x in sTime){
var s2=sTime[x];
if(Math.floor(cur) == Math.floor(s2[0])){
/*主开关开 且 该段类别未被关闭 才跳（docs/design/SB分类跳过.md）*/
if(localStorage.getItem("autoSpn") == "true" && ytproSbCatEnabled(s2.cat)){
player.currentTime=s2[1];
addSkipper(s2[0]);
}
}
}
};





}

}


//DEBUG
/*
s1: FoQR9rLpRy8
s2: PN51tJhZscE
*/
/*Add Skip Sponsor Element*/
function addSkipper(sT){
var sSDiv=document.createElement("div");
sSDiv.setAttribute("style",`
height:50px;${(screen.width > screen.height) ? "width:50%;" : "width:80%;"}overflow:auto;background:rgba(0,0,0,.3);
position:absolute;bottom:40px;
line-height:50px;
left:calc(15% / 2 );padding-left:10px;padding-right:10px;
z-index:99999999999999;text-align:center;border-radius:25px;
border:1px solid rgba(255,255,255,.3);
color:white;text-align:center;
`);
sSDiv.innerHTML=`<span style="height:30px;line-height:30px;margin-top:10px;display:block;font-family:inherit;font-size:16px;float:left;">Skipped Sponsor</span>
<span style="height:30px;line-height:44px;float:right;padding-right:30px;margin-top:10px;display:block;padding-left:30px;border-left:1px solid white;">
<svg data-action="rewind" xmlns="http://www.w3.org/2000/svg" width="23" height="23" style="margin-top:0px;" fill="currentColor" viewBox="0 0 16 16">
<path fill-rule="evenodd" d="M8 3a5 5 0 1 1-4.546 2.914.5.5 0 0 0-.908-.417A6 6 0 1 0 8 2v1z"/>
<path d="M8 4.466V.534a.25.25 0 0 0-.41-.192L5.23 2.308a.25.25 0 0 0 0 .384l2.36 1.966A.25.25 0 0 0 8 4.466z"/>
</svg>
<svg data-action="close" xmlns="http://www.w3.org/2000/svg" width="20" height="20" style="margin-left:30px;" fill="#fff" class="bi bi-x-circle-fill" viewBox="0 0 16 16">
<path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0zM5.354 4.646a.5.5 0 1 0-.708.708L7.293 8l-2.647 2.646a.5.5 0 0 0 .708.708L8 8.707l2.646 2.647a.5.5 0 0 0 .708-.708L8.707 8l2.647-2.646a.5.5 0 0 0-.708-.708L8 7.293 5.354 4.646z"/>
</svg>
</span>`;
document.getElementById("player-control-container").appendChild(sSDiv);


sSDiv.addEventListener("click",(e)=>{
  var el=e.target.closest("[data-action]");
  
  if(!el) return;
  var action=el.dataset.action;
  
  if(action == "close"){
el.parentElement.parentElement.remove();
  }else if(action == "rewind"){
  el.parentElement.parentElement.remove();
  document.getElementsByClassName('video-stream')[0].currentTime=sT+1; 
  }
  
});


setTimeout(()=>{sSDiv.remove();},5000);
}


fDislikes(window.location.href);
checkSponsors(window.location.href);


if((window.location.pathname.indexOf("watch") > -1) || (window.location.pathname.indexOf("shorts") > -1)){
var unV=setInterval(() => {


/*Unmute The Video*/ 

document.getElementsByClassName('video-stream')[0].muted=false;

if(!document.getElementsByClassName('video-stream')[0].muted){
clearInterval(unV);

}

}, 5);

}

/*Funtion to set Element Styles*/
function sty(e,v){
var s={
display:"flex",
alignItems:"center",
justifyContent:"center",
fontWeight:"550",
height:"40px",
minHeight:"40px",
minWidth:"80px",
padding:"0 12px",
width:"auto",
borderRadius:"20px",
background:d,
fontSize:"12px",
marginRight:"5px",
textAlign:"center",
flexShrink:"0",
boxSizing:"border-box",
};
for(x in s){
e.style[x]=s[x];
}
}

/*================ 播放页操作条视觉统一（v1，2026-11-29）================
统一 watch 页 ytproMainDivE 内 7 按钮的图标栅格（24×24 viewBox、墨迹约 20×20、
stroke 1.8 round cap/join）、标签（12px / 16px 行高 / weight 500）、热区
（min 48×48，padding 撑开，不用 flex gap）、项间距（8px，margin 实现）与
容器（边距 12px / 圆角 12px，对齐现有面板行）。层级只靠容器底色：下载为实底
主操作，其余幽灵底；图标一律 24px，字号一律 12px。
- 回退：ytpro_ab_legacy="1" → pkc() 走旧 sty() + 旧 innerHTML 分支（原样保留）。
- 兼容性（2026-12-01 修正）：本模块自身只用 flex(-webkit-)/flex-wrap/百分比/
  属性选择器/内联 SVG，未用 CSS 变量/grid/gap/clamp。但「minSdk 21 ≈ Chromium 37
  安全」的说法不成立——整个脚本已依赖 Navigation API（Chrome/WebView 102+）、
  String.replaceAll（85+）、CSS :has()（105+）、fetch/Response、TextEncoder 等；
  且 minSdk 21 不等于固定 Chromium 37，WebView 可由 Play 独立更新。此处仅声明
  本模块不额外抬高门槛，不代表脚本整体兼容 Chromium 37。
- 行为零改动：本模块只产出 DOM 结构与样式，点击回调全部沿用原函数。
- 窄屏（<360px）靠 flex-wrap 整项换行 + 窄档间距微调，标签 nowrap 防截断。
*/
function ytproAbLegacy(){
  return localStorage.getItem("ytpro_ab_legacy") == "1";
}

/*7 个 stroke 图标（inner path/rect，经 ytproAbIcon 包成 24×24 svg）。画中画
矩形下边沿与外框留 3px 间距不重叠；下载沿用原 downBtn 几何（下划线 rect 为
实心，是它的标识性墨迹）。*/
var YTPRO_AB_INNER={
fav:'<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>',
down:'<path d="M16.59 9H15V4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5H7.41a1 1 0 0 0-.7 1.7l4.59 4.59a1 1 0 0 0 1.42 0l4.59-4.59a1 1 0 0 0-.72-1.7Z"/><rect x="5" y="17.2" width="14" height="1.8" rx="0.9" fill="currentColor" stroke="none"/>',
link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98"/><path d="M15.41 6.51l-6.82 3.98"/>',
pip:'<rect x="2.5" y="4.5" width="19" height="15" rx="2"/><rect x="12" y="12" width="7" height="4.5" rx="1"/>',
open:'<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/>',
crop:'<path d="M6.13 1L6 16a2 2 0 0 0 2 2h15"/><path d="M1 6.13L16 6a2 2 0 0 1 2 2v15"/>',
speed:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
/*Gemini 星形（曲线四角星），path 取自原生 YouChat 入口按钮（you-chat-entrypoint-button）实测 SVG。*/
summarize:'<path d="M1 12c6.075 0 11 4.925 11 11 0-6.075 4.925-11 11-11-6.075 0-11-4.925-11-11 0 6.075-4.925 11-11 11z"/>'
};

function ytproAbIcon(inner){
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+inner+'</svg>';
}

/*静态样式表：注入一次，判重。所有视觉令牌的唯一来源（图标 24px 在此锁定）。*/
function ytproAbStyle(){
  if(document.getElementById("ytproAbStyle")){ return; }
  var p=ytproUiTokens();
  var ghost=p.ghost;
  var abText=p.text;
  var st=document.createElement("style");
  st.id="ytproAbStyle";
  st.textContent=
    "#ytproMainDivE .ytpro-ab{display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;margin:0;padding:4px 8px;border-radius:0;box-sizing:border-box;overflow:visible;width:100%;}"
    +".ytpro-ab-btn{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-flex:0 1 auto;flex:0 1 auto;min-height:48px;min-width:48px;max-width:100%;padding:0 10px;margin:0 6px 6px 0;border-radius:24px;box-sizing:border-box;background:"+ghost+";color:"+abText+";border:1px solid "+p.outline+";font-size:12px;line-height:16px;font-weight:500;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent;}"
    +".ytpro-ab-btn svg{display:block;width:24px;height:24px;-webkit-flex:0 0 24px;flex:0 0 24px;}"
    +".ytpro-ab-btn span{margin-left:6px;}"
    +".ytpro-ab-btn:active{opacity:.7;}"
    /*键盘焦点可见（2026-12-01）：操作条可 Tab 到达，焦点不能只有颜色变化。*/
    +".ytpro-ab-btn:focus{outline:2px solid "+abText+";outline-offset:2px;}";
  document.head.appendChild(st);
}

/*操作条项构建：icon 常量键（YTPRO_AB_INNER.*）、可见标签、aria-label 全语义。
2026-12-01：补 tabindex 与 Enter/Space 键处理，使操作项可键盘操作。
2026-12-13：去掉 primary 参数与实底样式——8 个按钮统一半透明底 + 描边。*/
function ytproAbItem(inner,label,aria){
  var b=document.createElement("div");
  b.className="ytpro-ab-btn";
  b.setAttribute("role","button");
  b.setAttribute("tabindex","0");
  if(aria){ b.setAttribute("aria-label",aria); }
  b.innerHTML=ytproAbIcon(inner)+'<span>'+label+'</span>';
  b.addEventListener("keydown",function(e){
    var k=e.key;
    var code=e.keyCode||e.which;
    var isEnter=(k==="Enter" || code===13);
    var isSpace=(k===" " || k==="Spacebar" || code===32);
    if(isEnter || isSpace){
      e.preventDefault(); /*阻止 Space 触发页面滚动*/
      try{ b.click(); }catch(err){}
    }
  });
  return b;
}

/*云端播放列表通过当前 YouTube 页面会话请求，不持久化授权数据。*/
var YTPRO_PLAYLIST_ENDPOINT="/youtubei/v1/";
var YTPRO_PLAYLIST_FETCH=window.fetch.bind(window);
function ytproPlaylistOrigin(){
  try{ if(window.location && window.location.origin && window.location.origin!=="null"){ return window.location.origin; } }catch(e){}
  return "https://www.youtube.com";
}
function ytproPlaylistConfig(){
  var cfg=null;
  try{ if(window.ytcfg && typeof window.ytcfg.get==="function"){ cfg=window.ytcfg; } }catch(e){}
  var data=cfg && cfg.data_ ? cfg.data_ : {};
  var context=cfg && typeof cfg.get==="function" ? cfg.get("INNERTUBE_CONTEXT") : null;
  var key=cfg && typeof cfg.get==="function" ? cfg.get("INNERTUBE_API_KEY") : null;
  var version=cfg && typeof cfg.get==="function" ? cfg.get("INNERTUBE_CLIENT_VERSION") : null;
  var clientNameNum=cfg && typeof cfg.get==="function" ? cfg.get("INNERTUBE_CONTEXT_CLIENT_NAME") : null;
  if(!context){ context=data.INNERTUBE_CONTEXT; }
  if(!key){ key=data.INNERTUBE_API_KEY; }
  if(!version){ version=data.INNERTUBE_CLIENT_VERSION; }
  if(!clientNameNum){ clientNameNum=data.INNERTUBE_CONTEXT_CLIENT_NAME; }
  var sessionIndex=cfg && typeof cfg.get==="function" ? cfg.get("SESSION_INDEX") : null;
  if(sessionIndex==null){ sessionIndex=data.SESSION_INDEX; }
  if(!context || !key || !version){ throw new Error("YouTube 页面配置不可用，请刷新页面后重试"); }
  var copy=JSON.parse(JSON.stringify(context));
  copy.client=copy.client||{};
  copy.client.clientName=copy.client.clientName||"WEB";
  copy.client.clientVersion=version;
  var clientName=String(clientNameNum||1);
  return {context:copy,key:String(key),version:String(version),clientName:clientName,authUser:String(sessionIndex||0)};
}
function ytproPlaylistCookieFromString(cookie,name){
  var parts=String(cookie||"").split(";");
  for(var i=0;i<parts.length;i++){
    var p=parts[i].trim();
    var eq=p.indexOf("=");
    if(eq>=0 && p.slice(0,eq).trim()===name){ return p.slice(eq+1).trim(); }
  }
  return "";
}
function ytproPlaylistCookie(name){
  return ytproPlaylistCookieFromString(document.cookie,name);
}
function ytproPlaylistAuthorization(){
  var cookie="";
  try{ if(window.Android && typeof Android.getAllCookies==="function"){ cookie=Android.getAllCookies(ytproPlaylistOrigin())||""; } }catch(e){}
  var secret=ytproPlaylistCookieFromString(cookie,"SAPISID") || ytproPlaylistCookieFromString(cookie,"__Secure-3PAPISID") || ytproPlaylistCookie("SAPISID") || ytproPlaylistCookie("__Secure-3PAPISID");
  if(!secret){ return Promise.reject(new Error("请先登录 YouTube 账号，然后重试")); }
  if(!window.crypto || !window.crypto.subtle || typeof TextEncoder==="undefined"){
    return Promise.reject(new Error("当前 WebView 不支持 YouTube 会话授权"));
  }
  var timestamp=Math.floor(Date.now()/1000);
  var origin=ytproPlaylistOrigin();
  var bytes=new TextEncoder().encode(timestamp+" "+secret+" "+origin);
  return window.crypto.subtle.digest("SHA-1",bytes).then(function(hash){
    var hex="";
    new Uint8Array(hash).forEach(function(b){ hex+=("0"+b.toString(16)).slice(-2); });
    return "SAPISIDHASH "+timestamp+"_"+hex;
  });
}
function ytproPlaylistPost(endpoint,payload){
  var cfg;
  try{ cfg=ytproPlaylistConfig(); }catch(e){ return Promise.reject(e); }
  return ytproPlaylistAuthorization().then(function(auth){
    payload.context=cfg.context;
    var origin=ytproPlaylistOrigin();
    var reqUrl=origin+YTPRO_PLAYLIST_ENDPOINT+endpoint+"?key="+encodeURIComponent(cfg.key)+"&prettyPrint=false";
    var reqBody=JSON.stringify(payload);
    return YTPRO_PLAYLIST_FETCH(reqUrl,{
      method:"POST",credentials:"include",headers:{
        "Content-Type":"application/json","Authorization":auth,
        "X-Origin":origin,"X-Goog-AuthUser":cfg.authUser||"0",
        "X-Youtube-Client-Name":cfg.clientName,"X-Youtube-Client-Version":cfg.version
      },body:reqBody
    });
  }).then(function(response){
    if(!response.ok){
      return response.text().then(function(errTxt){
        throw new Error(response.status===401 || response.status===403 ? "YouTube 会话已失效，请重新登录后重试" : "YouTube 请求失败（"+response.status+"）");
      });
    }
    return response.json();
  }).then(function(data){
    if(data && (data.error || data.status==="STATUS_FAILED")){ throw new Error("YouTube 拒绝了此操作，请重新加载后重试"); }
    return data;
  });
}
function ytproPlaylistText(value){
  if(typeof value==="string"){ return value; }
  if(!value){ return ""; }
  if(value.simpleText){ return value.simpleText; }
  if(value.runs){ return value.runs.map(function(run){ return run.text||""; }).join(""); }
  return "";
}
function ytproPlaylistWalk(value,visit){
  if(!value || typeof value!=="object"){ return; }
  if(Array.isArray(value)){
    value.forEach(function(item){ ytproPlaylistWalk(item,visit); });
    return;
  }
  Object.keys(value).forEach(function(key){
    var child=value[key];
    visit(key,child);
    if(child && typeof child==="object"){ ytproPlaylistWalk(child,visit); }
  });
}
function ytproPlaylistReadAccount(){
  return ytproPlaylistPost("browse",{browseId:"FEplaylist_aggregation"}).then(function(data){
    var found={};
    ytproPlaylistWalk(data,function(key,obj){
      if(key!=="gridPlaylistRenderer" && key!=="playlistRenderer" && key!=="lockupViewModel"){ return; }
      if(!obj || typeof obj!=="object"){ return; }
      if(key==="lockupViewModel"){
        var contentType=obj.contentType ||
          (obj.metadata && obj.metadata.lockupMetadataViewModel && obj.metadata.lockupMetadataViewModel.contentType);
        if(contentType && contentType!=="LOCKUP_CONTENT_TYPE_PLAYLIST"){ return; }
      }
      var id=key==="lockupViewModel" ? obj.contentId : obj.playlistId;
      if(!id || id==="WL" || id==="LL" || found[id]){ return; }
      var meta=obj.metadata && obj.metadata.lockupMetadataViewModel;
      var title=key==="lockupViewModel" ? ytproPlaylistText(meta && meta.title && meta.title.content) : ytproPlaylistText(obj.title);
      found[id]={id:id,title:title||"未命名播放列表"};
    });
    return Object.keys(found).map(function(id){ return found[id]; });
  });
}
function ytproPlaylistReadChoices(videoId){
  return ytproPlaylistPost("playlist/get_add_to_playlist",{videoIds:[videoId],excludeWatchLater:false}).then(function(data){
    var found={};
    ytproPlaylistWalk(data,function(key,obj){
      if(key!=="playlistAddToOptionRenderer" || !obj || !obj.playlistId){ return; }
      var id=obj.playlistId;
      if(id==="WL" || id==="LL" || found[id]){ return; }
      found[id]={id:id,title:ytproPlaylistText(obj.title)||"未命名播放列表",contains:obj.containsSelectedVideos==="ALL"};
    });
    return Object.keys(found).map(function(id){ return found[id]; });
  });
}
/*根据 ytproPlaylistReadChoices 返回的列表，计算当前视频是否已加入至少一个自定义播放列表。*/
function ytproPlaylistComputeSaved(lists){
  if(!lists || !lists.length){ return false; }
  for(var i=0;i<lists.length;i++){
    if(lists[i] && lists[i].contains){ return true; }
  }
  return false;
}
function ytproPlaylistVideoId(){
  try{
    var id=new URLSearchParams(window.location.search).get("v");
    if(id){ return id; }
    var m=window.location.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : "";
  }catch(e){ return ""; }
}
function ytproPlaylistEscape(value){
  return String(value||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;").replace(/'/g,"&#39;");
}
function ytproPlaylistShowMessage(root,text,isError){
  var status=root.querySelector("[data-playlist-status]");
  if(status){ status.textContent=text||""; status.style.color=isError ? "#e53935" : ""; }
  var retry=root.querySelector("[data-playlist-retry]");
  if(retry){ retry.style.display=isError ? "block" : "none"; }
}
function ytproPlaylistCurrentLists(root){
  var result=[];
  var nodes=root.querySelectorAll("[data-playlist-id]");
  for(var i=0;i<nodes.length;i++){
    var node=nodes[i];
    var titleNode=node.querySelector("span");
    result.push({
      id:node.getAttribute("data-playlist-id")||"",
      title:titleNode ? titleNode.textContent : "未命名播放列表",
      contains:node.getAttribute("data-contained")==="1"
    });
  }
  return result;
}
function ytproPlaylistMergeCreated(lists,created){
  var result=(lists||[]).slice();
  if(!created || !created.id){ return result; }
  for(var i=0;i<result.length;i++){
    if(result[i] && result[i].id===created.id){ return result; }
  }
  result.push(created);
  return result;
}
function ytproPlaylistRender(root,lists,mode){
  var host=root.querySelector("[data-playlist-list]");
  if(!host){ return; }
  if(!lists.length){ host.innerHTML='<div class="ytpro-playlist-empty">暂无播放列表</div>'; return; }
  host.innerHTML=lists.map(function(item){
    var state=mode==="select" ? (item.contains ? "已包含" : "加入") : "";
    var tag=mode==="select" ? "button" : "div";
    var type=mode==="select" ? ' type="button"' : "";
    return '<'+tag+type+' class="ytpro-playlist-item'+(mode==="select" ? "" : " ytpro-playlist-static")+'" data-playlist-id="'+ytproPlaylistEscape(item.id)+'" data-contained="'+(item.contains?"1":"0")+'"><span>'+ytproPlaylistEscape(item.title)+'</span><span class="ytpro-playlist-state">'+state+'</span></'+tag+'>';
  }).join("");
}
function ytproPlaylistOpen(mode,videoId){
  var old=document.getElementById("ytproPlaylistPanel");
  if(old){ old.remove(); }
  var tk=ytproUiTokens();
  var root=document.createElement("div");
  root.id="ytproPlaylistPanel";
  root.setAttribute("role","dialog");
  root.setAttribute("aria-modal","true");
  root.innerHTML='<style>#ytproPlaylistPanel{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;background:'+tk.scrim+';display:flex;align-items:flex-end;justify-content:center;color:'+tk.text+';font-family:Roboto,Arial,sans-serif}#ytproPlaylistPanel *{box-sizing:border-box}#ytproPlaylistPanel .ytpro-playlist-sheet{width:100%;max-width:560px;max-height:88%;display:flex;flex-direction:column;background:'+tk.bg+';border-radius:24px 24px 0 0;overflow:hidden;padding-bottom:12px}#ytproPlaylistPanel .ytpro-playlist-head{height:56px;flex:0 0 56px;display:flex;align-items:center;padding:0 16px;border-bottom:1px solid '+tk.outline+'}#ytproPlaylistPanel .ytpro-playlist-title{font-size:17px;font-weight:600;flex:1}#ytproPlaylistPanel .ytpro-playlist-close{border:0;background:transparent;color:'+tk.text+';font-size:24px;width:40px;height:40px}#ytproPlaylistPanel .ytpro-playlist-body{overflow:auto;padding:16px;-webkit-overflow-scrolling:touch}#ytproPlaylistPanel .ytpro-playlist-status{font-size:13px;color:'+tk.sub+';min-height:20px;margin:0 0 8px}#ytproPlaylistPanel .ytpro-playlist-item{width:100%;min-height:52px;display:flex;align-items:center;justify-content:space-between;text-align:left;border:0;border-bottom:1px solid '+tk.outline+';background:transparent;color:'+tk.text+';font-size:15px;padding:8px 4px}#ytproPlaylistPanel .ytpro-playlist-state{color:'+tk.sub+';margin-left:12px;font-size:13px}#ytproPlaylistPanel .ytpro-playlist-empty{padding:20px 4px;color:'+tk.sub+'}#ytproPlaylistPanel .ytpro-playlist-form{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap}#ytproPlaylistPanel input,#ytproPlaylistPanel select{height:44px;border:0;border-radius:12px;background:'+tk.raised+';color:'+tk.text+';padding:0 12px;font-size:14px}#ytproPlaylistPanel input{flex:1 1 160px;min-width:120px}#ytproPlaylistPanel select{flex:1 1 110px}#ytproPlaylistPanel .ytpro-playlist-create{height:44px;border:0;border-radius:12px;background:'+tk.solid+';color:'+tk.solidFg+';padding:0 16px;font-weight:600}</style><section class="ytpro-playlist-sheet"><header class="ytpro-playlist-head"><b class="ytpro-playlist-title">'+(mode==="select"?"保存到播放列表":"我的播放列表")+'</b><button type="button" class="ytpro-playlist-close" aria-label="关闭">×</button></header><div class="ytpro-playlist-body"><div class="ytpro-playlist-status" data-playlist-status>正在读取播放列表…</div><button type="button" data-playlist-retry style="display:none">重新加载</button><div data-playlist-list></div><form class="ytpro-playlist-form"><input name="title" maxlength="150" placeholder="新播放列表名称" aria-label="新播放列表名称"><select name="privacy" aria-label="隐私"><option value="PRIVATE">私人</option><option value="UNLISTED">不公开</option><option value="PUBLIC">公开</option></select><button class="ytpro-playlist-create" type="submit">创建</button></form></div></section>';
  var fsEl=document.fullscreenElement||document.webkitFullscreenElement;
  (fsEl||document.body).appendChild(root);
  function close(){ if(root.parentNode){ root.remove(); } }
  root.querySelector(".ytpro-playlist-close").addEventListener("click",close);
  root.querySelector("[data-playlist-retry]").addEventListener("click",function(){
    ytproPlaylistShowMessage(root,"正在重新加载…",false);
    (mode==="select" ? ytproPlaylistReadChoices(videoId) : ytproPlaylistReadAccount()).then(function(lists){
      ytproPlaylistRender(root,lists,mode);
      ytproPlaylistShowMessage(root,"",false);
    }).catch(function(err){ ytproPlaylistShowMessage(root,err.message||"读取失败，请重试",true); });
  });
  root.addEventListener("click",function(ev){ if(ev.target===root){ close(); } });
  root.querySelector(".ytpro-playlist-form").addEventListener("submit",function(ev){
    ev.preventDefault();
    var form=ev.currentTarget;
    var input=form.elements.title;
    var title=input.value.trim();
    if(!title){ ytproPlaylistShowMessage(root,"请输入播放列表名称",true); return; }
    var submit=form.querySelector("button");
    submit.disabled=true;
    ytproPlaylistShowMessage(root,"正在创建…",false);
    var payload={title:title,privacyStatus:form.elements.privacy.value};
    var createdItem=null;
    ytproPlaylistPost("playlist/create",payload).then(function(data){
      if(!data.playlistId){ throw new Error("YouTube 未返回新播放列表信息，请重新加载列表"); }
      input.value="";
      createdItem={id:data.playlistId,title:title,contains:false};
      if(mode==="select"){
        ytproPlaylistRender(root,ytproPlaylistMergeCreated(ytproPlaylistCurrentLists(root),createdItem),mode);
        ytproPlaylistShowMessage(root,"播放列表已创建，正在刷新…",false);
        return ytproPlaylistReadChoices(videoId).then(function(lists){
          return ytproPlaylistMergeCreated(lists,createdItem);
        });
      }
      return ytproPlaylistReadAccount();
    }).then(function(lists){
      ytproPlaylistRender(root,lists,mode);
      if(mode==="select"){ ytproWatchSaveButtonSync(ytproPlaylistComputeSaved(lists)); }
      ytproPlaylistShowMessage(root,"播放列表已创建",false);
    }).catch(function(err){
      ytproPlaylistShowMessage(root,createdItem?"播放列表已创建，但列表刷新失败，请重试":(err.message||"创建失败，请重试"),true);
    }).then(function(){ submit.disabled=false; });
  });
  root.querySelector("[data-playlist-list]").addEventListener("click",function(ev){
    var button=ev.target.closest("[data-playlist-id]");
    if(!button || mode!=="select" || button.disabled){ return; }
    var id=button.getAttribute("data-playlist-id");
    var wasContained=button.getAttribute("data-contained")==="1";
    button.disabled=true;
    ytproPlaylistShowMessage(root,wasContained?"正在移出…":"正在加入…",false);
    var action=wasContained ? {action:"ACTION_REMOVE_VIDEO_BY_VIDEO_ID",removedVideoId:videoId} : {action:"ACTION_ADD_VIDEO",addedVideoId:videoId};
    ytproPlaylistPost("browse/edit_playlist",{playlistId:id,actions:[action]}).then(function(data){
      if(data && (data.error || data.status==="STATUS_FAILED")){ throw new Error("YouTube 拒绝了此操作，请重新加载后重试"); }
      return ytproPlaylistReadChoices(videoId);
    }).then(function(lists){
      ytproPlaylistRender(root,lists,mode);
      ytproWatchSaveButtonSync(ytproPlaylistComputeSaved(lists));
      ytproPlaylistShowMessage(root,wasContained?"已从播放列表移除":"已加入播放列表",false);
    }).catch(function(err){
      button.disabled=false;
      ytproPlaylistShowMessage(root,err.message||"操作失败，请重新加载",true);
    });
  });
  if(mode==="select" && !videoId){
    ytproPlaylistShowMessage(root,"未能识别当前视频",true);
    return;
  }
  (mode==="select" ? ytproPlaylistReadChoices(videoId) : ytproPlaylistReadAccount()).then(function(lists){
    ytproPlaylistRender(root,lists,mode);
    if(mode==="select"){ ytproWatchSaveButtonSync(ytproPlaylistComputeSaved(lists)); }
    ytproPlaylistShowMessage(root,"",false);
  }).catch(function(err){ ytproPlaylistShowMessage(root,err.message||"读取失败，请重试",true); });
}
function ytproPlaylistRefreshButton(btn){
  if(btn){ btn.addEventListener("click",function(){ ytproPlaylistOpen("select",ytproPlaylistVideoId()); }); }
}

/*YouChat（Gemini 视频总结/提问）拦截与探测模块（里程碑1：纯观察验证，不修改任何请求）。
链路依据：get_panel 接口逆向 Schema——POST /youtubei/v1/get_panel，continuation 令牌驱动多轮。
拦截器叠加在现有 fetch 劫持（freezeHome）之上：先调用原链路，再旁路观察响应。*/
/*路径 C 发送用的原 fetch 引用：在下方拦截器安装前绑定，
使 YTPro 自发请求不经过观察器，避免指标重复计数。*/
var YTPRO_YC_FETCH=window.fetch.bind(window);

var ytproYouChat=(function(){
  var state={
    panelResponseCount:0,   /*累计捕获的 get_panel 响应数（观察指标）*/
    lastPanelData:null,     /*最近一次响应原文（供后续里程碑使用）*/
    lastContinuation:null,  /*最近一次请求中的 continuation*/
    lastClientMessageId:null,
    buttonFound:false,     /*原生提问按钮最近一次探测结果*/
    panelOpen:false        /*原生提问面板是否处于展开状态*/
  };

  /*判定是否 watch 页（与 ytproWatchSaveClick 同源逻辑）*/
  function isWatchPage(){
    return window.location.href.indexOf("youtube.com/watch")>=0;
  }

  /*提取 get_panel 请求体中的关键字段（continuation / clientMessageId / playerOffsetMs）*/
  function captureRequestBody(url,input,init){
    try{
      var body=null;
      if(init && init.body){ body=init.body; }
      else if(input && input.body){ body=input.body; }
      if(typeof body!=="string" || body.indexOf("inputComposerFormData")<0){ return; }
      var parsed=JSON.parse(body);
      var form=parsed && parsed.formData && parsed.formData.inputComposerFormData;
      if(!form){ return; }
      state.lastContinuation=parsed.continuation||null;
      state.lastClientMessageId=form.clientMessageId||null;
      ytproYouChatLog("捕获提问请求: clientMessageId="+form.clientMessageId+" playerOffsetMs="+form.playerOffsetMs+(form.previousClientMessageId?" 追问(上一轮="+form.previousClientMessageId+")":""));
    }catch(e){}
  }

  /*解析 get_panel 响应：提取 AI 回答与 chips（路径见 Schema 3.2-3.4）*/
  function captureResponseBody(data){
    state.panelResponseCount++;
    state.lastPanelData=data;
    try{
      var ops=data && data.onResponseReceivedCommand && data.onResponseReceivedCommand.listMutationCommand && data.onResponseReceivedCommand.listMutationCommand.operations && data.onResponseReceivedCommand.listMutationCommand.operations.operations;
      if(ops && ops.length){
        for(var i=0;i<ops.length;i++){
          var contents=ops[i].insertItemSectionContent && ops[i].insertItemSectionContent.contents;
          if(!contents){ continue; }
          for(var j=0;j<contents.length;j++){
            var item=contents[j];
            if(item.youChatItemViewModel && item.youChatItemViewModel.text && item.youChatItemViewModel.text.content){
              ytproYouChatLog("AI 回答: "+String(item.youChatItemViewModel.text.content).slice(0,60)+(item.youChatItemViewModel.text.content.length>60?"…":""));
            }
            if(item.youChatItemViewModel && item.youChatItemViewModel.chipsData && item.youChatItemViewModel.chipsData.chipData){
              ytproYouChatLog("推荐追问 chips: "+item.youChatItemViewModel.chipsData.chipData.length+" 条");
            }
          }
        }
      }
    }catch(e){}
  }

  function ytproYouChatLog(msg){
    try{ console.log("[ytproYouChat] "+msg); }catch(e){}
  }

  /*fetch 拦截：叠加在现有劫持之上（不修改请求，仅旁路观察）*/
  var _ycFetch=window.fetch.bind(window);
  window.fetch=function(input,init){
    try{
      var u=(typeof input==="string")?input:(input && input.url ? input.url:"");
      if(u.indexOf("/youtubei/v1/get_panel")>=0){
        captureRequestBody(u,input,init);
        return _ycFetch(input,init).then(function(resp){
          try{
            if(resp && typeof resp.clone==="function"){
              resp.clone().json().then(captureResponseBody).catch(function(){});
            }
          }catch(e){}
          return resp;
        });
      }
    }catch(e){}
    return _ycFetch(input,init);
  };

  /*XHR 旁路观察（2026-12-21）：mweb 的 Innertube 请求可能走 XHR 而非 fetch，
  fetch 拦截器收不到。这里只旁路读响应（不改请求、不阻断），供观察指标；
  与下方路径 C 的 YTPRO_YC_FETCH 发送链互不干扰。URL 在 open 阶段记录。*/
  var _ycXhrOpen=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(method,url){
    try{ this._ycUrl=url; }catch(e){}
    return _ycXhrOpen.apply(this,arguments);
  };
  var _ycXhrSend=XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send=function(body){
    try{
      var url=String(this._ycUrl||"");
      if(url.indexOf("/youtubei/v1/get_panel")>=0){
        this.addEventListener("load",function(){
          try{
            var t=this.responseType===""||this.responseType==="text" ? this.responseText : null;
            if(t){ captureResponseBody(JSON.parse(t)); }
          }catch(e){}
        });
      }
    }catch(e){}
    return _ycXhrSend.apply(this,arguments);
  };

  /*探测原生提问按钮（渲染晚于导航，调用方带延时重试）*/
  function probeButton(){
    try{ ytproYouChatBtnSync(); }catch(e){}
    if(!isWatchPage()){ return; }
    var btn=document.querySelector("button-view-model.you-chat-entrypoint-button");
    var found=!!btn;
    if(found!==state.buttonFound){
      state.buttonFound=found;
      ytproYouChatLog(found?"原生提问按钮存在（账号已登录且灰度已开）":"原生提问按钮不存在（未登录或未灰度）");
    }
  }

  /*探测原生提问面板展开状态：
    ytd-engagement-panel-section-list-renderer[target-id] 且 visibility=ENGAGEMENT_PANEL_VISIBILITY_EXPANDED。
    target-id 与 Schema 的 panelIdentifier 一致（PAyouchat），仅记录，不点击。*/
  function probePanelOpen(){
    if(!isWatchPage()){ return; }
    var panels=document.querySelectorAll("ytd-engagement-panel-section-list-renderer[target-id]");
    var open=false;
    for(var i=0;i<panels.length;i++){
      if(panels[i].getAttribute("visibility")==="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"){
        open=true;
        break;
      }
    }
    if(open!==state.panelOpen){
      state.panelOpen=open;
      ytproYouChatLog(open?"提问面板已展开":"提问面板已关闭");
    }
  }

  /*导航完成后带延时探测（按钮渲染晚于 yt-navigate-finish，与 ytproNoAutoplay 同模式）*/
  window.addEventListener("yt-navigate-finish",function(){
    setTimeout(probeButton,500);
    setTimeout(probeButton,1500);
    setTimeout(probePanelOpen,500);
    setTimeout(probePanelOpen,1500);
  });
  setTimeout(probeButton,800);
  setTimeout(probePanelOpen,800);

  return {
    probe:probeButton,
    probePanel:probePanelOpen,
    getState:function(){
      return {
        buttonFound:state.buttonFound,
        panelOpen:state.panelOpen,
        panelResponseCount:state.panelResponseCount,
        lastContinuation:state.lastContinuation,
        lastClientMessageId:state.lastClientMessageId
      };
    }
  };
})();

/*路径 C：自建 get_panel 请求链（依据 YouChat实机抓包分析 Schema），
发送用上方 YTPRO_YC_FETCH（拦截器安装前绑定的原 fetch 引用）。
整体 ES5：老 WebView 语法兼容（AGENTS.md §2.3）。*/

function ytproYouChatToast(msg){
  try{ Android.showToast(msg); return; }catch(e){}
  ytproYouChatLog("toast: "+msg);
}

/*登录判定与播放列表面板同源：SAPISID / __Secure-3PAPISID 任一存在即视为已登录。*/
function ytproYouChatReady(){
  var cookie="";
  try{ if(window.Android && typeof Android.getAllCookies==="function"){ cookie=Android.getAllCookies(ytproPlaylistOrigin())||""; } }catch(e){}
  var secret=ytproPlaylistCookieFromString(cookie,"SAPISID") || ytproPlaylistCookieFromString(cookie,"__Secure-3PAPISID")
    || ytproPlaylistCookie("SAPISID") || ytproPlaylistCookie("__Secure-3PAPISID");
  if(!secret){ return {ok:false,reason:"notlogin"}; }
  try{ ytproPlaylistConfig(); }catch(e){ return {ok:false,reason:"nocontext"}; }
  if(!ytproYouChatFirstContinuation()){ return {ok:false,reason:"nocontinuation"}; }
  return {ok:true};
}

/*首轮 continuation：ytInitialData 里与 PAyouchat 面板关联的 kta- token。
筛选依据实机抓包（阶段三）：token 为 base64url 变体，解码后含 "youchat" 标识。*/
function ytproYouChatFirstContinuation(){
  try{
    var data=window.ytInitialData;
    if(!data){ return null; }
    var tokens=[];
    JSON.stringify(data,function(key,val){
      if(typeof val==="string" && val.indexOf("kta-")===0 && tokens.indexOf(val)<0){ tokens.push(val); }
      return val;
    });
    for(var i=0;i<tokens.length;i++){
      if(ytproYouChatTokenHasYouchat(tokens[i])){ return tokens[i]; }
    }
  }catch(e){}
  return null;
}
function ytproYouChatTokenHasYouchat(token){
  try{
    var b64=token.slice(4).replace(/-/g,"+").replace(/_/g,"/");
    while(b64.length%4){ b64+="="; }
    return window.atob(b64).indexOf("youchat")>=0;
  }catch(e){ return false; }
}

function ytproYouChatSend(text,continuation){
  var cfg=ytproPlaylistConfig();
  var copy=JSON.parse(JSON.stringify(cfg.context));
  var video=null;
  try{ video=document.querySelector("video"); }catch(e){}
  var offset="0";
  if(video && isFinite(video.currentTime)){ offset=String(Math.floor(video.currentTime*1000)); }
  var body={
    context:copy,
    continuation:continuation,
    formData:{
      inputComposerFormData:{
        clientMessageId:"youchat-"+Date.now(),
        playerOffsetMs:offset,
        userInputText:text
      }
    }
  };
  var url=ytproPlaylistOrigin()+"/youtubei/v1/get_panel?key="+encodeURIComponent(cfg.key)+"&prettyPrint=false";
  return YTPRO_YC_FETCH(url,{
    method:"POST",
    credentials:"include",
    headers:{
      "Content-Type":"application/json",
      "X-Youtube-Client-Name":cfg.clientName,
      "X-Youtube-Client-Version":cfg.version,
      "X-Goog-AuthUser":cfg.authUser
    },
    body:JSON.stringify(body)
  }).then(function(resp){
    if(!resp.ok){ throw new Error("HTTP "+resp.status); }
    return resp.json();
  });
}

/*响应解析：提取 AI 回答正文与时间戳指令；结构漂移时 answer 为空并标 error。*/
function ytproYouChatParse(data){
  var result={answer:"",runs:[],msgId:null,error:null};
  try{
    var ops=data && data.onResponseReceivedCommand && data.onResponseReceivedCommand.listMutationCommand
      && data.onResponseReceivedCommand.listMutationCommand.operations && data.onResponseReceivedCommand.listMutationCommand.operations.operations;
    if(!ops || !ops.length){ result.error="parse"; return result; }
    for(var i=0;i<ops.length;i++){
      var contents=ops[i].insertItemSectionContent && ops[i].insertItemSectionContent.contents;
      if(!contents){ continue; }
      for(var j=0;j<contents.length;j++){
        var vm=contents[j].youChatItemViewModel;
        if(!vm){ continue; }
        if(vm.id){ result.msgId=vm.id; }
        if(vm.text && typeof vm.text.content==="string" && vm.text.content){ result.answer=vm.text.content; }
        if(vm.text && vm.text.commandRuns && vm.text.commandRuns.length){ result.runs=vm.text.commandRuns; }
      }
    }
    if(!result.answer && !result.runs.length){ result.error="parse"; }
  }catch(e){ result.error="parse"; }
  return result;
}

/*自建底部抽屉面板：结构沿用 ytproPlaylistPanel 的遮罩+sheet 模式。
渲染全部用 DOM 构建，AI 回答不进 innerHTML（XSS 边界）。*/
function ytproYouChatPanel(prefill){
  var root=document.getElementById("ytproYouChatPanel");
  if(root){ root.remove(); }
  var tk=ytproUiTokens();
  root=document.createElement("div");
  root.id="ytproYouChatPanel";
  var style=document.createElement("style");
  style.textContent=""
    +"#ytproYouChatPanel{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;background:"+tk.scrim+";display:flex;align-items:flex-end;justify-content:center;color:"+tk.text+";font-family:Roboto,Arial,sans-serif;}"
    +"#ytproYouChatPanel *{box-sizing:border-box;}"
    +"#ytproYouChatPanel .yc-sheet{width:100%;max-width:560px;max-height:88%;display:flex;flex-direction:column;background:"+tk.bg+";border-radius:24px 24px 0 0;overflow:hidden;}"
    +"#ytproYouChatPanel .yc-head{height:56px;flex:0 0 56px;display:flex;align-items:center;padding:0 16px;border-bottom:1px solid "+tk.outline+";}"
    +"#ytproYouChatPanel .yc-title{font-size:17px;font-weight:600;flex:1;}"
    +"#ytproYouChatPanel .yc-close{border:0;background:transparent;color:"+tk.text+";font-size:24px;width:40px;height:40px;}"
    +"#ytproYouChatPanel .yc-body{overflow:auto;-webkit-overflow-scrolling:touch;padding:16px;flex:1 1 auto;min-height:120px;}"
    +"#ytproYouChatPanel .yc-q{margin:0 0 12px;padding:10px 12px;border-radius:14px;background:"+tk.raised+";font-size:15px;line-height:1.5;}"
    +"#ytproYouChatPanel .yc-a{font-size:15px;line-height:1.6;}"
    +"#ytproYouChatPanel .yc-a h1,#ytproYouChatPanel .yc-a h2,#ytproYouChatPanel .yc-a h3{font-size:16px;margin:12px 0 6px;}"
    +"#ytproYouChatPanel .yc-a p{margin:0 0 10px;}"
    +"#ytproYouChatPanel .yc-a ul,#ytproYouChatPanel .yc-a ol{margin:0 0 10px;padding-left:22px;}"
    +"#ytproYouChatPanel .yc-a li{margin:4px 0;}"
    +"#ytproYouChatPanel .yc-a code{font-family:monospace;background:"+tk.raised+";border-radius:4px;padding:1px 5px;font-size:13px;}"
    +"#ytproYouChatPanel .yc-a pre{background:"+tk.raised+";border-radius:10px;padding:10px 12px;overflow:auto;margin:0 0 10px;}"
    +"#ytproYouChatPanel .yc-a pre code{background:transparent;padding:0;}"
    +"#ytproYouChatPanel .yc-a a{color:"+tk.text+";text-decoration:underline;}"
    +"#ytproYouChatPanel .yc-a a.yc-ts{font-weight:600;}"
    +"#ytproYouChatPanel .yc-loading{color:"+tk.sub+";font-size:14px;padding:8px 0;}"
    +"#ytproYouChatPanel .yc-input{display:flex;gap:8px;padding:10px 12px 14px;border-top:1px solid "+tk.outline+";flex:0 0 auto;}"
    +"#ytproYouChatPanel .yc-input input{flex:1 1 auto;min-width:0;height:44px;border:1px solid "+tk.outline+";border-radius:14px;background:"+tk.raised+";color:"+tk.text+";padding:0 12px;font-size:14px;}"
    +"#ytproYouChatPanel .yc-input button{height:44px;border:0;border-radius:14px;background:"+tk.solid+";color:"+tk.solidFg+";padding:0 16px;font-size:14px;font-weight:600;flex:0 0 auto;}"
    +"#ytproYouChatPanel .yc-input button:disabled{opacity:.5;}";
  root.appendChild(style);
  var sheet=document.createElement("div");
  sheet.className="yc-sheet";
  var head=document.createElement("div");
  head.className="yc-head";
  var title=document.createElement("b");
  title.className="yc-title";
  title.textContent="询问视频内容";
  var closeBtn=document.createElement("button");
  closeBtn.type="button";
  closeBtn.className="yc-close";
  closeBtn.setAttribute("aria-label","关闭");
  closeBtn.textContent="×";
  head.appendChild(title);head.appendChild(closeBtn);
  sheet.appendChild(head);
  var body=document.createElement("div");
  body.className="yc-body";
  sheet.appendChild(body);
  var inputRow=document.createElement("div");
  inputRow.className="yc-input";
  var input=document.createElement("input");
  input.type="text";
  input.setAttribute("aria-label","问题");
  input.placeholder="输入关于本视频的问题";
  input.value=prefill||"";
  var sendBtn=document.createElement("button");
  sendBtn.type="button";
  sendBtn.textContent="发送";
  inputRow.appendChild(input);inputRow.appendChild(sendBtn);
  sheet.appendChild(inputRow);
  root.appendChild(sheet);
  document.body.appendChild(root);
  root.addEventListener("click",function(e){ if(e.target===root){ root.remove(); } });
  closeBtn.addEventListener("click",function(){ root.remove(); });
  function ask(text){
    body.textContent="";
    var q=document.createElement("div");
    q.className="yc-q";
    q.textContent=text;
    body.appendChild(q);
    var loading=document.createElement("div");
    loading.className="yc-loading";
    loading.textContent="正在生成回答…";
    body.appendChild(loading);
    sendBtn.disabled=true;
    var cont=ytproYouChatFirstContinuation();
    if(!cont){ loading.textContent="当前视频暂不支持 AI 问答"; sendBtn.disabled=false; return; }
    ytproYouChatSend(text,cont).then(function(data){
      var parsed=ytproYouChatParse(data);
      if(parsed.error){ loading.textContent="回答获取失败，请稍后重试"; sendBtn.disabled=false; return; }
      loading.remove();
      var answer=document.createElement("div");
      answer.className="yc-a";
      answer.appendChild(ytproYouChatMarkdown(parsed.answer,parsed.runs));
      body.appendChild(answer);
      body.scrollTop=body.scrollHeight;
      sendBtn.disabled=false;
    }).catch(function(err){
      ytproYouChatLog("send failed: "+(err && err.message ? err.message : err));
      loading.textContent="请求失败，请稍后重试";
      sendBtn.disabled=false;
    });
  }
  sendBtn.addEventListener("click",function(){
    var text=(input.value||"").trim();
    if(text){ ask(text); }
  });
  input.addEventListener("keydown",function(e){
    var k=e.key;
    var code=e.keyCode||e.which;
    if(k==="Enter"||code===13){ e.preventDefault(); sendBtn.click(); }
  });
}

/*轻量 Markdown 渲染（ES5，无依赖）：标题/列表/代码块/加粗/链接/时间戳。
逐行扫描构建 DOM；行内解析用文本切片，AI 内容不经 innerHTML。*/
function ytproYouChatMarkdown(text,runs){
  var frag=document.createDocumentFragment();
  var lines=String(text||"").replace(/\r\n?/g,"\n").split("\n");
  var i=0;
  var listEl=null;
  function closeList(){ listEl=null; }
  while(i<lines.length){
    var line=lines[i];
    if(/^```/.test(line)){
      var codeLines=[];
      i++;
      while(i<lines.length && !/^```/.test(lines[i])){ codeLines.push(lines[i]); i++; }
      i++;
      closeList();
      var pre=document.createElement("pre");
      var code=document.createElement("code");
      code.textContent=codeLines.join("\n");
      pre.appendChild(code);
      frag.appendChild(pre);
      continue;
    }
    var h=line.match(/^(#{1,6})\s+(.*)$/);
    if(h){
      closeList();
      var level=h[1].length; if(level>3){ level=3; }
      var hn=document.createElement("h"+level);
      ytproYouChatInline(hn,h[2],runs);
      frag.appendChild(hn);
      i++;
      continue;
    }
    var ul=line.match(/^[-*]\s+(.*)$/);
    if(ul){
      if(!listEl || listEl.tagName!=="UL"){ closeList(); listEl=document.createElement("ul"); frag.appendChild(listEl); }
      var li1=document.createElement("li");
      ytproYouChatInline(li1,ul[1],runs);
      listEl.appendChild(li1);
      i++;
      continue;
    }
    var ol=line.match(/^\d+[.)]\s+(.*)$/);
    if(ol){
      if(!listEl || listEl.tagName!=="OL"){ closeList(); listEl=document.createElement("ol"); frag.appendChild(listEl); }
      var li2=document.createElement("li");
      ytproYouChatInline(li2,ol[1],runs);
      listEl.appendChild(li2);
      i++;
      continue;
    }
    closeList();
    if(line.trim()===""){ i++; continue; }
    var p=document.createElement("p");
    ytproYouChatInline(p,line,runs);
    frag.appendChild(p);
    i++;
  }
  return frag;
}

/*行内解析：时间戳（commandRuns 区间 + 文本匹配 fallback）、**bold**、
[text](url)、`code`。未识别部分原样输出。*/
function ytproYouChatInline(out,src,runs){
  var text=String(src||"");
  var marks=[];
  if(runs){
    for(var r=0;r<runs.length;r++){
      var cmd=runs[r] && runs[r].onTap && runs[r].onTap.watchEndpoint;
      if(cmd && typeof cmd.startTimeSeconds==="number"
        && typeof runs[r].startIndex==="number" && typeof runs[r].length==="number"){
        marks.push({start:runs[r].startIndex,end:runs[r].startIndex+runs[r].length,sec:cmd.startTimeSeconds});
      }
    }
  }
  var reTs=/(\d{1,2}:)?\d{1,2}:\d{2}/g;
  var mt;
  while((mt=reTs.exec(text))){ marks.push({start:mt.index,end:mt.index+mt[0].length,sec:ytproYouChatParseTs(mt[0])}); }
  marks.sort(function(a,b){ return a.start-b.start; });
  var clean=[];
  var lastEnd=-1;
  for(var c=0;c<marks.length;c++){
    if(marks[c].start>=lastEnd){ clean.push(marks[c]); lastEnd=marks[c].end; }
  }
  var re=/(?:(\*\*)([^*]+)\*\*)|(?:\[([^\]]+)\]\(([^)\s]+)\))|(?:`([^`]+)`)/g;
  var cursor=0;
  var match;
  function pushPlain(end){
    if(end>cursor){ ytproYouChatTextWithTs(out,text.slice(cursor,end),clean); }
  }
  while((match=re.exec(text))){
    if(match.index>cursor){ pushPlain(match.index); }
    if(match[1]!==undefined){
      var b=document.createElement("b");
      ytproYouChatTextWithTs(b,match[2],clean);
      out.appendChild(b);
    }else if(match[3]!==undefined){
      var a=document.createElement("a");
      /*href protocol 白名单（XSS 边界）：AI 回答不可信，
      只允许 http/https/mailto，拒绝 javascript:/data: 等危险协议。
      不合规的链接降级为纯文本。*/
      var href=String(match[4]||"");
      if(/^(https?:|mailto:|\/)/i.test(href)){
        a.href=href;
        a.target="_blank";
        a.rel="noopener noreferrer";
        a.textContent=match[3];
        out.appendChild(a);
      }else{
        out.appendChild(document.createTextNode(match[3]));
      }
    }else{
      var cd=document.createElement("code");
      cd.textContent=match[5];
      out.appendChild(cd);
    }
    cursor=match.index+match[0].length;
  }
  pushPlain(text.length);
}

/*"mm:ss" / "h:mm:ss" → 秒；解析失败返回 0。*/
function ytproYouChatParseTs(ts){
  var parts=String(ts).split(":");
  var sec=0;
  for(var i=0;i<parts.length;i++){
    var n=parseInt(parts[i],10);
    if(isNaN(n)){ return 0; }
    sec=sec*60+n;
  }
  return sec;
}

/*纯文本片段内的时间戳 → 可点链接；点击 seek 视频。*/
function ytproYouChatTextWithTs(out,src,marks){
  var text=String(src||"");
  var cursor=0;
  for(var i=0;i<marks.length;i++){
    var m=marks[i];
    if(m.start>=cursor && m.end<=text.length && m.start<m.end){
      /*commandRuns 是全文绝对索引，逐行解析时会错位；切片不符合
      时间戳格式的一律降级为纯文本，避免生成错误跳转。*/
      var slice=text.slice(m.start,m.end);
      if(!/^((\d{1,2}:)?\d{1,2}:\d{2})$/.test(slice)){ continue; }
      if(m.start>cursor){ out.appendChild(document.createTextNode(text.slice(cursor,m.start))); }
      var a=document.createElement("a");
      a.className="yc-ts";
      a.href="javascript:void(0)";
      a.textContent=text.slice(m.start,m.end);
      a.addEventListener("click",(function(sec){ return function(ev){
        ev.preventDefault();
        try{
          var v=document.querySelector("video");
          if(v){ v.currentTime=sec; }
        }catch(e){}
      };})(m.sec||0));
      out.appendChild(a);
      cursor=m.end;
    }
  }
  if(cursor<text.length){ out.appendChild(document.createTextNode(text.slice(cursor))); }
}

/*YouChat 按钮显隐：watch 页即显示，不依赖原生入口与登录状态。
未登录点击由 ytproYouChatSummarize 给出 toast，不做无反馈的静默跳转。*/
function ytproYouChatBtnSync(){
  var btn=document.getElementById("ytproYouChatBtn");
  if(!btn){ return; }
  var onWatch=window.location.href.indexOf("youtube.com/watch")>=0;
  btn.style.display=onWatch ? "" : "none";
}
/*YouChat 入口（路径 C 优先，路径 B 兜底）：
就绪→打开自建面板并预填问题；未登录→toast；
无 context/continuation→转发点击原生入口（路径 B）；原生入口不存在→toast。*/
function ytproYouChatSummarize(){
  var ready=ytproYouChatReady();
  if(ready.ok){
    ytproYouChatPanel("总结视频");
    return;
  }
  if(ready.reason==="notlogin"){
    ytproYouChatToast("登录 YouTube 后可使用 AI 问答");
    return;
  }
  var entryBtn=document.querySelector("button-view-model.you-chat-entrypoint-button button");
  if(!entryBtn){
    ytproYouChatToast("当前账号暂不支持 YouChat");
    return;
  }
  try{ entryBtn.click(); }catch(e){ return; }
  setTimeout(function(){ ytproYouChatClickSuggestedPrompt(0); },500);
}
function ytproYouChatClickSuggestedPrompt(retry){
  var prompts=document.querySelectorAll("yt-suggested-prompt-view-model button, yt-suggested-prompt-view-model .ytButtonOrAnchorButton");
  var target=null;
  for(var i=0;i<prompts.length;i++){
    var text=(prompts[i].textContent||"").trim();
    if(text==="总结视频"){ target=prompts[i]; break; }
  }
  if(target){
    try{ target.click(); }catch(e){}
    return;
  }
  if(retry<2){
    setTimeout(function(){ ytproYouChatClickSuggestedPrompt(retry+1); },300);
  }
}


/*复用 watch 页原生的「保存到播放列表」按钮：保留原生按钮外观与所在位置，
只在捕获阶段接管点击，打开 YTPro 播放列表面板。后续面板请求沿用现有实现。*/
var YTPRO_WATCH_SAVE_PATH="M19 2H5a2 2 0 00-2 2v16.887c0 1.266 1.382 2.048 2.469 1.399L12 18.366l6.531 3.919c1.087.652 2.469-.131 2.469-1.397V4a2 2 0 00-2-2ZM5 20.233V4h14v16.233l-6.485-3.89-.515-.309-.515.309L5 20.233Z";
/*填充书签图标：只保留外框路径，fill 时整体填充，用于「已保存到播放列表」状态。*/
var YTPRO_WATCH_SAVE_FILLED_PATH="M19 2H5a2 2 0 00-2 2v16.887c0 1.266 1.382 2.048 2.469 1.399L12 18.366l6.531 3.919c1.087.652 2.469-.131 2.469-1.397V4a2 2 0 00-2-2Z";
function ytproIsWatchSaveLabel(label){
  if(!label){ return false; }
  label=String(label).toLowerCase();
  if(label==="保存到播放列表"){ return true; }
  return label.indexOf("save")>=0 && label.indexOf("playlist")>=0;
}
/*恢复历史 4.27 的保存按钮作用域：桌面 ytd-* 与移动 ytm-* 均覆盖。
App 加载 m.youtube.com，必须识别移动版 DOM 才不会丢失 watch 页播放列表入口。*/
var YTPRO_NATIVE_SAVE_SCOPE=[
  "ytd-menu-renderer","ytd-watch-metadata",
  "ytm-slim-video-metadata-section-renderer","watch-below-the-player",
  "ytm-watch"
];
function ytproNativeSaveInScope(el){
  if(!el){ return false; }
  var n=el;
  while(n && n.nodeType===1){
    var tag=(n.tagName||"").toLowerCase();
    for(var i=0;i<YTPRO_NATIVE_SAVE_SCOPE.length;i++){
      if(tag===YTPRO_NATIVE_SAVE_SCOPE[i]){ return true; }
    }
    if(n.classList){
      for(var j=0;j<YTPRO_NATIVE_SAVE_SCOPE.length;j++){
        try{ if(n.classList.contains(YTPRO_NATIVE_SAVE_SCOPE[j])){ return true; } }catch(e){}
      }
    }
    n=n.parentElement;
  }
  return false;
}
function ytproHasAncestorTag(el,tag){
  var p=el;
  while(p && p!==document.body){
    if(p.tagName && String(p.tagName).toLowerCase()===tag){ return true; }
    p=p.parentElement;
  }
  return false;
}
function ytproHasAncestorId(el,id){
  var p=el;
  while(p && p!==document.body){
    if(p.id===id){ return true; }
    p=p.parentElement;
  }
  return false;
}
function ytproFindWatchSaveButton(el){
  var p=el;
  while(p && p!==document.body){
    if(p.id==="ytproSavePlaylistBtn"){ return null; }
    if(p.tagName && String(p.tagName).toLowerCase()==="button"){
      if(ytproIsWatchSaveLabel(p.getAttribute("aria-label"))){
        if(ytproNativeSaveInScope(p)){ return p; }
      }
      var labels=p.querySelectorAll("[aria-label]");
      for(var i=0;i<labels.length;i++){
        if(ytproIsWatchSaveLabel(labels[i].getAttribute("aria-label"))){
          if(ytproNativeSaveInScope(p)){ return p; }
        }
      }
    }
    p=p.parentElement;
  }
  return null;
}
function ytproWatchSaveButton(){
  var bs=document.querySelectorAll("button");
  for(var i=0;i<bs.length;i++){
    if(ytproHasAncestorId(bs[i],"ytproSavePlaylistBtn")){ continue; }
    if(ytproIsWatchSaveLabel(bs[i].getAttribute("aria-label")) || ytproFindWatchSaveButton(bs[i])===bs[i]){
      if(ytproNativeSaveInScope(bs[i])){ return bs[i]; }
    }
  }
  return null;
}
function ytproWatchSaveClick(e){
  if(window.location.href.indexOf("youtube.com/watch")<0){ return; }
  var btn=ytproFindWatchSaveButton(e.target);
  if(!btn){ return; }
  e.preventDefault();
  if(e.stopImmediatePropagation){ e.stopImmediatePropagation(); }else{ e.stopPropagation(); }
  ytproPlaylistOpen("select",ytproPlaylistVideoId());
}
document.addEventListener("click",ytproWatchSaveClick,true);
function ytproWatchSaveButtonSync(saved){
  if(window.location.href.indexOf("youtube.com/watch")<0){ return; }
  var btn=ytproWatchSaveButton();
  if(!btn){ return; }
  if(btn.getAttribute("aria-label")!=="保存到播放列表"){ btn.setAttribute("aria-label","保存到播放列表"); }
  if(btn.getAttribute("title")!=="保存到播放列表"){ btn.setAttribute("title","保存到播放列表"); }
  var icon=btn.querySelector(".ytSpecButtonShapeNextIcon") || btn.querySelector(".yt-spec-button-shape-next__icon");
  if(!icon){ return; }
  var svg=icon.querySelector("svg");
  if(!svg){ return; }
  var isSaved=saved===true;
  var path=isSaved ? YTPRO_WATCH_SAVE_FILLED_PATH : YTPRO_WATCH_SAVE_PATH;
  var inner='<path d="'+path+'"></path>';
  if(svg.innerHTML.replace(/\s+/g,"")!==inner.replace(/\s+/g,"")){ svg.innerHTML=inner; }
  btn.setAttribute("aria-pressed",isSaved ? "true" : "false");
}

/*当前 mweb 操作行没有独立保存按钮，原生保存入口藏在“更多操作”菜单里。
这里在原生操作行“不推荐”与“分享”之间注入一个原生风格按钮，点击打开
YTPro 播放列表面板。*/
function ytproWatchActionButtons(){
  return document.querySelector(".ytCompactifyVideoActionBarViewModelActionButtons")
    || document.querySelector(".slim-video-action-bar-actions");
}
function ytproWatchSaveInsertRef(container){
  if(!container){ return null; }
  var dis=container.querySelector("dislike-button-view-model");
  if(dis && dis.parentNode===container && dis.nextElementSibling){ return dis.nextElementSibling; }
  var share=container.querySelector('button[aria-label="分享"],button[aria-label="共有"],button[aria-label="Share"]');
  if(share){
    var p=share;
    while(p && p.parentNode!==container){ p=p.parentElement; }
    if(p && p.parentNode===container){ return p; }
  }
  var overflow=container.querySelector("yt-overflow-menu-button-view-model");
  if(overflow && overflow.parentNode===container){ return overflow; }
  return null;
}
function ytproWatchSaveTemplate(container){
  if(!container){ return null; }
  var share=container.querySelector('button[aria-label="分享"],button[aria-label="共有"],button[aria-label="Share"]');
  if(share){
    var p=share;
    while(p && p.parentNode!==container){ p=p.parentElement; }
    if(p && p.parentNode===container){ return p; }
  }
  var dis=container.querySelector("dislike-button-view-model");
  if(dis){ return dis; }
  return container.firstElementChild;
}
function ytproBuildWatchSaveButton(container){
  var tmpl=ytproWatchSaveTemplate(container);
  var node=tmpl ? tmpl.cloneNode(true) : null;
  if(!node){
    node=document.createElement("button-view-model");
    node.className="ytSpecButtonViewModelHost ytCompactifyVideoActionBarViewModelActionButton";
    node.innerHTML='<button class="ytSpecButtonShapeNextHost ytSpecButtonShapeNextText ytSpecButtonShapeNextMono ytSpecButtonShapeNextSizeL ytSpecButtonShapeNextIconButton" style="width:auto;padding:0 6px;"><div aria-hidden="true" class="ytSpecButtonShapeNextIcon ytSpecButtonShapeNextElevatedContent"><span class="ytIconWrapperHost" style="width:24px;height:24px;display:block;"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="'+YTPRO_WATCH_SAVE_PATH+'"></path></svg></span></div></button>';
  }
  var dup=node.querySelector("#diskl");
  if(dup){ dup.remove(); }
  node.id="ytproSavePlaylistBtn";
  node.removeAttribute("aria-pressed");
  var btn=node.querySelector("button") || node;
  btn.setAttribute("aria-label","保存到播放列表");
  btn.setAttribute("title","保存到播放列表");
  var icon=btn.querySelector(".ytSpecButtonShapeNextIcon") || btn.querySelector(".yt-spec-button-shape-next__icon");
  if(icon){
    icon.innerHTML='<span class="ytIconWrapperHost" style="width:24px;height:24px;display:block;"><span class="yt-icon-shape ytSpecIconShapeHost"><div style="width:100%;height:100%;display:block;fill:currentcolor;"><svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 0 24 24" width="24" focusable="false" aria-hidden="true" style="pointer-events:none;display:block;width:100%;height:100%;"><path fill="currentColor" d="'+YTPRO_WATCH_SAVE_PATH+'"></path></svg></div></span></span>';
  }
  var oldText=btn.querySelector(".ytpro-watch-save-text");
  if(oldText){ oldText.remove(); }
  btn.addEventListener("click",function(e){
    e.preventDefault();
    e.stopPropagation();
    ytproPlaylistOpen("select",ytproPlaylistVideoId());
  });
  return node;
}
function ytproInjectWatchSaveButton(){
  if(window.location.href.indexOf("youtube.com/watch")<0){ return; }
  var container=ytproWatchActionButtons();
  if(!container){ return; }
  var existing=document.getElementById("ytproSavePlaylistBtn");
  if(existing && existing.parentNode===container && existing.isConnected){
    var ref0=ytproWatchSaveInsertRef(container);
    if(ref0 && existing.nextElementSibling!==ref0){ container.insertBefore(existing,ref0); }
    if(container.classList){ container.classList.remove("ytCompactifyVideoActionBarViewModelUnmeasured"); }
    return;
  }
  if(existing && existing.parentNode){ existing.remove(); }
  var node=ytproBuildWatchSaveButton(container);
  var ref=ytproWatchSaveInsertRef(container);
  if(ref){ container.insertBefore(node,ref); } else { container.appendChild(node); }
  if(container.classList){
    container.classList.remove("ytCompactifyVideoActionBarViewModelUnmeasured");
  }
}

/*宽度分档：<360 窄档（间距收紧），>=600 宽档（预留），其余标准。随 resize /
orientationchange 重算，绑定一次。*/
/*从操作条打开倍速面板：把面板挂到按钮所在容器的上方，避免播放器顶栏错位与 autohide 竞态。*/
function ytproToggleSpeedFromBar(btn){
  var old=document.getElementById("ytproSpeedPanel");
  if(old){ old.remove(); return; }
  var strip=buildSpeedStrip();
  strip.style.position="fixed";
  strip.style.zIndex="2147483647";
  strip.setAttribute("data-mount","bar");
  /*全屏时浏览器只渲染 fullscreenElement 子树，挂 body 不可见；
  挂进全屏元素内（fixed 定位仍按 viewport 取坐标）。*/
  var fsEl=document.fullscreenElement||document.webkitFullscreenElement;
  if(fsEl){ fsEl.appendChild(strip); }else{ document.body.appendChild(strip); }
  var br=btn.getBoundingClientRect();
  var sw=strip.offsetWidth||240, sh=strip.offsetHeight||60;
  var left=Math.max(8,Math.min(br.left+br.width/2-sw/2,(window.innerWidth||document.documentElement.clientWidth)-sw-8));
  var top=br.top-sh-8;
  if(top<8){ top=br.bottom+8; }
  strip.style.left=left+"px";
  strip.style.top=top+"px";
  YTProSpeed.updateLabel(YTProSpeed.current);
}
/*宽度分档已移除（2026-12-13）：操作条改为 flex-wrap 自适应换行，
不按屏宽维护列数；原先的 narrow/std/wide 三档与 data-ab 属性一并删除。*/

/*新模板下的收藏态文案与画面比例文案（aspectMode 逻辑不动，只换展示）。
标签只留「适应/填充/裁剪」：带「比例：」前缀时单个按钮宽 124px，
窄屏换行后每格被挤到 90px 以下会截断。完整语义放 aria-label。*/
function ytproAbAspectText(){
  var m=aspectMode();
  return (m==="fill"?"填充":(m==="crop"?"裁剪":"适应"));
}
function ytproAbAspectAria(){
  var m=aspectMode();
  return "画面比例："+(m==="fill"?"填充":(m==="crop"?"裁剪":"适应"))+"（点击切换）";
}
/*Get Codecs*/
function getYTPROCodecs(){
var t=`<p style="text-align:center;font-size:14px;">此功能为实验性，配置不当可能导致 YTPro 异常。默认启用全部编解码器，点击下方按钮即可切换。</p><br> <vc  style="font-size:14px;">视频编解码器</vc><br>`;

for(var y in YTPROCodecs.video){

var x=YTPROCodecs.video[y];

t+=`<button data-action="setRemoveCodec" data-value="${x}" ${("true" == localStorage.getItem(x)) ? `style="background:${c};color:${dc};"` : "" } >${x}
<svg  ${("true" != localStorage.getItem(x)) ? `style="display:none"` : "" } xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="${dc}"  viewBox="0 0 16 16">
<path d="M10.97 4.97a.75.75 0 0 1 1.07 1.05l-3.99 4.99a.75.75 0 0 1-1.08.02L4.324 8.384a.75.75 0 1 1 1.06-1.06l2.094 2.093 3.473-4.425z"/>
</svg>
</button>`;
}

t+=`<br><br><vc  style="font-size:14px">音频编解码器</vc><br>`
for(var y in YTPROCodecs.audio){

var x=YTPROCodecs.audio[y];

t+=`<button data-action="setRemoveCodec" data-value="${x}" ${("true" == localStorage.getItem(x)) ? `style="background:${c};color:${dc};"` : "" } >${x}
<svg ${("true" != localStorage.getItem(x)) ? `style="display:none"` : "" } xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="${dc}"  viewBox="0 0 16 16">
<path d="M10.97 4.97a.75.75 0 0 1 1.07 1.05l-3.99 4.99a.75.75 0 0 1-1.08.02L4.324 8.384a.75.75 0 1 1 1.06-1.06l2.094 2.093 3.473-4.425z"/>
</svg>
</button>`;
}

t+=`<br><br>
<div class="ytpro-row"><span class="ytpro-lbl">屏蔽 60FPS</span><span class="ytpro-sw" data-action="block_60fps" style="${sttCnf(0,0,"block_60fps")}"><b style="${sttCnf(0,1,"block_60fps")}"></b></span></div> `;

t+=`<br><br><button data-action="done" style="margin-top:10px;width:25%;float:right;text-align:center;background:${c};color:${dc};" >完成</button>`;


return t;

}


function setRemoveCodec(x,y){


if(localStorage[x] == "true"){
localStorage.setItem(x,"false");
y.style.background=isD ? "rgba(255,255,255,.1)" : "rgba(0,0,0,.1)";
y.style.color=c;
y.children[0].style.display="none";
}else{
localStorage.setItem(x,"true");
y.style.background=c;
y.style.color=dc;
y.children[0].style.display="block";
}




}


/*The settings tab*/
async function ytproSettings(){
var tk=ytproUiTokens();
var ytpSet=document.createElement("div");
var ytpSetI=document.createElement("div");
ytpSet.setAttribute("id","settingsprodiv");
ytpSetI.setAttribute("id","ssprodivI");
ytpSet.setAttribute("style",`
height:100%;width:100%;position:fixed;top:0;left:0;
background:${tk.scrim};
z-index:9999;
`);
ytpSet.addEventListener("click",
function(ev){

if(!(ev.target == ytpSetI  || ytpSetI.contains(ev.target))){

history.back();
}
});

ytpSetI.setAttribute("style",`
position:fixed;left:12px;right:12px;top:10%;bottom:12px;
display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;
background:${tk.bg};color:${tk.text};
z-index:99999999999999;border-radius:28px;overflow:hidden;
box-shadow:0 -8px 32px rgba(0,0,0,.45);`);

ytpSetI.innerHTML=`<style>
#settingsprodiv a{color:${tk.text};text-decoration:underline;}
#settingsprodiv *{box-sizing:border-box;}
#ssprodivI .ytpro-sheet-head{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;height:56px;padding:0 8px 0 16px;-webkit-flex:0 0 56px;flex:0 0 56px;border-bottom:1px solid ${tk.outline};}
#ssprodivI .ytpro-sheet-title{font-size:17px;font-weight:600;color:${tk.text};-webkit-flex:1 1 auto;flex:1 1 auto;}
#ssprodivI .ytpro-sheet-ver{font-size:12px;font-weight:400;color:${tk.sub};margin-right:6px;}
#ssprodivI .ytpro-sheet-close{width:40px;height:40px;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;border-radius:20px;color:${tk.text};cursor:pointer;-webkit-tap-highlight-color:transparent;}
#ssprodivI .ytpro-sheet-close:active{background:${tk.ghost};}
#ssprodivI .ytpro-sheet-close:focus{outline:2px solid ${tk.text};outline-offset:-2px;}
#ssprodivI .ytpro-sheet-body{-webkit-flex:1 1 auto;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:16px 16px 20px;}
#ssprodivI .ytpro-group{margin:0 0 20px;}
#ssprodivI .ytpro-group-title{font-size:12px;font-weight:600;color:${tk.sub};margin:0 4px 8px;}
#ssprodivI .ytpro-card{background:${tk.surface};border-radius:20px;overflow:hidden;}
#ssprodivI .ytpro-row{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;width:100%;min-height:56px;padding:12px 16px;font-size:15px;font-weight:400;color:${tk.text};position:relative;}
#ssprodivI .ytpro-row+.ytpro-row{border-top:1px solid ${tk.outline};}
#ssprodivI .ytpro-row-nav{cursor:pointer;-webkit-tap-highlight-color:transparent;}
#ssprodivI .ytpro-row-nav:active{background:${tk.ghost};}
#ssprodivI .ytpro-lbl{-webkit-flex:1 1 auto;flex:1 1 auto;min-width:0;line-height:20px;}
#ssprodivI .ytpro-chev{display:-webkit-flex;display:flex;-webkit-flex:0 0 20px;flex:0 0 20px;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;color:${tk.sub};margin-left:12px;}
#ssprodivI .ytpro-sw{display:block;position:relative;-webkit-flex:0 0 51px;flex:0 0 51px;width:51px;height:31px;border-radius:31px;background:${tk.trackOff};margin-left:12px;cursor:pointer;-webkit-tap-highlight-color:transparent;}
#ssprodivI .ytpro-sw b{display:block;position:absolute;top:2px;right:2px;width:27px;height:27px;border-radius:14px;background:${tk.knobOff};box-shadow:0 1px 2px rgba(0,0,0,.24);}
#ssprodivI .ytpro-val{display:block;-webkit-flex:0 0 auto;flex:0 0 auto;min-width:64px;height:32px;line-height:32px;padding:0 12px;margin-left:12px;border-radius:12px;background:${tk.raised};color:${tk.text};font-size:15px;font-weight:500;text-align:center;cursor:pointer;-webkit-tap-highlight-color:transparent;}
#ssprodivI .ytpro-val:active{opacity:.7;}
#ssprodivI .ytpro-subhead{min-height:44px;padding:14px 16px 4px;font-size:12px;font-weight:600;color:${tk.sub};border-top:1px solid ${tk.outline};}
#ssprodivI .ytpro-row input{display:block;width:100%;height:40px;background:${tk.raised};color:${tk.text};border:0;border-radius:12px;padding:0 12px;font-size:15px;outline:none;}
#ssprodivI .ytpro-row input::placeholder{color:${tk.sub};}
#ssprodivI .ytpro-note{background:${tk.surface};border-radius:20px;padding:14px 16px;font-size:12px;line-height:18px;color:${tk.sub};}
#ssprodivI .ytpro-note b{font-weight:600;color:${tk.text};}
#ssprodivI .ytpro-footer{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;font-size:12px;color:${tk.sub};padding:4px 0 12px;}
#ssprodivI .ytpro-footer svg{margin:0 6px;}
#ssprodivI .disableCodecs{position:absolute;top:56px;left:0;right:0;bottom:0;z-index:3;display:none;overflow-y:auto;-webkit-overflow-scrolling:touch;background:${tk.bg};color:${tk.text};padding:16px;border-radius:0 0 28px 28px;}
#ssprodivI .disableCodecs p,#ssprodivI .disableCodecs vc{display:block;font-size:12px;line-height:18px;color:${tk.sub};margin:0 0 8px;text-align:left;}
#ssprodivI .disableCodecs button{display:block;width:100%;min-height:48px;margin:0 0 8px;padding:0 16px;border:0;border-radius:12px;background:${tk.raised};color:${tk.text};font-size:15px;text-align:left;}
</style>`;
ytpSetI.innerHTML+=`
<div class="ytpro-sheet-head">
<b class="ytpro-sheet-title">设置</b>
<span class="ytpro-sheet-ver">v${YTProVer}</span>
<span class="ytpro-sheet-close" id="ytproSheetClose" role="button" tabindex="0" aria-label="关闭设置">
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
</span>
</div>
<div class="ytpro-sheet-body">
<div class="ytpro-group">
<div class="ytpro-group-title">打开链接</div>
<div class="ytpro-card">
<div class="ytpro-row"><input type="url" placeholder="输入 YouTube 链接" id="ytproUrlInput"></div>
</div>
</div>
<div class="ytpro-group">
<div class="ytpro-group-title">快捷入口</div>
<div class="ytpro-card">
<div class="ytpro-row ytpro-row-nav" data-action="playlists" role="button" tabindex="0"><span class="ytpro-lbl">我的播放列表</span><span class="ytpro-chev"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></div>
<div class="ytpro-row ytpro-row-nav" data-action="checkUpdate" role="button" tabindex="0"><span class="ytpro-lbl">检查更新</span><span class="ytpro-chev"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></div>
</div>
</div>
<div class="ytpro-group">
<div class="ytpro-group-title">播放</div>
<div class="ytpro-card">
<div class="ytpro-row"><span class="ytpro-lbl">关闭自动播放下一个</span><span class="ytpro-sw" data-action="sttCnf" data-value="ytpro_noAutoplay" style="${sttCnf(0,0,"ytpro_noAutoplay")}"><b style="${sttCnf(0,1,"ytpro_noAutoplay")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">倍速按钮</span><span class="ytpro-sw" data-action="sttCnf" data-value="ytproSpeedBtn" style="${sttCnf(0,0,"ytproSpeedBtn")}"><b style="${sttCnf(0,1,"ytproSpeedBtn")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">长按调速</span><span class="ytpro-sw" data-action="sttCnf" data-value="holdSpeed" style="${sttCnf(0,0,"holdSpeed")}"><b style="${sttCnf(0,1,"holdSpeed")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">长按倍速目标值</span><span class="ytpro-val" data-action="holdSpeedVal">${holdSpeedValue()}x</span></div>
<div class="ytpro-row"><span class="ytpro-lbl">定时停止</span><span class="ytpro-val" data-action="sleepTimerVal">${ytproSleepLabel()}</span></div>
<div class="ytpro-row"><span class="ytpro-lbl">亮度/音量竖滑</span><span class="ytpro-sw" data-action="sttCnf" data-value="ytpro_mediaGestures" style="${sttCnf(0,0,"ytpro_mediaGestures")}"><b style="${sttCnf(0,1,"ytpro_mediaGestures")}"></b></span></div>
</div>
</div>
<div class="ytpro-group">
<div class="ytpro-group-title">内容过滤</div>
<div class="ytpro-card">
<div class="ytpro-row"><span class="ytpro-lbl">隐藏 Shorts</span><span class="ytpro-sw" data-action="sttCnf" data-value="shorts" style="${sttCnf(0,0,"shorts")}"><b style="${sttCnf(0,1,"shorts")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">隐藏相关视频</span><span class="ytpro-sw" data-action="ytproHideStyle" data-value="hide-related-videos" style="background:${ytproHideStyleState("hide-related-videos",0)}"><b style="${ytproHideStyleState("hide-related-videos",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">隐藏片尾卡片（同时隐藏片尾订阅卡片）</span><span class="ytpro-sw" data-action="ytproHideStyle" data-value="hide-end-screens" style="background:${ytproHideStyleState("hide-end-screens",0)}"><b style="${ytproHideStyleState("hide-end-screens",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">隐藏社区帖</span><span class="ytpro-sw" data-action="ytproHideStyle" data-value="hide-community-posts" style="background:${ytproHideStyleState("hide-community-posts",0)}"><b style="${ytproHideStyleState("hide-community-posts",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">隐藏 Mixes</span><span class="ytpro-sw" data-action="ytproHideStyle" data-value="hide-mix-playlist" style="background:${ytproHideStyleState("hide-mix-playlist",0)}"><b style="${ytproHideStyleState("hide-mix-playlist",1)}"></b></span></div>
</div>
</div>
<div class="ytpro-group">
<div class="ytpro-group-title">画质</div>
<div class="ytpro-card">
<div class="ytpro-row ytpro-row-nav" data-action="disableCodecs" role="button" tabindex="0"><span class="ytpro-lbl">禁用编解码器</span><span class="ytpro-chev"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">强制缩放</span><span class="ytpro-sw" data-action="sttCnf" data-value="fzoom" style="${sttCnf(0,0,"fzoom")}"><b style="${sttCnf(0,1,"fzoom")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">轻量模式</span><span class="ytpro-sw" data-action="sttCnf" data-value="ytpro_lite" style="${sttCnf(0,0,"ytpro_lite")}"><b style="${sttCnf(0,1,"ytpro_lite")}"></b></span></div>
</div>
</div>
<div class="ytpro-group">
<div class="ytpro-group-title">分享</div>
<div class="ytpro-card">
<div class="ytpro-row"><span class="ytpro-lbl">分享去追踪参数</span><span class="ytpro-sw" data-action="sttCnf" data-value="ytpro_cleanShare" style="${sttCnf(0,0,"ytpro_cleanShare")}"><b style="${sttCnf(0,1,"ytpro_cleanShare")}"></b></span></div>
</div>
</div>
<div class="ytpro-group">
<div class="ytpro-group-title">高级</div>
<div class="ytpro-card">
<div class="ytpro-row"><span class="ytpro-lbl">全屏横滑跳转</span><span class="ytpro-sw" data-action="sttCnf" data-value="ytpro_seekSwipe" style="${sttCnf(0,0,"ytpro_seekSwipe")}"><b style="${sttCnf(0,1,"ytpro_seekSwipe")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">全屏锁定按钮</span><span class="ytpro-sw" data-action="sttCnf" data-value="ytpro_lockBtn" style="${sttCnf(0,0,"ytpro_lockBtn")}"><b style="${sttCnf(0,1,"ytpro_lockBtn")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">自动跳过赞助片段</span><span class="ytpro-sw" data-action="sttCnf" data-value="autoSpn" style="${sttCnf(0,0,"autoSpn")}"><b style="${sttCnf(0,1,"autoSpn")}"></b></span></div>
<div class="ytpro-subhead">SponsorBlock 类别</div>
<div class="ytpro-row"><span class="ytpro-lbl">赞助</span><span class="ytpro-sw" data-action="ytproSbCat" data-value="sponsor" style="background:${ytproSbCatState("sponsor",0)}"><b style="${ytproSbCatState("sponsor",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">自我推广</span><span class="ytpro-sw" data-action="ytproSbCat" data-value="selfpromo" style="background:${ytproSbCatState("selfpromo",0)}"><b style="${ytproSbCatState("selfpromo",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">互动提醒</span><span class="ytpro-sw" data-action="ytproSbCat" data-value="interaction" style="background:${ytproSbCatState("interaction",0)}"><b style="${ytproSbCatState("interaction",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">片头</span><span class="ytpro-sw" data-action="ytproSbCat" data-value="intro" style="background:${ytproSbCatState("intro",0)}"><b style="${ytproSbCatState("intro",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">片尾</span><span class="ytpro-sw" data-action="ytproSbCat" data-value="outro" style="background:${ytproSbCatState("outro",0)}"><b style="${ytproSbCatState("outro",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">预览</span><span class="ytpro-sw" data-action="ytproSbCat" data-value="preview" style="background:${ytproSbCatState("preview",0)}"><b style="${ytproSbCatState("preview",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">音乐视频非音乐段</span><span class="ytpro-sw" data-action="ytproSbCat" data-value="music_offtopic" style="background:${ytproSbCatState("music_offtopic",0)}"><b style="${ytproSbCatState("music_offtopic",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">填充内容</span><span class="ytpro-sw" data-action="ytproSbCat" data-value="filler" style="background:${ytproSbCatState("filler",0)}"><b style="${ytproSbCatState("filler",1)}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">小窗手势</span><span class="ytpro-sw" data-action="sttCnf" data-value="gesM" style="${sttCnf(0,0,"gesM")}"><b style="${sttCnf(0,1,"gesM")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">后台播放</span><span class="ytpro-sw" data-action="sttCnf" data-value="bgplay" style="${sttCnf(0,0,"bgplay")}"><b style="${sttCnf(0,1,"bgplay")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">开发者模式</span><span class="ytpro-sw" data-action="sttCnf" data-value="devMode" style="${sttCnf(0,0,"devMode")}"><b style="${sttCnf(0,1,"devMode")}"></b></span></div>
<div class="ytpro-row"><span class="ytpro-lbl">冻结主页</span><span class="ytpro-sw" data-action="sttCnf" data-value="freezeHome" style="${sttCnf(0,0,"freezeHome")}"><b style="${sttCnf(0,1,"freezeHome")}"></b></span></div>
</div>
</div>
<div class="ytpro-group">
<div class="ytpro-group-title">关于</div>
<div class="ytpro-card">
<div class="ytpro-row ytpro-row-nav" data-action="issues" role="button" tabindex="0"><span class="ytpro-lbl">反馈问题</span><span class="ytpro-chev"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></div>
<div class="ytpro-row ytpro-row-nav" data-action="sponsor" role="button" tabindex="0"><span class="ytpro-lbl">成为赞助者</span><span class="ytpro-chev"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></div>
</div>
</div>
<div class="ytpro-group">
<div class="ytpro-note"><b>免责声明</b>：本项目为教育用途，演示如何向 WebView 注入 JavaScript 以提升使用效率。<br>源码见 <a href="https://www.youtube.com/redirect?q=https://github.com/prateek-chaubey/YTPRO">https://github.com/prateek-chaubey/YTPRO</a></div>
</div>
<div class="ytpro-footer">Made with
<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.3l-1.1-1C6 14.9 3 12.2 3 8.9 3 6.3 5 4.3 7.5 4.3c1.6 0 3.1.8 4.5 2.3 1.4-1.5 2.9-2.3 4.5-2.3C19 4.3 21 6.3 21 8.9c0 3.3-3 6-7.9 10.4z"/></svg>
</div>
<div class="disableCodecs"></div>
</div>`;


document.body.appendChild(ytpSet);
ytpSet.appendChild(ytpSetI);


document.getElementById("ytproUrlInput").addEventListener("keyup",searchUrl);

/*关闭按钮与遮罩都走 history.back()；按钮必须先 stopPropagation，
否则点击冒泡到遮罩会连续退两次历史。*/
var ytproSheetClose=document.getElementById("ytproSheetClose");
if(ytproSheetClose){
  var ytproCloseSheet=function(ev){
    ev.preventDefault();
    ev.stopPropagation();
    history.back();
  };
  ytproSheetClose.addEventListener("click",ytproCloseSheet);
  ytproSheetClose.addEventListener("keydown",function(ev){
    var k=ev.key;
    var code=ev.keyCode||ev.which;
    if(k==="Enter" || k===" " || k==="Spacebar" || code===13 || code===32){
      ytproCloseSheet(ev);
    }
  });
}




var actionsList={
  follow:()=>{
    Android.oplink("https://www.instagram.com/habitius.daily");
  },
  playlists:()=>{
    ytproPlaylistOpen("manage","");
  },
  checkUpdate:()=>{
    checkUpdates();
  },
  sttCnf:(button,action)=>{
    sttCnf(button,action);
  },
  holdSpeedVal:(el)=>{
    var vals=YTPRO_HOLD_STEPS;
    var i=vals.indexOf(holdSpeedValue());
    if(i<0){ i=vals.indexOf(HOLD_SPEED_DEFAULT); }
    if(i<0){ i=0; }
    var next=vals[(i+1)%vals.length];
    localStorage.setItem("holdSpeedValue",String(next));
    el.textContent=next+"x";
  },
  sleepTimerVal:(el)=>{
    var i=YTPRO_SLEEP_STEPS.indexOf(ytproSleepGear());
    if(i<0){ i=0; }
    var next=YTPRO_SLEEP_STEPS[(i+1)%YTPRO_SLEEP_STEPS.length];
    localStorage.setItem("ytpro_sleepTimer",next);
    ytproSleepArm();
    el.textContent=ytproSleepLabel();
  },
  issues:()=>{
    Android.oplink('https://github.com/prateek-chaubey/YTPRO/issues');
  },
  disableCodecs:()=>{
    document.getElementsByClassName('disableCodecs')[0].style.display='block';document.getElementsByClassName('disableCodecs')[0].innerHTML=getYTPROCodecs();
  },
  sponsor:()=>{
    Android.oplink('https://github.com/sponsors/prateek-chaubey');
  },
  done:(el)=>{
    el.parentElement.style.display='none';
  },
  setRemoveCodec:(el,value)=>{
    setRemoveCodec(value,el)
  },
  block_60fps:(el)=>{
    sttCnf(el,"block_60fps");
  },
  ytproHideStyle:(el,key)=>{
    ytproToggleHideStyle(key);
    el.style.background=ytproHideStyleState(key,0);
    el.children[0].setAttribute("style",ytproHideStyleState(key,1));
  },
  ytproSbCat:(el,key)=>{
    ytproToggleSbCat(key);
    el.style.background=ytproSbCatState(key,0);
    el.children[0].setAttribute("style",ytproSbCatState(key,1));
  }
}

//buttons and switches
ytpSetI.querySelectorAll("[data-action]").forEach(button =>{
  button.addEventListener("click",()=>{
    actionsList[button.dataset.action](button,button.dataset.value);
  })
});


//disable Codecs
ytpSetI.querySelector(".disableCodecs").addEventListener("click",(e)=>{
  var el = e.target.closest("[data-action]");
  if(!el) return;
  
  actionsList[el.dataset.action](el,el.dataset.value);

})



}



function navigateInternalYtMweb(videoId){
  window.location.hash="";
  var link=document.createElement("a");
  link.href="/watch?v="+encodeURIComponent(videoId);
  link.style.display="none";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function searchUrl(e){
  
  
if(e.keyCode === 13 || e === "Enter"){

var url=e.target.value;
const regex = /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:(?:watch)?\?(?:.*&)?v(?:i)?=|(?:embed|v|vi|shorts|live)\/))([a-zA-Z0-9_-]{11})/;
  
const match = url.match(regex);
var id=match ? match[1] : null;
if(id){
  return navigateInternalYtMweb(id);
}


var a=document.createElement("a");
a.href=url;
document.body.appendChild(a);
try{document.getElementById("settingsprodiv").remove();}catch{}
a.click();

}
}

function checkUpdates(){
if(parseFloat(Android.getInfo()) < parseFloat(YTProVer) ){
updateModel();
}else{
Android.showToast("已是最新版本");
}

fetch('https://youtube.com/ytpro_cdn/npm/ytpro', {cache: 'reload'});
fetch('https://youtube.com/ytpro_cdn/npm/ytpro/bgplay.js', {cache: 'reload'});
fetch('https://youtube.com/ytpro_cdn/npm/ytpro/innertube.js', {cache: 'reload'});
}


/* viewport meta 的唯一应用点。原实现直接 document.getElementsByName("viewport")[0]
.setAttribute(...)，页面没有 viewport meta 时 [0] 是 undefined，抛 TypeError 后会把
同一次点击里排在后面的副作用（ytproSpeedBtn/bgplay/devMode）全部跳过。
这里加判空并在首次找到后缓存（2026-09-29 核查文档第四节 4.2）。*/
var ytproViewportMeta=null;
function ytproViewportMetaEl(){
  if(ytproViewportMeta && ytproViewportMeta.parentNode){ return ytproViewportMeta; }
  try{ ytproViewportMeta=document.getElementsByName("viewport")[0]||null; }catch(e){ ytproViewportMeta=null; }
  return ytproViewportMeta;
}
function ytproApplyViewport(){
  var m=ytproViewportMetaEl();
  if(!m){ return; }
  if(localStorage.getItem("fzoom") == "false"){
    m.setAttribute("content","width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no,");
  }else{
    m.setAttribute("content","");
  }
}

/*注入 UI 的单色令牌：取自 Yuno 的 DarkColors / LightColors。
面板、操作条、浮层的样式值统一从这里取，避免各处各写一套颜色。*/
function ytproUiTokens(){
  if(isD){
    return {bg:"#000000",surface:"#1C1C1E",raised:"#2C2C2E",outline:"#3A3A3C",
      text:"#FFFFFF",sub:"#8E8E93",
      trackOff:"#3A3A3C",trackOn:"#FFFFFF",knobOff:"#FFFFFF",knobOn:"#000000",
      ghost:"rgba(255,255,255,.10)",solid:"#FFFFFF",solidFg:"#000000",scrim:"rgba(0,0,0,.60)"};
  }
  return {bg:"#FFFFFF",surface:"#F7F7F9",raised:"#F2F2F7",outline:"#E5E5EA",
    text:"#000000",sub:"#6E6E73",
    trackOff:"#E5E5EA",trackOn:"#000000",knobOff:"#FFFFFF",knobOn:"#FFFFFF",
    ghost:"rgba(0,0,0,.06)",solid:"#000000",solidFg:"#FFFFFF",scrim:"rgba(0,0,0,.40)"};
}
function ytproSwTrack(on){ var p=ytproUiTokens(); return on?p.trackOn:p.trackOff; }
function ytproSwKnob(on){
  var p=ytproUiTokens();
  return on ? ("background:"+p.knobOn+";left:auto;right:2px;")
            : ("background:"+p.knobOff+";left:2px;right:auto;");
}

/*页面级主题：覆盖 YouTube 原生 CSS 变量，使首页/watch 信息区/Shorts 与注入 UI
使用同一套单色令牌。播放器画面与原生控制条排除在外；选择器失配时只影响颜色，
不改布局，静默降级。固定 id + head 注入，不进入 freezeHome 快照。*/
function ytproApplyPageTheme(){
  var id="ytproThemeStyle";
  var old=document.getElementById(id);
  var p=ytproUiTokens();
  var vars=[
    "--yt-spec-base-background:"+p.bg+";",
    "--yt-spec-general-background-a:"+p.bg+";",
    "--yt-spec-general-background-b:"+p.bg+";",
    "--yt-spec-raised-background:"+p.surface+";",
    "--yt-spec-raised-background-secondary:"+p.surface+";",
    "--yt-spec-raised-background-tertiary:"+p.raised+";",
    "--yt-spec-menu-background:"+p.surface+";",
    "--yt-spec-text-primary:"+p.text+";",
    "--yt-spec-text-secondary:"+p.sub+";",
    "--yt-spec-text-disabled:"+p.sub+";",
    "--yt-spec-icon-active:"+p.text+";",
    "--yt-spec-icon-inactive:"+p.sub+";",
    "--yt-spec-divider:"+p.outline+";",
    "--yt-spec-badge-chip-background:"+p.raised+";",
    "--yt-spec-brand-background-primary:"+p.surface+";"
  ].join("");
  var css="html{"+
    vars+
    "color:"+p.text+";background:"+p.bg+";}"+
    "body{background:"+p.bg+";color:"+p.text+";}"+
    "ytd-app,ytm-app{background:"+p.bg+";color:"+p.text+";}"+
    "ytd-rich-item-renderer,ytm-rich-item-renderer,"+
    "ytd-video-renderer,ytm-video-with-context-renderer,"+
    "ytd-compact-video-renderer,ytd-comment-renderer,ytm-comment-renderer{"+
      "color:"+p.text+";}"+
    "#movie_player,#player-container-id,ytm-player-container{background:#000;}"+
    "#ytproMainSDivE button,#ytproMainSDivE .ytpro-ab-btn,"+
    "#ytproMainSDivE [role=button]{background:"+p.ghost+";color:"+p.text+";"+
      "border:1px solid "+p.outline+";border-radius:12px;}";
  if(old){
    if(old.textContent!==css){ old.textContent=css; }
    return;
  }
  var st=document.createElement("style");
  st.id=id;
  st.setAttribute("type","text/css");
  st.textContent=css;
  (document.head||document.documentElement).appendChild(st);
}
ytproApplyPageTheme();

/*Set Configration*/
function sttCnf(x,z,y){
if(typeof y == "string"){
  var on=(localStorage.getItem(y) == "true");
  if(z == 1){ return ytproSwKnob(on); }
  return "background:"+ytproSwTrack(on)+";";
}
var next=(localStorage.getItem(z) != "true");
localStorage.setItem(z,next?"true":"false");
x.style.background=ytproSwTrack(next);
x.children[0].setAttribute("style",ytproSwKnob(next));

if(z == "freezeHome"){
  if(localStorage.getItem("freezeHome") == "false"){ ytproClearHomeSnapshot(); }
  else{ ytproSeedHomeSnapshot(); }
}

if(z == "ytproSpeedBtn"){
/*开关控制全屏倍速胶囊。
off：立即移除入口与面板；on：由页面刷新/pkc 恢复。*/
if(localStorage.getItem("ytproSpeedBtn") == "false"){
  var sfab=document.getElementById("ytproFullSpeedFab");
  if(sfab){ sfab.remove(); }
  var sp=document.getElementById("ytproSpeedPanel");
  if(sp){ sp.remove(); }
}
}

if(z == "ytpro_lockBtn"){
/*off: unlock immediately and drop the lock pill; on: pkc() re-creates it
within 250ms, and pkc also covers the case where nothing else mutates*/
if(localStorage.getItem("ytpro_lockBtn") == "false"){
ytproLockOff();
var ytproLp=document.getElementById("ytproLockPill");
if(ytproLp){ ytproLp.remove(); }
}
}

/*下面三段都只做被点击那一个键的事。原实现不看 z 就无条件重放，
导致点面板里任何开关都会顺带重设 viewport、重下发 setBgPlay、重建 eruda
（2026-09-29 核查文档第四节 4.1）。*/
if(z == "fzoom"){
ytproApplyViewport();
}

if(z == "bgplay"){
if(localStorage.getItem("bgplay") == "true"){
Android.setBgPlay(true);
}else{
Android.setBgPlay(false);
}
}

if(z == "devMode"){
if(localStorage.getItem("devMode") == "false"){
try{eruda.destroy();}catch{}
}else if(!window.eruda && localStorage.getItem("devMode") == "true"){
var script = document.createElement('script'); script.src="//youtube.com/ytpro_cdn/npm/eruda"; document.body.appendChild(script); script.onload=()=>{ eruda.init();}
}
}



}




/*Format File Size*/
function formatFileSize(bytes){
var s=parseInt(bytes);
let ss = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
for (var i=0; s > 1024; i++) s /= 1024;
return `${s.toFixed(1)} ${ss[i]}`;
}

/*Video Downloader*/
async function ytproDownVid(){

window.ytproSabrDownload();

}





function showHideAdaptives(){
var z=document.querySelectorAll(".adpFormats");
z.forEach((x)=>{
if(x.style.display=="none"){
x.style.display="flex";
}else{
x.style.display="none";
}

});

}

/*Add the meme type and extensions lol*/
function downCap(x,t){
Android.downvid(t,x,"plain/text");
}

/*Send to Download Manager*/
function YTDownVid(o,ex){
var mtype="";
if(ex ==".png"){
mtype="image/png";
}else if(ex ==".mp4"){
mtype="video/mp4";
}
else if(ex ==".mp3"){
mtype="audio/mp3";
}

//console.log(o.getAttribute("data-ytprourl"))

Android.downvid((o.getAttribute("data-ytprotit")+ex),o.getAttribute("data-ytprourl"),mtype);
}








var stopProp = false;
var zoomIn=false;
var scale=1;


/*Checks the Direction of the Swipe*/
function checkDirection(e) {
if ((touchendY > touchstartY) && (touchendY - touchstartY > 20)) {
minimize(true);
}else if ((touchendY < touchstartY) && (touchstartY - touchendY > 20)) {
minimize(false);
//console.log((touchstartY - touchendY ))
}
}

/*for zoom in and out*/
function getDistance(touches) {
const [a, b] = touches;
return Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
}



/*touch start*/
document.body.addEventListener('touchstart', e => {
touchstartY = e.changedTouches[0].screenY;
if (e.touches.length === 2) {
initialDistance = getDistance(e.touches);
}
}, { capture: true });




/*touch move*/
document.body.addEventListener('touchmove', (e) => {


if(stopProp){
e.stopPropagation();
}

if (e.touches.length === 2 && initialDistance !== null) {
const currentDistance = getDistance(e.touches);
const z = currentDistance / initialDistance;

stopProp=true;


if((e.target.className.toString().includes("video-stream") || e.target.className.toString().includes("player-controls-background")) && document.fullscreenElement){

if (z > 1.05) {
var Vv=document.getElementsByClassName('video-stream')[0];
zoomIn=true;
scale=Math.max((screen.height / Vv.offsetHeight) , (screen.width / Vv.offsetWidth)); 
addMaxButton();
} else if (z < 0.95) {
zoomIn=false;
scale=1;
addMaxButton();
}
}



}
},{capture:true});






/*touch end*/
document.body.addEventListener('touchend', e => {


touchendY = e.changedTouches[0].screenY;

if((e.target.className.toString().includes("video-stream") || e.target.className.toString().includes("player-controls-background")) && !document.fullscreenElement && localStorage.getItem("gesM") == "true"){
checkDirection();
}

if (e.touches.length < 2) {
initialDistance = null; // reset

setTimeout(()=>{
stopProp=false;
},500)

}

}, { capture: true });





/*YTPro unified playback-rate state. Every speed entry point (preset panel,
native slider, native speed menu) just writes video.playbackRate; the
ratechange listener in bindSpeedWatch syncs YTProSpeed and the pill label
back, so no entry point can drift out of step. Priority order:
active hold gesture (temporary) > session rate > 1x on a new video.*/
const YTPRO_SPEED_PRESETS=[0.5,0.75,1,1.25,1.5,1.75,2,2.5,3,4];
/*长按倍速的循环档位，取自 YTPRO_SPEED_PRESETS 的子集，上限与之对齐。
2026-12-13：原先长按是 1.5/2/2.5/3/3.5/4 的独立数组，面板无 2.5/3/3.5，
原生滑杆上限又被 extraSpeed() 改到 10，三处档位互不重合。现在统一走这张表。*/
const YTPRO_HOLD_STEPS=[1.5,2,2.5,3,4];
var YTProSpeed={
  current:1,
  videoId:null,
  set:function(rate){
    this.current=rate;
    var v=document.querySelector(".video-stream");
    /*长按期间不直接写 playbackRate：此刻生效的是临时倍速，
    写下去会把长按的加速效果抹掉。只更新恢复目标，松手时再生效。
    否则用户在长按中从全屏 FAB 改了固定倍速，长按效果会当场失效。*/
    if(!holdActive){
      if(v){ try{ v.playbackRate=rate; }catch(err){} }
    }else{
      /*长按期间用户显式选定的新固定倍速，应当成为松手后的恢复目标。*/
      holdBaseRate=rate;
    }
    try{
      var s=document.getElementById("slider");
      if(s){ s.value=String(rate); }
    }catch(err){}
    /*长按期间不要刷标签：当前生效的是临时倍速，刷标签会显示成固定值。*/
    if(!holdActive){ this.updateLabel(rate); }
  },
  updateLabel:function(rate){
    var r=(typeof rate=="number")?rate:this.current;
    var p=document.getElementById("ytproSpeedPill");
    if(p){ p.textContent=r+"x"; }
    var panel=document.getElementById("ytproSpeedPanel");
    if(panel){
      panel.querySelectorAll("[data-rate]").forEach(function(it){
        var on=Math.abs(parseFloat(it.getAttribute("data-rate"))-r)<0.001;
        it.style.background=on?"rgba(255,255,255,.35)":"rgba(255,255,255,.12)";
        it.style.fontWeight=on?"700":"600";
      });
    }
    if(typeof ytproUpdateNativeSpeedActive==="function"){ try{ ytproUpdateNativeSpeedActive(r); }catch(err){} }
  },
  ensureVideoReset:function(video){
    var id=ytproWatchId();
    if(this.videoId===id) return;
    this.videoId=id;
    this.current=1;
    if(video){ try{ video.playbackRate=1; }catch(err){} }
    this.updateLabel(1);
  }
};

function ytproWatchId(){
  try{
    var v=new URLSearchParams(window.location.search).get("v");
    if(v){ return v; }
  }catch(err){}
  return window.location.pathname;
}

function bindSpeedWatch(video){
  if(!video || video.__ytproRateWatch){ return; }
  video.__ytproRateWatch=true;
  video.addEventListener("ratechange",function(){
    if(holdActive){ return; }
    var r=video.playbackRate||1;
    if(Math.abs(r-YTProSpeed.current)>0.001){ YTProSpeed.current=r; }
    YTProSpeed.updateLabel(r);
  });
  video.addEventListener("loadeddata",function(){
    YTProSpeed.ensureVideoReset(video);
  });
}

/*Long-press to temporarily boost playback speed*/
function isHoldTarget(e){
  try{
    var cn = (e.target && e.target.className && e.target.className.toString) ? e.target.className.toString() : "";
    return (cn.indexOf("video-stream") > -1 || cn.indexOf("player-controls-background") > -1);
  }catch(err){ return false; }
}

function holdSpeedValue(){
  var v=parseFloat(localStorage.getItem("holdSpeedValue"));
  if(isNaN(v)){ v=HOLD_SPEED_DEFAULT; }
  if(v < HOLD_SPEED_MIN){ v=HOLD_SPEED_MIN; }
  if(v > HOLD_SPEED_MAX){ v=HOLD_SPEED_MAX; }
  return v;
}

function startHold(){
  holdTimer=null;
  var video=document.getElementsByClassName('video-stream')[0];
  if(!video) return;
  /*基础倍速快照：主流播放器（Video Speed Controller、SpeedUp、BiliSail）
  都是「按下时记录当时的固定倍速，松开恢复它」。这里显式快照，
  不依赖 YTProSpeed.current 在长按期间不被改写。*/
  holdBaseRate = (typeof YTProSpeed.current==="number") ? YTProSpeed.current : (video.playbackRate||1);
  holdActive = true;
  try{ video.playbackRate = holdSpeedValue(); }catch(err){}
  /*长按期间 ratechange 被 holdActive 挡住、不会刷标签，这里主动刷一次。
  否则按住 2x 时标签仍显示长按前的速度，看上去像两个倍速功能在打架。*/
  YTProSpeed.updateLabel(holdSpeedValue());
}

function cancelHold(){
  if(holdTimer){ clearTimeout(holdTimer); holdTimer=null; }
}

function releaseHold(){
  cancelHold();
  if(!holdActive){ return; }
  var video=document.getElementsByClassName('video-stream')[0];
  /*恢复顺序（2026-12-13 修正）：先清 holdActive，再写 playbackRate。
  原顺序是先写后清，若浏览器同步派发 ratechange，该事件会在 holdActive
  仍为 true 时被丢弃，导致标签停在临时值上（视觉上就是「两个倍速在打架」）。
  先清后写，ratechange 就能正常回写标签。
  同时不管 ratechange 是否派发，都主动调用
  updateLabel 一次，不依赖事件时序。*/
  holdActive = false;
  var base = holdBaseRate;
  holdBaseRate = null;
  if(typeof base!=="number"){ base = YTProSpeed.current; }
  if(video){ try{ video.playbackRate = base; }catch(err){} }
  YTProSpeed.updateLabel(base);
}

document.body.addEventListener('touchstart', e => {
  if(localStorage.getItem("holdSpeed") != "true") return;
  if(e.touches.length !== 1){ releaseHold(); return; }
  if(!isHoldTarget(e)) return;
  cancelHold();
  var t=e.touches[0];
  holdStartX=t.pageX; holdStartY=t.pageY;
  holdTimer=setTimeout(startHold, HOLD_DELAY);
}, { capture:true, passive:true });

document.body.addEventListener('touchmove', e => {
  if(!holdTimer) return;
  if(e.touches.length !== 1){ cancelHold(); return; }
  var t=e.touches[0];
  if(Math.hypot(t.pageX-holdStartX, t.pageY-holdStartY) > HOLD_MOVE_TOL){
    cancelHold();
  }
}, { capture:true, passive:true });

document.body.addEventListener('touchend', e => {
  releaseHold();
}, { capture:true, passive:true });

document.body.addEventListener('touchcancel', e => {
  releaseHold();
}, { capture:true, passive:true });

/*取消场景兜底（2026-12-13）：长按是临时覆盖，若页签隐藏、窗口失焦、
切换视频时仍处长按态，会卡在临时倍速上。这三种情况一律恢复基础倍速。
不依赖 touchend：系统弹窗、通知栏下拉、来电都可能吞掉 touchend。*/
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState!=='visible'){ releaseHold(); }
}, false);
window.addEventListener('blur', function(){ releaseHold(); }, false);
/*切源：watch 页内换视频时也要先退出长按态。*/
document.addEventListener('yt-navigate-start', function(){ releaseHold(); }, false);

/*seek swipe（进度条触摸区扩展，最小横滑版）：全屏 + 单指 + 起点在视频/控制条背景上 +
holdActive 为假。横向位移超 SEEK_SWIPE_LOCK 且横向占优才锁定，touchend 才 seek（钳制
[0,duration-1]）。touchcancel / 第二指落下复位。第一版不做浮标。阈值是常量，真机调整。*/
function seekSwipeReset(){
  seekSwipeActive=false; seekSwipeLocked=false;
}
function seekSwipeEligible(e){
  if(localStorage.getItem("ytpro_seekSwipe") != "true") return false;
  if(holdActive) return false;   /*2X 已生效：不进入横滑（0bd9515 的本意）*/
  /*2026-10-25 修复 P2 死开关：不再以 pending 的 holdTimer 排除候选——holdTimer 在
  touchstart 即同步置位，原判据让默认开启的长按倍速把横滑候选全部压死（开启后无任何
  触发路径）。优先级现为：横向位移先到锁定阈值 → seekSwipe 锁定并 cancelHold；静止
  满 500ms → 2X 生效（holdActive=true）后横滑自然退出。hold 的 touchmove 在位移超
  12px 时也会自行取消计时，双路径互不阻塞。*/
  if(!(document.fullscreenElement||document.webkitFullscreenElement)) return false;
  return isHoldTarget(e); /*复用长按的目标判定：.video-stream / .player-controls-background*/
}
document.body.addEventListener('touchstart', e => {
  if(e.touches.length !== 1) return;
  if(!seekSwipeEligible(e)) return;
  seekSwipeActive=true; seekSwipeLocked=false;
  var t=e.touches[0];
  seekSwipeStartX=t.pageX; seekSwipeStartY=t.pageY;
  var v=document.getElementsByClassName('video-stream')[0];
  seekSwipeTarget=(v&&!isNaN(v.currentTime))?v.currentTime:0;
}, { capture:true, passive:true });

document.body.addEventListener('touchmove', e => {
  if(!seekSwipeActive||seekSwipeLocked) return;
  if(e.touches.length !== 1){ seekSwipeReset(); return; }
  var t=e.touches[0];
  var dx=t.pageX-seekSwipeStartX, dy=t.pageY-seekSwipeStartY;
  if(Math.abs(dx)<SEEK_SWIPE_LOCK) return;
  if(Math.abs(dx)<Math.abs(dy)*SEEK_SWIPE_RATIO){ seekSwipeReset(); return; }
  seekSwipeLocked=true;
  cancelHold(); /*双保险：锁定横滑时确保长按计时终止（hold 的 touchmove 12px 已会取消）*/
  try{ e.preventDefault(); }catch(e2){} /*锁定后阻止原生横滚/进度条拖动*/
}, { capture:true, passive:false });

document.body.addEventListener('touchend', e => {
  if(!seekSwipeActive) return;
  var locked=seekSwipeLocked;
  var ch=e.changedTouches[0];
  var dx=ch? (ch.pageX-seekSwipeStartX):0;
  seekSwipeReset();
  if(!locked) return;
  var v=document.getElementsByClassName('video-stream')[0];
  if(!v||isNaN(v.duration)) return;
  var delta=(dx/window.innerWidth)*Math.min(v.duration,SEEK_SWIPE_FULL_DURATION);
  var t=Math.max(0,Math.min(v.duration-1, seekSwipeTarget+delta));
  try{ v.currentTime=t; }catch(e2){}
}, { capture:true, passive:true });

document.body.addEventListener('touchcancel', e => {
  seekSwipeReset();
}, { capture:true, passive:true });

/*media gesture v4：全屏亮度/音量竖滑（2026-09-29 重做版，恢复 74aa9ac 回退掉的能力）
与 v3 的区别：不再用 body-capture 全局护盾、不再需要 ytproSynGesture 合成手势绕行。
只有确认竖滑之后才对「本次触摸」preventDefault+stopPropagation，且只在左右 40% 边带
生效，中间 20% 与非全屏状态完全不干预——原生上滑 sheet 在中间区域照常可用。
与现有手势的协调：
- 长按倍速：静止长按无位移永不确认，不受影响；竖滑确认时主动 cancelHold()；
  长按已生效（holdActive）时不接管。
- 横滑跳转：竖滑确认时 seekSwipeReset() 终止其候选；若横滑先锁定
  （seekSwipeLocked）则本手势放弃。seekSwipe 候选曾被 holdTimer 压死
  （0bd9515 既有问题），2026-10-25 已修复：横滑不再以 pending holdTimer
  为放弃条件，锁定时主动 cancelHold。
- 双指：直接复位，让位缩放。
音量走 STREAM_MUSIC（Android.setVolume，系统级，每次手势前实时取基线）；
亮度只覆盖窗口层（Android.setBrightness，无需 WRITE_SETTINGS）。由于
setBrightness 不写系统值、getBrightness 读的是系统值，两次手势间会跳变，
用 localStorage["ytpro_lastBrt"] 缓存上次手势结果作为下次基线。*/
(function(){
if(document.body.__ytproMediaGesture){ return; }
document.body.__ytproMediaGesture=true;
var G_TOL=10;   /*竖滑确认阈值（CSS px）*/
var G_FULL=1.4; /*拖整屏高度对应的归一化变化量（1.4 = 拖 71% 屏高走全程）*/
var g={armed:false,claimed:false,side:0,x0:0,y0:0,b0:0,v0:0,pid:-1,fb:null,ht:0,cur:null};
function gEnabled(){
  return localStorage.getItem("ytpro_mediaGestures") != "false";
}
function gFs(){
  return (document.fullscreenElement||document.webkitFullscreenElement||null);
}
function gReset(){
  g.armed=false; g.claimed=false; g.pid=-1;
}
function gHide(){
  if(g.ht){ clearTimeout(g.ht); g.ht=0; }
  if(g.cur!=null && g.side<0){
    try{ localStorage.setItem("ytpro_lastBrt",String(g.cur)); }catch(e){}
  }
  if(g.fb){ try{ g.fb.style.opacity="0"; }catch(e){} }
}
function gVals(){
  /*亮度基线优先上次手势缓存；音量基线系统级实时可靠。*/
  var b=parseFloat(localStorage.getItem("ytpro_lastBrt"));
  if(isNaN(b) || b<0 || b>1){
    try{ b=Android.getBrightness()/100; }catch(e){ b=0.5; }
  }
  var v=0.5;
  try{ v=Android.getVolume(); }catch(e){}
  g.b0=Math.max(0,Math.min(1,b));
  g.v0=Math.max(0,Math.min(1,v));
  g.cur=null;
}
var brtIco='<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="#fff"/><path d="M12,2v2M12,20v2M2,12h2M20,12h2M4.93,4.93l1.41,1.41M17.66,17.66l1.41,1.41M19.07,4.93l-1.41,1.41M6.34,17.66l-1.41,1.41" stroke="#fff" stroke-width="2" fill="none"/></svg>';
var volIco='<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24"><path fill="#fff" d="M3,9v6h4l5,5V4L7,9H3zM16.5,12c0,-1.77 -1.02,-3.29 -2.5,-4.03v8.05c1.48,-0.73 2.5,-2.25 2.5,-4.02zM14,3.23v2.06c2.89,0.86 5,3.54 5,6.71s-2.11,5.85 -5,6.71v2.06c4.01,-0.91 7,-4.49 7,-8.77s-2.99,-7.86 -7,-8.77z"/></svg>';
function gShow(kind,val){
  var fs=gFs()||document.body;
  if(!g.fb || !document.getElementById("ytproGestureHud") || g.fb.parentNode!==fs){
    if(g.fb && g.fb.parentNode){ try{ g.fb.remove(); }catch(e){} }
    g.fb=document.createElement("div");
    g.fb.id="ytproGestureHud";
    g.fb.setAttribute("style","position:fixed;top:18%;left:50%;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:9px;background:rgba(0,0,0,.72);color:#fff;padding:8px 16px;border-radius:20px;font-size:20px;font-weight:700;pointer-events:none;opacity:1;transition:opacity .25s;");
    g.fb.innerHTML='<span id="ytproGestureIco" style="display:flex;align-items:center"></span><span id="ytproGestureVal"></span><span style="display:inline-block;width:90px;height:6px;border-radius:3px;background:rgba(255,255,255,.25);margin-left:6px;overflow:hidden;"><span id="ytproGestureBar" style="display:block;height:100%;width:50%;border-radius:3px;background:#fff;"></span></span>';
    fs.appendChild(g.fb);
  }
  g.fb.style.display="flex";
  g.fb.style.opacity="1";
  var ic=document.getElementById("ytproGestureIco");
  var vv=document.getElementById("ytproGestureVal");
  var bb=document.getElementById("ytproGestureBar");
  if(ic){ ic.innerHTML=(kind=="brt"?brtIco:volIco); }
  if(vv){ vv.textContent=Math.round(val*100)+"%"; }
  if(bb){ bb.style.width=Math.round(val*100)+"%"; }
  if(g.ht){ clearTimeout(g.ht); }
  g.ht=setTimeout(gHide,900);
}
function gApply(y){
  var span=G_FULL*(window.innerHeight||800);
  var d=(g.y0-y)/span; /*上滑为正：增大*/
  if(g.side<0){
    var b=Math.max(0,Math.min(1,g.b0+d));
    try{ Android.setBrightness(b); }catch(e){}
    g.cur=b;
    gShow("brt",b);
  }else{
    var v=Math.max(0,Math.min(1,g.v0+d));
    try{ Android.setVolume(v); }catch(e){}
    g.cur=v;
    gShow("vol",v);
  }
}
document.body.addEventListener('touchstart', e => {
  if(!gEnabled()){ return; }
  if(e.touches.length!==1){ gReset(); return; }
  if(!gFs()){ gReset(); return; }
  if(holdActive){ gReset(); return; }
  if(!isHoldTarget(e)){ return; }
  var t=e.touches[0];
  var w=window.innerWidth||0;
  if(w<=0){ return; }
  var fr=t.clientX/w;
  if(fr>0.4 && fr<0.6){ return; } /*中间 20% 交给原生（上滑 sheet 等）*/
  g.armed=true; g.claimed=false;
  g.side=(fr<=0.4)?-1:1;
  g.x0=t.clientX; g.y0=t.clientY; g.pid=t.identifier;
}, { capture:true, passive:true });
document.body.addEventListener('touchmove', e => {
  if(!g.armed){ return; }
  if(e.touches.length!==1){ gReset(); return; }
  if(seekSwipeLocked){ gReset(); return; } /*横滑已锁定：让位*/
  var t=null;
  for(var i=0;i<e.touches.length;i++){ if(e.touches[i].identifier===g.pid){ t=e.touches[i]; break; } }
  if(!t){ gReset(); return; }
  if(!g.claimed){
    var dx=t.clientX-g.x0, dy=t.clientY-g.y0;
    if(Math.abs(dx)>Math.abs(dy)){ gReset(); return; } /*横向意图：不接管*/
    if(Math.abs(dy)<G_TOL){ return; }
    g.claimed=true;
    cancelHold();     /*长按计时中止（位移超 12px 本也会取消，双保险）*/
    seekSwipeReset(); /*终止横滑候选，避免双重接管*/
    gVals();
  }
  e.preventDefault();
  e.stopPropagation(); /*确认竖滑后 YouTube 的手势处理不再收到后续事件*/
  gApply(t.clientY);
}, { capture:true, passive:false });
document.body.addEventListener('touchend', e => {
  if(!g.claimed){ gReset(); return; }
  e.preventDefault();
  e.stopPropagation();
  gHide();
  gReset();
}, { capture:true, passive:false });
document.body.addEventListener('touchcancel', e => {
  if(g.claimed){ gHide(); }
  gReset();
}, { capture:true, passive:true });
})();

/*Navigation API 能力检测（2026-12-01）：旧 WebView 无 window.navigation，
直接 addEventListener 会抛 ReferenceError 并中断其后全部初始化。缺失时跳过本
监听，路由兜底由 popstate / yt-navigate-finish 承担。*/
if(window.navigation && typeof window.navigation.addEventListener === "function"){
navigation.addEventListener("navigate", e => {
if(e.destination.url.indexOf("watch") > -1 || e.destination.url.indexOf("shorts") > -1){
  dislikes="...";
fDislikes(e.destination.url);
checkSponsors(e.destination.url);
}
// 路由跳转时重新评估齿轮显隐，确保任何页面都不渲染注入齿轮
addSettingsTab();
});
}

/*默认关闭自动播放下一个：watch 页加载后若原生开关为开则点一次关闭。
本页会话内用户手动打开后不再干预（__ytproNoAutoplayDone 去抖）。
两种播放器形态的选择器和属性名都不同，必须都覆盖（2026-09-29 真机核实）：
- 桌面形态：.ytp-autonav-toggle-button，状态在 aria-checked；
- m.youtube.com（App 实际加载的站点）：player-autonav-toggle 里的
  button.ytwAutonavToggleButtonHost，状态在 aria-pressed。
只查桌面选择器会让本开关在两个形态下都不产生任何动作。*/
function ytproNoAutoplay(){
  if(localStorage.getItem("ytpro_noAutoplay") != "true") return;
  if(window.__ytproNoAutoplayDone) return;
  if(window.location.pathname.indexOf("watch") < 0) return;
  var b=null;
  try{
    b=document.querySelector(".ytp-autonav-toggle-button")
      ||document.querySelector("player-autonav-toggle button")
      ||document.querySelector(".ytwAutonavToggleButtonHost");
  }catch(e){}
  if(!b || !b.isConnected) return;
  window.__ytproNoAutoplayDone=true;
  /*属性名两种形态不同：桌面 aria-checked，mweb aria-pressed*/
  var on=(b.getAttribute("aria-pressed")=="true")||(b.getAttribute("aria-checked")=="true");
  if(on){ try{ b.click(); }catch(e){} }
}

/*===== 全屏锁定（docs/design/全屏锁定.md）=====
全屏观看时一键锁屏防误触：单击锁胶囊上锁（拦截层吞全部触摸），长按胶囊 800ms 解锁。
锁定是一次性意图，不落 localStorage（每视频重置）；显隐由 ytpro_lockBtn 控制（默认显示）。
z-index 注意：addSkipper 用的 99999999999999 超出 32 位上限会被钳制，这里用显式
安全值——拦截层 2147483000，胶囊 2147483600（高于拦截层，保证锁定的胶囊可点可长按）。
实现顺序遵循设计文档第 8 节：解锁保底（长按 + 自动解锁路径）先于拦截层接入验证。*/
var YTPRO_LOCK_HOLD_MS=800;
var YTPRO_LOCK_MOVE_TOL=12;
window.__ytproLocked=false;

/*锁 SVG 两态：开锁（未锁，可上锁）与闭锁（已锁，长按解锁）。内联、白描边、与
现有注入按钮（下载/心形）同风格；胶囊为 44px 圆形触控目标。*/
function ytproLockSvg(locked){
  if(locked){
    return '<svg xmlns="http://www.w3.org/2000/svg" height="22" viewBox="0 0 24 24" width="22" fill="#fff"><path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1s3.1 1.39 3.1 3.1v2z"/></svg>';
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" height="22" viewBox="0 0 24 24" width="22" fill="#fff"><path d="M12 17c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm6-9h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6h1.9c0-1.71 1.39-3.1 3.1-3.1s3.1 1.39 3.1 3.1v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm0 12H6V10h12v10z"/></svg>';
}
function ytproLockSyncPill(){
  var p=document.getElementById("ytproLockPill");
  if(p){
    p.innerHTML=ytproLockSvg(window.__ytproLocked);
    p.setAttribute("aria-label", window.__ytproLocked ? "全屏已锁定：长按解锁" : "全屏锁定：单击上锁，长按解锁");
  }
}
/*拦截层：position:fixed 盖全屏，capture 阶段吞掉一切触摸/点击（锁定本意）。
必须挂到当前全屏元素内：全屏模式下浏览器只渲染全屏元素的子树，挂 document.body
会不可见（2026-11-30 模拟器实测）。胶囊 z-index 更高所以不受影响。*/
function ytproLockLayerOn(){
  if(document.getElementById("ytproLockLayer")){ return; }
  var l=document.createElement("div");
  l.id="ytproLockLayer";
  /*inset 改为四边显式声明（2026-12-01）：老 WebView 不支持 inset 简写。*/
  l.setAttribute("style","position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;background:transparent;");
  var swallow=function(e){ e.stopImmediatePropagation(); try{ e.preventDefault(); }catch(err){} };
  /*事件面补 Pointer Events 与 wheel（2026-12-01）：YouTube 控件可能走 pointer
   通道，只吞 touch/鼠标会漏。返回键是原生层事件，不受 DOM 影响，故不吞键盘。*/
  ["touchstart","touchmove","touchend","touchcancel","pointerdown","pointerup","pointermove","pointercancel","wheel","click","contextmenu","mousedown","mouseup","dblclick"].forEach(function(ev){
    l.addEventListener(ev,swallow,true);
  });
  (document.fullscreenElement || document.webkitFullscreenElement || document.body).appendChild(l);
}
function ytproLockOn(){
  window.__ytproLocked=true;
  ytproLockLayerOn();
  ytproLockSyncPill();
}
function ytproLockOff(){
  window.__ytproLocked=false;
  var l=document.getElementById("ytproLockLayer");
  if(l){ l.remove(); }
  ytproLockSyncPill();
}
/*胶囊单击切换锁定（开↔关）；长按 800ms 始终解锁（保底）。
位移超阈值或二指取消本次点击；胶囊自身事件一律 stopPropagation，
确保触点不会落到拦截层或播放器手势层（设计文档 5 节：一点双触发）。
触屏的 touchend 已执行切换，随后浏览器补发的 click 必须用 suppressClick
吞掉，否则同一次点击会切换两次（锁上又解开）。*/
var ytproLockTimer=null;
function ytproLockCancelHold(){
  if(ytproLockTimer){ clearTimeout(ytproLockTimer); ytproLockTimer=null; }
}
function ytproLockToggle(){
  if(window.__ytproLocked){ ytproLockOff(); }else{ ytproLockOn(); }
}
function ytproLockBindPill(p){
  var startX=0,startY=0,suppressClick=false,moved=false;
  p.addEventListener("touchstart",function(e){
    e.stopPropagation();
    suppressClick=false; moved=false;
    if(e.touches.length !== 1){ ytproLockCancelHold(); suppressClick=true; return; }
    var t=e.touches[0];
    startX=t.pageX; startY=t.pageY;
    ytproLockCancelHold();
    ytproLockTimer=setTimeout(function(){
      ytproLockTimer=null; suppressClick=true;
      if(window.__ytproLocked){ ytproLockOff(); } /*长按解锁；未锁时静默吞掉本次点击*/
    },YTPRO_LOCK_HOLD_MS);
  },{passive:true});
  p.addEventListener("touchmove",function(e){
    e.stopPropagation();
    if(e.touches.length !== 1){ ytproLockCancelHold(); suppressClick=true; return; }
    var t=e.touches[0];
    if(Math.hypot(t.pageX-startX,t.pageY-startY) > YTPRO_LOCK_MOVE_TOL){ moved=true; }
  },{passive:true});
  p.addEventListener("touchend",function(e){
    e.stopPropagation();
    ytproLockCancelHold();
    if(suppressClick || moved){ suppressClick=true; return; } /*长按已解锁 / 拖动 / 二指：不再切换*/
    ytproLockToggle();
    suppressClick=true; /*吞掉浏览器随后补发的 click，避免二次切换*/
  },{passive:true});
  p.addEventListener("touchcancel",function(e){
    e.stopPropagation();
    suppressClick=true;
    ytproLockCancelHold();
  },{passive:true});
  /*非触屏环境（桌面/CDP 只发 click）才用 click 作为切换入口；触屏补发的
     click 由 suppressClick 吞掉。*/
  p.addEventListener("click",function(e){
    e.stopPropagation();
    if(suppressClick){ suppressClick=false; return; }
    ytproLockToggle();
  });
  p.addEventListener("contextmenu",function(e){
    e.stopPropagation();
    try{ e.preventDefault(); }catch(err){}
  });
  /*键盘可达（2026-12-01）：Enter/Space 触发切换，与鼠标/触摸一致；
     Space 阻止默认滚动。长按解锁保底仅触屏可用，键盘不提供长按。*/
  p.addEventListener("keydown",function(e){
    var k=e.key;
    var code=e.keyCode||e.which;
    var isEnter=(k==="Enter" || code===13);
    var isSpace=(k===" " || k==="Spacebar" || code===32);
    if(isEnter || isSpace){
      e.preventDefault();
      e.stopPropagation();
      ytproLockToggle();
    }
  });
}
function ytproLockLeft(){
  var safe=0;
  try{
    if(window.Android && typeof Android.getCutoutLeftDp === "function"){
      safe=Android.getCutoutLeftDp() || 0;
    }
  }catch(e){}
  return Math.max(16, Math.min(72, safe + 12));
}
/*pkc 轮询调用：维护胶囊显隐与拦截层兜底。显示条件：watch 页 + 全屏 + ytpro_lockBtn 开。
非全屏胶囊隐藏（display:none，不移除 DOM）；锁定残留但条件不满足时强制解锁（设计
文档 7 节兜底：watch/全屏/主动锁定三条件任一不满足即清理拦截层）。*/
function ytproLockMaintain(){
  var onBtn=(localStorage.getItem("ytpro_lockBtn") == "true");
  var isWatch=(window.location.href.indexOf("youtube.com/watch") > -1);
  var isFs=!!(document.fullscreenElement || document.webkitFullscreenElement);
  var p=document.getElementById("ytproLockPill");
  if(!onBtn){
    ytproLockOff();
    if(p){ p.remove(); }
    return;
  }
  if(!isWatch || !isFs){
    if(window.__ytproLocked){ ytproLockOff(); }
    if(p){ p.style.display="none"; }
    return;
  }
  /*实际全屏容器：#movie_player 嵌在原生控制条的层叠上下文内，胶囊挂在其下
     会被控制条盖住（2026-11-30 模拟器实测，z-index 再高也无法穿透父级上下文）。
     真正 fullscreenElement 是 #player-container-id，挂到它下面与原生控制条同级，
     胶囊左上角定位不变。若页面形态不同则回退 #movie_player。*/
  var fsEl=document.fullscreenElement || document.webkitFullscreenElement;
  var player=fsEl || ytproPlayerEl();
  if(!player){ return; }
  if(p && (!p.isConnected || p.parentElement!==player)){ p.remove(); p=null; }
  if(!p){
    p=document.createElement("div");
    p.id="ytproLockPill";
    p.setAttribute("style","position:absolute;left:16px;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);z-index:2147483600;pointer-events:auto;");
    /*键盘/读屏可达（2026-12-01）：补 role/aria-label/tabindex，与操作条一致。*/
    p.setAttribute("role","button");
    p.setAttribute("tabindex","0");
    p.setAttribute("aria-label","全屏锁定：单击上锁，长按解锁");
    ytproLockBindPill(p);
    /*焦点可见样式（2026-12-01）：只注入一次。*/
    if(!document.getElementById("ytproLockStyle")){
      var lst=document.createElement("style");
      lst.id="ytproLockStyle";
      lst.textContent="#ytproLockPill:focus{outline:2px solid #fff;outline-offset:2px;}";
      (document.head||document.documentElement).appendChild(lst);
    }
    player.appendChild(p);
  }
  var overlay=document.getElementById("player-control-overlay");
  var chromeHidden;
  if(overlay && overlay.classList){
    chromeHidden=!overlay.classList.contains("fadein");
  }else{
    var bg=document.querySelector(".player-controls-background");
    chromeHidden=bg ? parseFloat(getComputedStyle(bg).opacity || "1") < 0.05 : true;
  }
  if(ytproAutohideObs && overlay && ytproAutohideOverlay!==overlay){
    ytproAutohideObs.observe(overlay,{attributes:true,attributeFilter:["class"]});
    ytproAutohideOverlay=overlay;
  }
  p.style.left=ytproLockLeft()+"px";
  p.style.display=(window.__ytproLocked || !chromeHidden) ? "flex" : "none";
  p.innerHTML=ytproLockSvg(window.__ytproLocked);
}


/*===== 定时停止播放（Sleep Timer，docs/design/定时停止播放.md）=====
档位循环：关 → 10/15/20/30/45/60 分 → 本视频结束 → 关（沿用 YTXTube 档位阶梯）。
定时是一次性意图：触发或手动切回「关」后档位归位，不延续到下个视频。
- 分钟档：写入到期时间戳 ytpro_sleepTimerAt，1s 轮询到期则暂停。时间戳语义：
  期间离开 watch 页再回来，剩余时间照算；到期时不在 watch 页或找不到视频元素，
  则本轮跳过、下轮重试（静默）。
- 本视频结束：给视频元素挂 ended（__ytproSleepEnd 防重复绑定，仿 bindSpeedWatch），
  到 ended 时若原生自动连播为开则点一次关闭，选择器与 ytproNoAutoplay 同款
  （双形态已核实）。*/
var YTPRO_SLEEP_STEPS=["off","10","15","20","30","45","60","end"];
function ytproSleepGear(){
  var g=localStorage.getItem("ytpro_sleepTimer");
  return YTPRO_SLEEP_STEPS.indexOf(g) > -1 ? g : "off";
}
function ytproSleepLabel(){
  var g=ytproSleepGear();
  return g=="off" ? "关" : (g=="end" ? "本视频结束" : g+"分");
}
function ytproSleepReset(){
  localStorage.setItem("ytpro_sleepTimer","off");
  localStorage.removeItem("ytpro_sleepTimerAt");
}
/*每次选定档位都重新起算：选 15 分即从点击那一刻起 15 分钟。*/
function ytproSleepArm(){
  var g=ytproSleepGear();
  if(g=="off" || g=="end"){ localStorage.removeItem("ytpro_sleepTimerAt"); return; }
  localStorage.setItem("ytpro_sleepTimerAt",String(Date.now()+parseInt(g,10)*60000));
}
function ytproSleepOnEnded(){
  if(ytproSleepGear() != "end"){ return; }
  ytproSleepReset();
  var b=null;
  try{
    b=document.querySelector(".ytp-autonav-toggle-button")
      ||document.querySelector("player-autonav-toggle button")
      ||document.querySelector(".ytwAutonavToggleButtonHost");
  }catch(e){}
  if(b && b.isConnected){
    /*属性名两种形态不同：桌面 aria-checked，mweb aria-pressed（与 ytproNoAutoplay 一致）*/
    var on=(b.getAttribute("aria-pressed")=="true")||(b.getAttribute("aria-checked")=="true");
    if(on){ try{ b.click(); }catch(e){} }
  }
  try{ Android.showToast("本视频结束：已停止"); }catch(e){}
}
function ytproSleepTick(){
  var g=ytproSleepGear();
  if(g=="off"){ return; }
  if(window.location.pathname.indexOf("watch") < 0){ return; }
  var video=document.querySelector(".video-stream");
  if(g=="end"){
    if(video && !video.__ytproSleepEnd){
      video.__ytproSleepEnd=true;
      video.addEventListener("ended",ytproSleepOnEnded);
    }
    return;
  }
  if(!video){ return; } /*到期但视频元素不在：静默重试下一轮*/
  var at=parseInt(localStorage.getItem("ytpro_sleepTimerAt"),10);
  if(isNaN(at) || Date.now() < at){ return; }
  /*PiP 下 HTMLMediaElement.prototype.pause 被补丁抑制（pauseAllowed=false），
  直接 video.pause() 不会暂停却会重置档位并提示，属假成功（2026-12-01）。
  优先调用脚本启动时保存的原始 pause，确认 video.paused 后才重置档位并提示；
  未暂停则保留档位，下一秒重试。*/
  var paused=false;
  try{
    if(typeof originalPause==="function"){ originalPause.call(video); }
    else{ video.pause(); }
    paused=!!video.paused;
  }catch(e){
    try{ video.pause(); }catch(e2){}
    paused=!!video.paused;
  }
  if(!paused){ return; }
  ytproSleepReset();
  try{ Android.showToast("定时停止：已暂停"); }catch(e){}
}
if(ytproSleepGear()=="off"){ localStorage.removeItem("ytpro_sleepTimerAt"); } /*清历史残留时间戳*/
setInterval(ytproSleepTick,1000);

/*首次加载（非 SPA 跳转）也尝试一次，控制条渲染晚于脚本执行*/
setTimeout(ytproNoAutoplay, 800);

// YouTube SPA 路由跳转（pushState/popstate/浏览器前进后退）时，重新评估
// 齿轮显隐，确保任何页面都不残留注入齿轮。
// MutationObserver 依赖 DOM 变化，纯 hash 或无 DOM 变更的跳转可能漏触发。
window.addEventListener("popstate", function(){
  addSettingsTab();
  ytproUpdateHomeRefreshDebounced();
});
window.addEventListener("yt-navigate-finish", function(){
  addSettingsTab();
  ytproUpdateHomeRefreshDebounced();
  /*控制条渲染可能晚于导航完成事件，稍后重试（__ytproNoAutoplayDone 保证每页只干预一次）*/
  setTimeout(ytproNoAutoplay, 500);
  setTimeout(ytproNoAutoplay, 1500);
  /*新视频加载后重报方向并重放画面比例：非全屏防 object-fit 丢失；全屏自动连播
  换片时方向也随之重锁（ytproSyncFullscreen 内含 applyAspect）*/
  setTimeout(ytproSyncFullscreen, 300);
  setTimeout(ytproSyncFullscreen, 1200);
});
window.addEventListener("yt-navigate-start", function(){
  window.__ytproNoAutoplayDone=false; /*每个新页面会话重置干预标记*/
  ytproLockOff(); /*换视频强制解锁：锁定不跨视频（docs/design/全屏锁定.md 5 节路径①）*/
});


/*minimize function to mini the video*/
function minimize(yes){


const createIframe=()=>{

var iframe=document.createElement("iframe");
iframe.setAttribute("id",`miniIframe`);
iframe.setAttribute("style",`
height:99.999%;width:100%;
background:${c};
top:0px;
line-height:50px;
position:fixed;
left:0;
z-index:999;
border:0;
`);


iframe.src="https://m.youtube.com/";
document.body.appendChild(iframe);


var iwindow = iframe.contentWindow || iframe.contentDocument.defaultView;
var doc = iwindow.document;

if (doc.readyState  == 'complete' ) {
if (iwindow.trustedTypes && iwindow.trustedTypes.createPolicy && !iwindow.trustedTypes.defaultPolicy) {
iwindow.trustedTypes.createPolicy('default', {createHTML: (string) => string,createScriptURL: string => string, createScript: string => string, });
}
}

/*同上：iframe 内也做 Navigation API 能力检测，避免旧内核抛错中断注入链。*/
if(iwindow.navigation && typeof iwindow.navigation.addEventListener === "function"){
iwindow.navigation.addEventListener("navigate", e => {
if(e.destination.url.indexOf("youtube.com") > -1){
if(e.destination.url.indexOf("/watch") > -1 || e.destination.url.indexOf("/shorts") > -1){
window.location.href=e.destination.url;
}
var script = doc.createElement("script");
var scriptSource=`window.addEventListener('DOMContentLoaded', function() {
var script2 = document.createElement('script');
script2.src="//youtube.com/ytpro_cdn/npm/ytpro";
document.body.appendChild(script2);
});
`;
}
else{
window.location.href=e.destination.url;
}


});
}

var script = doc.createElement("script");
var scriptSource=`window.addEventListener('DOMContentLoaded', function() {
var script2 = document.createElement('script');
script2.src="//youtube.com/ytpro_cdn/npm/ytpro";
document.body.appendChild(script2);
});
`;

/*
var script = document.createElement('script'); 
script.src="//cdn.jsdelivr.net/npm/eruda"; 
document.body.appendChild(script);
script.onload = function () { eruda.init() } ;
*/


  
var source = doc.createTextNode(scriptSource);
script.appendChild(source);
doc.body.appendChild(script);

return iframe;

}



var iframe = document.getElementById("miniIframe") || createIframe();
var player=document.getElementById("player-container-id");




//var ogCss=getComputedStyle(player);

if(yes){

iframe.style.display="block";


player.setAttribute("ogTop",getComputedStyle(player).top)


player.style.transform="scale(0.65)";
player.style.top=(window.screen.height-(player.getBoundingClientRect().height*2.5))+"px";
player.style.zIndex="9999";


}else{

iframe.style.display="none";



player.style.transform="scale(1)";
player.style.top=player.getAttribute("ogTop");
player.style.zIndex="normal";

player.removeAttribute("ogTop");


}
}





/*PiP 进入手势覆盖层（2026-10-25 上游同步 816b6fd）：MainActivity.onUserLeaveHint 进 PiP 前
合成一次触摸（WebView 全屏 API 需要用户手势），覆盖层吸收这次触摸防误触页面 UI。
上游把这两个函数嵌在大函数内部（作用域缺陷），javascript: 调用不可达，这里定义为全局。*/
function showCurtain(){
var el=document.createElement("div");
el.setAttribute("id","ytProCurtain");
el.setAttribute("style","position:fixed;z-index:9999999;width:100%;height:100%;top:0;left:0;");
document.body.appendChild(el);
}
function hideCurtain(){
var el=document.getElementById("ytProCurtain");
if(el){ try{ el.remove(); }catch(e){} }
}

/*点踩数显示（2026-10-25 上游同步）：mweb 点赞容器已迁到 slim-video-information-like-count，
点踩数改为同风格 span 插在其后（文案按 fork 中文化用「点踩」，不照搬上游英文）；
旧 dislike-button-view-model 链保留为回退，新链失败时静默走旧链（5.5 降级）。*/
function ytproMountWatchDislikes(dislikes){
try{
var likeEl=document.getElementsByClassName("slim-video-information-like-count")[0];
if(likeEl && likeEl.parentNode){
var html='<span class="slim-video-subtitle-substring slim-video-information-dislike-count"><span class="ytAttributedStringHost" dir="auto" role="text">'+dislikes+' 点踩</span></span>';
var diskl=document.getElementById("diskl");
if(!diskl){
diskl=document.createElement("span");
diskl.setAttribute("id","diskl");
diskl.innerHTML=html;
if(likeEl.nextSibling){ likeEl.parentNode.insertBefore(diskl,likeEl.nextSibling); }
else{ likeEl.parentNode.appendChild(diskl); }
}else{
diskl.innerHTML=html;
}
return;
}
}catch(e){}
try{
var elm=document.getElementsByTagName("dislike-button-view-model")[0].children[0];
elm.children[0].children[0].style.width="auto";
elm.children[0].children[0].style.paddingRight="15px";
var oldDiskl=document.getElementById("diskl");
if(!oldDiskl){
oldDiskl=document.createElement("span");
oldDiskl.setAttribute("id","diskl");
oldDiskl.innerHTML=dislikes;
oldDiskl.style.marginLeft="5px";
/*2026-11-29 DOM 漂移适配：mweb 图标类已从 yt-spec-button-shape-next__icon（双下划线）
改名为 ytSpecButtonShapeNextIcon（驼峰）。旧类在前（老 DOM/桩测试兼容），新类回退；
两类都找不到时 insertAfter 内部 try/catch 静默，行为与现状一致。*/
insertAfter(elm.getElementsByClassName("yt-spec-button-shape-next__icon")[0]
  || elm.getElementsByClassName("ytSpecButtonShapeNextIcon")[0],oldDiskl);
}else{
oldDiskl.innerHTML=dislikes;
}
}catch(e){}
}

/*Shorts 操作栏宿主（2026-10-25 上游同步 816b6fd）：YouTube 已把 mweb Shorts 操作栏从
reel-player-overlay-actions 迁到 ytwReelActionBarViewModelHost，旧容器在现行页面不存在，
按钮会失挂（catch 静默）。新容器优先（ys 顶部、顺序 收藏/下载），旧容器回退（保持 fork
原顺序 下载/收藏）。定义在顶层：调用点分属不同作用域，嵌套会复刻上游 curtain 的作用域缺陷。*/
function ytproShortsActionBarHost(){
try{
var n=document.getElementsByClassName("ytwReelActionBarViewModelHost");
if(n && n[0]){ return {host:n[0],isNew:true}; }
}catch(e){}
try{
var o=document.getElementsByClassName("reel-player-overlay-actions");
if(o && o[0]){ return {host:o[0],isNew:false}; }
}catch(e){}
return null;
}
function ytproMountShortsBar(ys,ysDown,ysHeart){
var sb=ytproShortsActionBarHost();
if(!sb){ return; }
try{
sb.host.insertBefore(ys,sb.isNew ? sb.host.children[0] : sb.host.children[1]);
}catch(e){}
if(sb.isNew){
ys.appendChild(ysHeart);
ys.appendChild(ysDown);
}else{
ys.appendChild(ysDown);
ys.appendChild(ysHeart);
}
}

/*Shorts 点踩数（2026-10-25 上游同步）：dislike-button-view-model 旧链已随 mweb 改版
失效，改挂到 like-button-view-model（圆点+粗体数字，ytShortsDislikes 判重），旧链保留为回退。*/
function ytproMountShortsDislikes(dislikes){
try{
var tip=document.querySelectorAll('like-button-view-model')[0].children[0].children[0].children[0];
if(!document.getElementById("ytShortsDislikes")){
tip.insertAdjacentHTML("beforeend",'<span style="height:3px;width:3px;border-radius:50%;box-shadow:0px 0px 3px black;margin:3px;background:white">&nbsp;</span><span id="ytShortsDislikes" style="font-weight:bold;text-shadow:0px 0px 3px black;">'+dislikes+'</span>');
}else{
document.getElementById("ytShortsDislikes").innerHTML=dislikes;
}
return;
}catch(e){}
try{document.querySelectorAll('dislike-button-view-model')[0].children[0].children[0].children[0].children[1].children[0].innerHTML=dislikes;}catch(e){}
}

/*THE 0NE AND 0NLY FUNCTION*/
async function pkc(){
ytproApplyPageTheme();
try{ ytproFullSpeedSync(); }catch(e){}

/*Download handoff (2026-10-25，项目所有者指令)：第三方优先，内置面板绝不作为默认路径。
- 装有 YTDLnis → 直接 ACTION_SEND 给它（检测依赖 manifest 新增的 <queries> 声明：
  没有它 Android 11+ 的包可见性过滤会让 getPackageInfo 恒抛异常，默认路径失效）。
- 没装 YTDLnis → 走既有 shareText 桥（通用 ACTION_SEND + createChooser），
  由系统选择器让用户自选其他第三方下载器；choice 不持久化，每次可选。
- 长按下载按钮（500ms，桌面端右键）→ 内置 SABR 面板（#download hash）：
  保留入口但明确非默认。ytproBindBuiltinDownload 负责挂长按并吞掉长按后
  紧随的 click（capture + stopImmediatePropagation），避免双触发。
- 桥缺失（旧 APK）或抛错视为「无第三方」；chooser 桥也不可用时才回退内置
  面板，保证按钮永不死路（AGENTS 5.5 降级要求）。
2026-12-01：两个函数原定义在 watch 分支内，Shorts 分支调用时未定义会抛
  TypeError。提升到 pkc() 顶部，watch 与 Shorts 两个分支共用。*/
function ytproSendToDownloader(){
  var u=window.location.href.replace("m.youtube.com","www.youtube.com");
  var has=false;
  try{
    has=Android.hasThirdPartyDownloader();
  }catch(err){ has=false; }
  if(has){
    try{
      Android.sendToDownloader(u);
      return;
    }catch(err){}
  }
  try{
    Android.shareText(u);
    return;
  }catch(err){}
  window.location.hash="download";
}

/*长按下载按钮 → 内置 SABR 下载面板。挂在按钮元素上；长按触发后用
  capture 阶段 click 监听吞掉本次点击，短按的 click 不受影响。*/
function ytproBindBuiltinDownload(entry){
  var timer=0, fired=false;
  entry.addEventListener("touchstart",function(){
    fired=false;
    timer=setTimeout(function(){
      timer=0; fired=true;
      window.location.hash="download";
    },500);
  },{passive:true});
  entry.addEventListener("touchend",function(){ if(timer){ clearTimeout(timer); timer=0; } },{passive:true});
  entry.addEventListener("touchcancel",function(){ if(timer){ clearTimeout(timer); timer=0; } },{passive:true});
  entry.addEventListener("click",function(e){
    if(fired){
      e.preventDefault();
      e.stopImmediatePropagation();
      fired=false;
    }
  },{capture:true});
  entry.addEventListener("contextmenu",function(e){
    e.preventDefault();
    window.location.hash="download";
  });
}

if(window.location.href.indexOf("youtube.com/watch") > -1){

try{
ytproMountWatchDislikes(dislikes);
}catch(e){}

try{
ytproWatchSaveButtonSync();
ytproInjectWatchSaveButton();
}catch(e){}

/*全屏锁胶囊显隐/兜底维护（docs/design/全屏锁定.md 7 节）*/
try{ ytproLockMaintain(); }catch(e){}














/*Check If Element Already Exists*/
if(document.getElementById("ytproMainDivE") == null){



var ytproMainDivA=document.createElement("div");
ytproMainDivA.setAttribute("id","ytproMainDivE");
/*z-index 降为 2（2026-12-13）：原值 2147483000 是历史遗留。
操作条本身在正常文档流（position:relative），不需要高 z-index；
过高反而会盖住 YouTube 原生 UI（播放器、弹层、面板），
与「只在视频详情页下面安静显示」的目标相违。
上面这个值只需高于同级普通内容，不参与全屏/浮层竞争。
其余浮层（倍速面板、FAB、锁胶囊）各自使用自己的高值，不受影响。*/
ytproMainDivA.setAttribute("style",`
position:relative;left:auto;right:auto;bottom:auto;top:auto;width:100%;height:auto;
z-index:2;display:none;background:${ytproUiTokens().bg};
box-shadow:0 1px 0 ${ytproUiTokens().outline};overflow-x:auto;overflow-y:hidden;
`);
document.body.appendChild(ytproMainDivA);


/*watch 操作条挂载点（2026-12-13）：
  目标位置 = 标题元数据与评论之间。当前 mweb 里标题属于
  ytm-slim-video-metadata-section-renderer（父节点 div.watch-below-the-player），
  插到该 section 之后即为「标题与评论/相关视频之间」。
  旧锚点 slim-video-action-bar-actions / 新紧凑条类名仅作为不同版本 mweb 的备选；
  不使用 ytm-app 作为回退（会挂到 body 末尾，页面底部不可见）。*/
/*把已存在的操作条移动到正确位置（保留节点与事件绑定）。
2026-12-13：已删除无调用点的 ytproWatchBarRelocate；纠偏统一由事件调度的
ytproWatchBarPosition 完成（两者判等条件相同，都是 previousSibling===host）。*/

var ytproMainDiv=document.createElement("div");
if(ytproAbLegacy()){
ytproMainDiv.setAttribute("style",`
width:100%;display:flex;flex-wrap:wrap;align-items:center;
justify-content:flex-start;padding:5px 10px;box-sizing:border-box;
`);
}else{
ytproAbStyle();
ytproMainDiv.className="ytpro-ab";
}
ytproMainDivA.appendChild(ytproMainDiv);

/*Download Button*/
var ytproDownVidElem;
if(ytproAbLegacy()){
ytproDownVidElem=document.createElement("div");
sty(ytproDownVidElem);
ytproDownVidElem.innerHTML=`${downBtn.replace('width="18"','width="24"').replace('height="18"','height="24"')}<span style="margin-left:2px">下载<span>`;
}else{
ytproDownVidElem=ytproAbItem(YTPRO_AB_INNER.down,"下载","下载视频（长按内置 SABR 面板）");
}
ytproMainDiv.appendChild(ytproDownVidElem);
ytproDownVidElem.addEventListener("click",
function(){
ytproSendToDownloader();
});
ytproBindBuiltinDownload(ytproDownVidElem);

/*Copy / share helpers: current title + canonical URL.*/
function ytproCurrentTitle(){
  try{
    var t="";
    if(window.location.pathname.indexOf("shorts") > -1){
      t=document.getElementsByClassName('ytShortsVideoTitleViewModelShortsVideoTitle')[0].textContent;
    }else{
      /*2026-11-29 DOM 漂移适配：标题容器从 slim-video-metadata-header 迁到
      ytVideoMetadataViewModelTitle。新选择器优先，旧的保留为回退（服务端灰度回滚时仍有效）。*/
      t=document.getElementsByClassName('ytVideoMetadataViewModelTitle')[0];
      t=(t||document.getElementsByClassName('slim-video-metadata-header')[0]).textContent;
    }
    return t.replace(/\s+/g," ").trim();
  }catch(e){ return ""; }
}
function ytproCanonUrl(){
  var u=window.location.href.replace("m.youtube.com","www.youtube.com");
  if(localStorage.getItem("ytpro_cleanShare") != "true"){ return u; }
  try{
    var url=new URL(u);
    var p=url.searchParams;
    ["si","pp","feature","src_vid","list"].forEach(function(k){ p.delete(k); });
    return url.toString();
  }catch(e){ return u; }
}
function ytproShareText(){
  return ytproCurrentTitle()+"\n"+ytproCanonUrl();
}

/*Copy Link Button*/
var ytproCopyVidElem;
if(ytproAbLegacy()){
ytproCopyVidElem=document.createElement("div");
sty(ytproCopyVidElem);
ytproCopyVidElem.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 0 24 24" width="24"><path fill="${c}" d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"/></svg><span style="margin-left:2px">复制链接<span>`;
}else{
ytproCopyVidElem=ytproAbItem(YTPRO_AB_INNER.link,"复制链接","复制链接（含标题）");
}
ytproMainDiv.appendChild(ytproCopyVidElem);
ytproCopyVidElem.addEventListener("click",
function(){
var text=ytproShareText();
try{
  Android.copyLink(text);
  Android.showToast("已复制链接（含标题）");
}catch(e){
  var ta=document.createElement("textarea");
  ta.value=text;
  ta.style.position="fixed";ta.style.opacity="0";
  document.body.appendChild(ta);
  ta.select();
  try{document.execCommand("copy");}catch(x){}
  ta.remove();
}
});

/*Share Button*/
var ytproShareVidElem;
if(ytproAbLegacy()){
ytproShareVidElem=document.createElement("div");
sty(ytproShareVidElem);
ytproShareVidElem.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 0 24 24" width="24"><path fill="${c}" d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg><span style="margin-left:2px">分享<span>`;
}else{
ytproShareVidElem=ytproAbItem(YTPRO_AB_INNER.share,"分享","分享视频");
}
ytproMainDiv.appendChild(ytproShareVidElem);
ytproShareVidElem.addEventListener("click",
function(){
try{
Android.shareText(ytproShareText());
}catch(e){}
});

/*YouChat Summarize Button（Gemini AI 快捷总结）
入口策略：复用 YouTube 原生 YouChat 能力，不构造请求。
点击后展开 PAyouchat 面板并点击「总结视频」预设问题。*/
var ytproYouChatElem;
if(ytproAbLegacy()){
ytproYouChatElem=document.createElement("div");
sty(ytproYouChatElem);
ytproYouChatElem.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 0 24 24" width="24"><path fill="'+c+'" d="M1 12c6.075 0 11 4.925 11 11 0-6.075 4.925-11 11-11-6.075 0-11-4.925-11-11 0 6.075-4.925 11-11 11z"/></svg><span style="margin-left:2px">总结</span>';
}else{
ytproYouChatElem=ytproAbItem(YTPRO_AB_INNER.summarize,"总结","总结视频（Gemini AI）");
}
ytproYouChatElem.id="ytproYouChatBtn";
ytproYouChatElem.style.display="none";
ytproMainDiv.appendChild(ytproYouChatElem);
ytproYouChatElem.addEventListener("click",ytproYouChatSummarize);

/*PIP Button*/
var ytproPIPVidElem;
if(ytproAbLegacy()){
ytproPIPVidElem=document.createElement("div");
sty(ytproPIPVidElem);
ytproPIPVidElem.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" height="22" viewBox="0 0 24 24" width="22"><path fill="${c}" d="M18 7h-6c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1h6c.55 0 1-.45 1-1V8c0-.55-.45-1-1-1zm3-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5c0-1.1-.9-2-2-2zm-1 16.01H4c-.55 0-1-.45-1-1V5.98c0-.55.45-1 1-1h16c.55 0 1 .45 1 1v12.03c0 .55-.45 1-1 1z"/></svg><span style="margin-left:8px">画中画<span>`;
}else{
ytproPIPVidElem=ytproAbItem(YTPRO_AB_INNER.pip,"画中画","进入画中画");
}
ytproMainDiv.appendChild(ytproPIPVidElem);
ytproPIPVidElem.addEventListener("click",
function(){
PIPlayer(true);
});

/*Open in Browser Button*/
var ytproOpenVidElem;
if(ytproAbLegacy()){
ytproOpenVidElem=document.createElement("div");
sty(ytproOpenVidElem);
ytproOpenVidElem.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" height="22" viewBox="0 0 24 24" width="22"><path fill="${c}" d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/></svg><span style="margin-left:8px">在浏览器中打开<span>`;
}else{
/*标签短词化为「浏览器」：7 字在项宽内放不下是换行截断根因之一，完整语义放 aria-label。*/
ytproOpenVidElem=ytproAbItem(YTPRO_AB_INNER.open,"浏览器","在浏览器中打开");
}
ytproMainDiv.appendChild(ytproOpenVidElem);
ytproOpenVidElem.addEventListener("click",
function(){
var u=window.location.href.replace("m.youtube.com","www.youtube.com");
try{
var v=document.getElementsByClassName("video-stream")[0];
if(v){ v.pause(); }
}catch{}
Android.oplink(u);
});
/*Aspect Ratio Button*/
var ytproAspectElem;
if(ytproAbLegacy()){
ytproAspectElem=document.createElement("div");
sty(ytproAspectElem);
ytproAspectElem.innerHTML=aspectLabel();
}else{
ytproAspectElem=ytproAbItem(YTPRO_AB_INNER.crop,ytproAbAspectText(),ytproAbAspectAria());
}
ytproAspectElem.id="ytproAspectBtn";
ytproMainDiv.appendChild(ytproAspectElem);
ytproAspectElem.addEventListener("click",cycleAspect);





}





}else if(window.location.href.indexOf("youtube.com/shorts") > -1){

/*Shorts 页不显示锁胶囊；主动维护清理从 watch 全屏切入时的残留（docs/design/全屏锁定.md 5 节路径③）*/
try{ ytproLockMaintain(); }catch(e){}

if(document.getElementById("ytproMainSDivE") == null){
var ys=document.createElement("div");
ys.setAttribute("id","ytproMainSDivE");
ys.setAttribute("style",`width:50px;height:auto;position:relative;display:block;`);
var ystk=ytproUiTokens();


/*Download Button*/
ysDown=document.createElement("div");
ysDown.setAttribute("style",`
height:48px;width:48px;display:flex;align-items:center;justify-content:center;
border-radius:12px;background:${ystk.ghost};border:1px solid ${ystk.outline};
color:${ystk.text};-webkit-tap-highlight-color:transparent;
`);
ysDown.innerHTML=downBtn.replaceAll(`${c}`,`#fff`).replace(`width="24"`,`width="30"`).replace(`height="24"`,`height="30"`);


ysDown.addEventListener("click",
function(){
ytproSendToDownloader();
});
ytproBindBuiltinDownload(ysDown);


/*Heart Button*/
ysHeart=document.createElement("div");
ysHeart.setAttribute("role","button");
ysHeart.setAttribute("aria-label","保存到 YouTube 播放列表");
ysHeart.setAttribute("style",`
height:48px;width:48px;
display:flex;align-items:center;justify-content:center;
border-radius:12px;background:${ystk.ghost};border:1px solid ${ystk.outline};
color:${ystk.text};-webkit-tap-highlight-color:transparent;
`);
ysHeart.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 0 24 24" width="24"><path d="M0 0h24v24H0V0z" fill="none"/><path fill="#fff" d="M19.66 3.99c-2.64-1.8-5.9-.96-7.66 1.1-1.76-2.06-5.02-2.91-7.66-1.1-1.4.96-2.28 2.58-2.34 4.29-.14 3.88 3.3 6.99 8.55 11.76l.1.09c.76.69 1.93.69 2.69-.01l.11-.1c5.25-4.76 8.68-7.87 8.55-11.75-.06-1.7-.94-3.32-2.34-4.28zM12.1 18.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z"/></svg>`;
ytproPlaylistRefreshButton(ysHeart);







try{
ytproMountShortsBar(ys,ysDown,ysHeart);
}catch{}

}

try{ytproMountShortsDislikes(dislikes);}catch{}





/*Watch The old and New URL*
if(ytoldV != window.location.pathname){
fDislikes();
ytoldV=window.location.pathname;
}*/


}else{
/*Non-video pages must not keep any YTPro player controls around*/
ytproRemoveSpeedControls();
/*非 watch 页兜底：清锁胶囊与拦截层（docs/design/全屏锁定.md 5 节路径③）*/
try{ ytproLockMaintain(); }catch(e){}
}

}


/*在祖先链中找指定 class 的节点（老 WebView 无 Element.closest，手工向上走）。*/
function ytproHasAncestorClass(el,cls){
  try{
    var p=el;
    while(p && p!==document.body){
      if(p.className && String(p.className).indexOf(cls)>-1){ return true; }
      p=p.parentElement;
    }
  }catch(e){}
  return false;
}

function ytproWatchBarHost(){
  /*ytm-slim-video-metadata-section-renderer 是自定义标签名，不是 class，必须用TagName。
  关键（2026-12-13 复现修复）：页面里存在多个实例（顶部 ambient-topbar 内也有一个），
  盲取 [0] 会把操作条挂到顶栏尾部（top>4000，页面底部不可见，其他视频全部复现）。
  必须只取父链包含 watch-below-the-player 的那个实例——标题元数据真归属地。*/
  var metas=document.getElementsByTagName("ytm-slim-video-metadata-section-renderer");
  for(var i=0;i<metas.length;i++){
    if(metas[i].parentNode && ytproHasAncestorClass(metas[i],"watch-below-the-player")){ return metas[i]; }
  }
  /*回退 1：标题元素向上爬到所属 section（也校验 watch-below-the-player）。*/
  var byTitle=document.getElementsByClassName("ytVideoMetadataViewModelTitle")[0]
      ||document.getElementsByClassName("slim-video-metadata-header")[0];
  if(byTitle){
    var p=byTitle;
    while(p && p.tagName && p.tagName.toLowerCase()!=="ytm-slim-video-metadata-section-renderer"){ p=p.parentElement; }
    if(p && p.parentNode && ytproHasAncestorClass(p,"watch-below-the-player")){ return p; }
  }
  /*回退 2：watch-below-the-player 的第一个子节点（标题区开头，总比页面底部好）。*/
  var below=document.getElementsByClassName("watch-below-the-player")[0];
  if(below && below.parentNode){ return below; }
  var bar=document.getElementsByClassName("ytCompactifyVideoActionBarViewModelActionButtons")[0]
      ||document.getElementsByClassName("slim-video-action-bar-actions")[0];
  if(bar && bar.parentNode && !ytproHasAncestorClass(bar,"ambient-topbar")){ return bar; }
  return null;
}

/*YouTube 原生弹层/面板是否打开（评论、简介、分享菜单、登录提示等）。

实测到的真实形态（2026-12-13，Pixel_9 / Android 17）：

| 形态 | 标签 | 定位 | 关键属性 |
|---|---|---|---|
| 简介/评论面板 | ytm-engagement-panel | fixed, z-index:4 | 无 role/aria-modal、无 scrim |
| 底部弹层 | bottom-sheet-container | fixed | 打开时自身高度为 0，靠子元素 ytw-scrim 铺满 |
| 登录提示 | dialog.dialog | 内联 | aria-modal=true，有实际高度 |

三种形态没有任何共同属性，逐个列选择器必然再漏（前两次已经踩过）。
因此判据改为按「实质行为」：任何【fixed/absolute 定位】且【覆盖到操作条所在
区域】的可见元素，都视为遮挡层。操作条自己与它的祖先不计入。

这比枚举标签可靠：新形态、改版后的新容器都自动覆盖。
同时保留三条显式判据（dialog open / role=dialog / 全屏遮罩），
用成本低的检查先短路。*/
function ytproModalOpen(bar){
  var w=window.innerWidth||411, h=window.innerHeight||800;
  try{
    var dlg=document.getElementsByTagName("dialog");
    for(var i=0;i<dlg.length;i++){
      if(dlg[i].open){ return true; }
    }
  }catch(e){}
  try{
    var mods=document.querySelectorAll("[aria-modal=true],[role=dialog]");
    for(var j=0;j<mods.length;j++){
      var m=mods[j];
      if(m.hasAttribute("hidden")){ continue; }
      var cs=window.getComputedStyle(m);
      if(!cs || cs.display==="none" || cs.visibility==="hidden"){ continue; }
      return true;
    }
  }catch(e){}
  try{
    var scrims=document.getElementsByClassName("ytw-scrim");
    for(var k=0;k<scrims.length;k++){
      var s=scrims[k];
      if(s.hasAttribute("hidden")){ continue; }
      var sc=window.getComputedStyle(s);
      if(!sc || sc.display==="none" || sc.visibility==="hidden"){ continue; }
      var sr=s.getBoundingClientRect();
      if(sr.width>=w*0.9 && sr.height>=h*0.5){ return true; }
    }
  }catch(e){}
  /*通用兜底一：YouTube 的 engagement panel（简介/评论/分享面板）。
  实测：ytm-engagement-panel 为 position:fixed、z-index:4，无 role/aria-modal、
  无 scrim，却因为操作条在 watch-content 内、未建立更高层叠上下文，实际盖住
  了 z-index:2147483000 的操作条。判据取「存在、可见、高度>100、不是作者工具面板」。*/
  try{
    var eps=document.getElementsByTagName("ytm-engagement-panel");
    for(var p=0;p<eps.length;p++){
      var ep=eps[p];
      if(ep.hasAttribute("hidden")){ continue; }
      var ecs=window.getComputedStyle(ep);
      if(!ecs || ecs.display==="none" || ecs.visibility==="hidden"){ continue; }
      var er=ep.getBoundingClientRect();
      if(er.height>100){ return true; }
    }
  }catch(e){}
  /*通用兜底二：直接问「操作条中心点被谁命中」。
  这是唯一不依赖标签名、改版也不会失效的判据：
  若命中元素既不是操作条也不是它的子元素，就说明有东西盖在操作条上。
  见 ytproBarCovered()，它与本函数分工：本函数回答「弹层开没开」，
  ytproBarCovered() 回答「操作条眼下是否真被盖住」。*/
  return false;
}

/*操作条是否被其他元素实际遮住（命中测试，不依赖标签名）。
只取样操作条区域内的几个点，不做全量扫描，仅在操作条调度时执行。*/
function ytproBarCovered(bar){
  try{
    if(!bar){ return false; }
    var r=bar.getBoundingClientRect();
    if(r.height<=0){ return false; }
    var xs=[0.25,0.5,0.75];
    var ys=[0.3,0.7];
    for(var i=0;i<xs.length;i++){
      for(var j=0;j<ys.length;j++){
        var px=Math.round(r.left+r.width*xs[i]);
        var py=Math.round(r.top+r.height*ys[j]);
        if(py<0 || py>window.innerHeight){ continue; }
        var hit=document.elementFromPoint(px,py);
        if(!hit){ continue; }
        if(hit===bar || bar.contains(hit)){ continue; }
        return true;
      }
    }
  }catch(e){}
  return false;
}

var ytproWatchBarState={
  key:"",
  display:"",
  position:"",
  host:null
};
function ytproWatchBarApply(bar,display,position,host){
  var key=display+"|"+position+"|"+(host ? (host.parentNode ? "host" : "detached") : "none");
  if(ytproWatchBarState.key===key && (!host || ytproWatchBarState.host===host) &&
     bar.style.display===display && bar.style.position===position){ return; }
  ytproWatchBarState.key=key;
  ytproWatchBarState.display=display;
  ytproWatchBarState.position=position;
  ytproWatchBarState.host=host||null;
  bar.style.display=display;
  bar.style.position=position;
  if(position==="relative"){
    bar.style.left="auto";bar.style.right="auto";bar.style.bottom="auto";bar.style.top="auto";
  }else{
    bar.style.left="0";bar.style.right="0";bar.style.bottom="0";bar.style.top="auto";
  }
}

/*位置策略：宿主存在时插入标题元数据之后（标题与评论之间），缺失时使用
底部固定条兜底。只移动同一个节点，保留按钮与事件绑定。
定义在 if 块外：与 ytproModalOpen 同理，块内声明在节点已存在时不存在。*/
function ytproWatchBarPosition(){
  try{
    var bar=document.getElementById("ytproMainDivE");
    if(!bar){ return; }
    var fs=document.fullscreenElement||document.webkitFullscreenElement;
    var pip=(typeof window.isPIP!=="undefined" && window.isPIP);
    var watch=window.location.href.indexOf("youtube.com/watch")>-1;
    /*ytproModalOpen：已知弹层形态（dialog / role=dialog / 遮罩 / engagement-panel）。
    ytproBarCovered：命中测试兜底——无论什么容器盖住操作条区域，都隐藏。
    两者分工：前者便宜，先跑；后者在操作条可见时验证一次。
    顺序很重要：先确认操作条当前处于可见态再判命中，否则 display:none 时
    尺寸为 0、命中测试会误报。*/
    if(!watch||fs||pip){
      ytproWatchBarApply(bar,"none","fixed",null);
      return;
    }
    if(ytproModalOpen(bar)||(bar.style.display!=="none"&&ytproBarCovered(bar))){
      ytproWatchBarApply(bar,"none","fixed",null);
      return;
    }
    var host=ytproWatchBarHost();
    if(host&&host.parentNode){
      if(bar.parentNode!==host.parentNode||bar.previousSibling!==host){ host.parentNode.insertBefore(bar,host.nextSibling); }
      ytproWatchBarApply(bar,"block","relative",host);
    }else{
      if(bar.parentNode!==document.body){ document.body.appendChild(bar); }
      ytproWatchBarApply(bar,"block","fixed",null);
    }
    /*总结按钮显隐与操作条同一调度：外层容器每次重算位置时同步按钮，
    避免独立触发链（初始 800ms + yt-navigate-finish）覆盖不足。*/
    try{ ytproYouChatBtnSync(); }catch(e){}
  }catch(e){}
}

var ytproSyncBarFrame=0;
var ytproSyncFeatureTimer=null;
var ytproSyncFeaturePending=false;
function ytproScheduleSync(bar,features){
  if(bar && !ytproSyncBarFrame){
    var barFrame=window.requestAnimationFrame || function(cb){ return setTimeout(cb,16); };
    ytproSyncBarFrame=barFrame(function(){
      ytproSyncBarFrame=0;
      ytproBindModalObservers();
      try{ ytproWatchBarPosition(); }catch(e){}
    });
  }
  if(features){
    ytproSyncFeaturePending=true;
    if(!ytproSyncFeatureTimer){
      ytproSyncFeatureTimer=setTimeout(function(){
        ytproSyncFeatureTimer=null;
        if(!ytproSyncFeaturePending){ return; }
        ytproSyncFeaturePending=false;
        try{ pkc(); }catch(e){}
        try{ ytproObserverRun(); }catch(e){}
      },180);
    }
  }
}
var ytproModalObservers=[];
function ytproBindModalObservers(){
  var nodes=[];
  try{
    nodes=document.querySelectorAll("ytm-engagement-panel,bottom-sheet-container,dialog,[role='dialog'],[aria-modal='true'],.ytw-scrim");
  }catch(e){ return; }
  for(var i=0;i<nodes.length;i++){
    var node=nodes[i],known=false;
    for(var j=0;j<ytproModalObservers.length;j++){
      if(ytproModalObservers[j]===node){ known=true; break; }
    }
    if(known){ continue; }
    try{
      var modalObserver=new MutationObserver(function(){ ytproScheduleSync(true,false); });
      modalObserver.observe(node,{attributes:true,attributeFilter:["hidden","style","class","aria-hidden","visibility"]});
      ytproModalObservers.push(node);
    }catch(e){}
  }
}
function ytproScheduleNavigationSync(){
  ytproScheduleSync(true,true);
  setTimeout(function(){ ytproScheduleSync(true,true); },300);
  setTimeout(function(){ ytproScheduleSync(true,true); },1200);
}
window.addEventListener("yt-navigate-finish",ytproScheduleNavigationSync);
window.addEventListener("popstate",ytproScheduleNavigationSync);
window.addEventListener("resize",function(){ ytproScheduleSync(true,false); });
window.addEventListener("orientationchange",function(){ ytproScheduleSync(true,false); });
window.addEventListener("fullscreenchange",function(){ ytproScheduleSync(true,true); });
window.addEventListener("webkitfullscreenchange",function(){ ytproScheduleSync(true,true); });
window.addEventListener("visibilitychange",function(){ ytproScheduleSync(true,false); });
setInterval(function(){
  if(window.location.href.indexOf("youtube.com/watch")<0){ return; }
  ytproScheduleSync(true,false);
  try{ ytproYouChatBtnSync(); }catch(e){}
  try{ ytproWatchSaveButtonSync(); }catch(e){}
  try{ ytproInjectWatchSaveButton(); }catch(e){}
},1000);


try{ pkc(); }catch(e){}
ytproScheduleSync(true,true);





///PIP MODE CONFIG
/*PIP layout override: while the activity is inside the system PiP window the
whole WebView is scaled down, so the page chrome (top bar, injected settings
gear, nav) would cover the video. A temporary stylesheet hides that chrome and
stretches the player container to the PiP viewport. Exiting PiP only needs to
drop this one node to restore the original page layout, so no inline style
bookkeeping is required and nothing outside PiP is affected.*/
var YTPRO_PIP_STYLE_ID="ytpro-pip-style";
function applyPipLayout(){
if(document.getElementById(YTPRO_PIP_STYLE_ID)) return;
if(!document.getElementById("player-container-id")) return;
var st=document.createElement("style");
st.id=YTPRO_PIP_STYLE_ID;
st.textContent=`
html,body{margin:0 !important;padding:0 !important;overflow:hidden !important;background:#000 !important;}
ytm-mobile-topbar-renderer,ytm-pivot-bar-renderer{display:none !important;}
#player-container-id{position:fixed !important;top:0 !important;left:0 !important;right:0 !important;bottom:0 !important;width:100% !important;height:100% !important;max-height:none !important;margin:0 !important;transform:none !important;z-index:2147483646 !important;}
#player-container-id .html5-video-player,#player-container-id .html5-video-container,#player-container-id video{width:100% !important;height:100% !important;}
/*hide every player chrome layer: CSS survives YouTube rebuilding the
control-bar nodes, unlike per-element inline display:none*/
#player-container-id .ytp-chrome-bottom,#player-container-id .ytp-chrome-top,#player-container-id .ytp-chrome-controls,#player-container-id .player-controls{display:none !important;}
#player-container-id .ytp-settings-button,#player-container-id .ytp-multicam-button,#player-container-id .ytp-remote-button,#player-container-id .ytp-miniplayer-button,#player-container-id .ytp-fullscreen-button,#player-container-id .ytp-subtitles-button,#player-container-id .ytp-autonav-toggle-button,#player-container-id .ytp-playlist-menu-button{display:none !important;}
.ytp-settings-button,.ytp-multicam-button{display:none !important;}
`;
(document.head||document.documentElement).appendChild(st);
}
function clearPipLayout(){
var st=document.getElementById(YTPRO_PIP_STYLE_ID);
if(st) st.remove();
}
function removePIP(){

isPIP=false;
pauseAllowed = true;
try{ clearPipLayout(); }catch(err){}
ytproUpdateHomeRefreshDebounced();
var v=document.getElementsByClassName('video-stream')[0];
if(v){ try{ v.style.removeProperty('object-fit'); }catch(err){} }
try{ window.dispatchEvent(new Event('resize')); }catch(err){}
try{ applyAspect(); }catch(err){}
if(document.fullscreenElement || document.webkitFullscreenElement){
try{ document.exitFullscreen(); }catch(err){}
}
 
document.getElementsByClassName('video-stream')[0].pause();
setTimeout(()=>{
document.getElementsByClassName('video-stream')[0].play();
},5);


}




function PIPlayer(pip = false){
  
var v=document.getElementsByClassName('video-stream')[0];

 
if(pip){

if(v.getBoundingClientRect().height > v.getBoundingClientRect().width){
Android.pipvid("portrait");
}
else{
Android.pipvid("landscape");
}

return;
}


if(document.fullscreenElement || document.webkitFullscreenElement){
try{ document.exitFullscreen(); }catch(err){}
}
v.play();
pauseAllowed = false;
isPIP=true;
try{ applyPipLayout(); }catch(err){}
try{ hidePipInjected(); }catch(err){}
try{ window.dispatchEvent(new Event('resize')); }catch(err){}
if(v){ try{ v.style.setProperty('object-fit','contain','important'); }catch(err){} }
ytproUpdateHomeRefreshDebounced();

}



















// well this is for bypassing the pause function of Youtube when video is in
// PIP mode , its a workaround for now , until i find a proper method
// to allow the pip mode for the video element , like chromium browsers

HTMLMediaElement.prototype.pause = function(){
  
if (pauseAllowed || PIPause) {
return originalPause.apply(this, arguments);
}

if (this.paused) {
this.play().catch(() => {});
}
};









const originalExitFullscreen = document.exitFullscreen;
const originalRequestFullscreen = Element.prototype.requestFullscreen;

//exit full screen
// 退出全屏请求无条件放行。isPIP 现在仅用于 fullscreenchange 监听器内部
// 清除残留状态，不再拦截任何退出请求。PIP 期间的全屏退出由 removePIP()
// 显式触发且会先复位 isPIP，普通全屏退出不再被残留标志位吞掉。
document.exitFullscreen = function (...args) {
 return originalExitFullscreen.apply(this, args);
};

// Reset the PIP flag whenever the document actually leaves fullscreen, so a
// stale flag can never block a later fullscreen exit.
document.addEventListener("fullscreenchange",function(){
 if(!(document.fullscreenElement || document.webkitFullscreenElement)){
  isPIP=false;
  pauseAllowed=true;
  /*退全屏强制解锁：拦截层不残留（docs/design/全屏锁定.md 5 节路径②）*/
  ytproLockOff();
 }
 ytproUpdateHomeRefreshDebounced();
 /*2026-10-25：进出全屏都重报方向并重放画面比例（自愈；也覆盖 webkit 前缀
 入口绕过 requestFullscreen 补丁的情况）*/
 ytproSyncFullscreen();
});


//request full screen
/*isPlaying 状态上报（2026-11-29）：现代 WebView（Chrome 79+）原生自带 navigator.mediaSession，
bgplay.js 的 polyfill（条件 !('mediaSession' in navigator)）被整体跳过，MainActivity.isPlaying
无人驱动，onUserLeaveHint 的 HOME→PiP 判断恒 false（真机实测复现）。
2026-11-29 真机二次复测（API 37 / Chrome 149）：仅靠 play/pause 事件不可靠——YouTube 自动播放的
play 事件早于脚本安装，之后持续播放不再触发任何 play/pause；navigator.mediaSession.playbackState
也恒为 "none"。因此保留事件监听（手动暂停/播放/换片时即时生效），并增加 500ms 兜底轮询：
直接读主播放器 video-stream 的 paused（权威状态），只在状态变化时上报。
- 事件与轮询统一走 report()，内部去重，重复安装时两个通道写同值，幂等；
- 纯状态写入（Android.reportPlaying 只置 isPlaying，不启动通知服务），
  老 WebView 上 bgplay 桥写的是同值，幂等无冲突；桥缺失时 try/catch 静默（5.5 降级）；
- 500ms 间隔对 PiP 场景足够（用户按 HOME 到 onUserLeaveHint 有秒级窗口），开销可忽略。*/
function ytproReportPlayingInstall(){
  if(document.__ytproReportPlaying){ return; }
  document.__ytproReportPlaying=true;
  var last=null;
  function report(v){
    if(v===last){ return; }
    last=v;
    try{ Android.reportPlaying(v); }catch(err){}
  }
  document.addEventListener("play",function(e){
    var cn=(e.target&&e.target.className&&e.target.className.toString)?e.target.className.toString():"";
    if(cn.indexOf("video-stream")>-1){ report(true); }
  },true);
  document.addEventListener("pause",function(e){
    var cn=(e.target&&e.target.className&&e.target.className.toString)?e.target.className.toString():"";
    if(cn.indexOf("video-stream")>-1){ report(false); }
  },true);
  setInterval(function(){
    var v=document.getElementsByClassName("video-stream")[0];
    if(v){ report(!v.paused); }
  },500);
}
ytproReportPlayingInstall();

/*全屏方向判定：用 videoWidth/videoHeight（视频真实分辨率）判断横竖屏，
而不是 getBoundingClientRect()（那是非全屏下播放器盒子的尺寸，9:16 竖屏
视频在详情页被压成横向盒子时会被误判成横屏）。
2026-11-08 issue #133：元数据未就绪时不再回退盒子尺寸——在平板/横屏设备上，
详情页的 16:9 横向盒子会把 9:16 竖屏视频误判成横屏。此时改为返回 null
（方向未知），由调用方跳过桥接调用、等 loadedmetadata 就绪后再锁定。 */
function ytproFullscreenIsPortraitStrict(){
  var v=document.getElementsByClassName('video-stream')[0];
  if(!v){ return null; }
  try{
    var w=v.videoWidth, h=v.videoHeight;
    if(w>0 && h>0){ return h > w; }
    return null; // 元数据未就绪，方向未知
  }catch(e){ return null; }
}

/*全屏方向/画面自愈（2026-10-25，所有者报告：详情页横屏转全屏竖屏时大小/位置/方向
未自动匹配）。根因：进全屏瞬间视频元数据可能未就绪（videoWidth=0），盒子尺寸回退
在 16:9 详情盒子里会把 9:16 视频误判成横屏；且 fullscreenchange 原本不重放方向与
画面比例，进入全屏后没有任何自愈路径。重报时机：requestFullscreen/webkit 补丁、
fullscreenchange、yt-navigate-finish（全屏自动连播换片重锁方向）、loadedmetadata
（下方全局捕获，元数据就绪后自愈）。Java 侧 fullScreen() 在全屏激活时会重锁方向。

2026-11-08 issue #133 增强：元数据未就绪时不再用盒子尺寸回退值立即锁定方向，
而是返回 null（未知），由 loadedmetadata 自愈在元数据就绪后再锁定。避免平板
横屏下 9:16 竖屏视频被误判为横屏导致方向错误。*/
function ytproSyncFullscreen(){
  /* 2026-11-08 issue #133：Android.fullScreen 的桥接参数是原始 boolean，
     传 null 会被 JS→Java 转成 false（横屏），违背「元数据未就绪不锁方向」的意图。
     因此 strict 返回 null 时跳过桥接调用，等 loadedmetadata 自愈后再锁。 */
  try{
    var ytproP=ytproFullscreenIsPortraitStrict();
    if(ytproP !== null){
      Android.fullScreen(ytproP);
    }
  }catch(e){}
  try{ applyAspect(); }catch(e){}
}

/*loadedmetadata 全局捕获（2026-10-25 二次强化）：loadedmetadata 不冒泡，capture 在
document 上可截获任意 video 的该事件。仅全屏激活时重同步（非全屏换片由
yt-navigate-finish 时机负责），覆盖：进全屏时元数据晚到、全屏中自动连播换片。
2026-11-08 issue #133：元数据就绪后必定有 videoWidth>0，此时 ytproSyncFullscreen
会锁定正确方向，不再依赖盒子尺寸回退。*/
function ytproOnLoadedMetadata(){
  if(document.fullscreenElement || document.webkitFullscreenElement){
    ytproSyncFullscreen();
  }
}
if(!document.__ytproMetaCapture){
  document.__ytproMetaCapture=true;
  document.addEventListener("loadedmetadata", ytproOnLoadedMetadata, true);
}

Element.prototype.requestFullscreen = function (...args) {
// A normal (non-PIP) fullscreen request resets the PIP flag, so a stale flag
// left over from a previous PIP session can never block the exit later.
isPIP=false;
ytproSyncFullscreen();
return originalRequestFullscreen.apply(this, args);
};

/*部分入口走 webkit 前缀 API：同样接入方向/画面同步，否则 onShowCustomView
读到的是启动时的陈旧 portrait 值（2026-10-25 上游同步时发现的旁路）。*/
if (Element.prototype.webkitRequestFullscreen) {
  const originalWebkitRequestFullscreen = Element.prototype.webkitRequestFullscreen;
  Element.prototype.webkitRequestFullscreen = function (...args) {
    isPIP=false;
    ytproSyncFullscreen();
    return originalWebkitRequestFullscreen.apply(this, args);
  };
}






/*Check The Hash Change*/
window.onhashchange=()=>{
try{document.getElementById("outerdownytprodiv").remove();}catch{}

try{document.getElementById("settingsprodiv").remove();}catch{}
//try{document.querySelector("#ytproDownloadIndicator").remove();}catch{}
//try{document.querySelector("#ytProDownloaderDiv").remove();}catch{}
if(window.location.hash == "#download"){
ytproDownVid();
}else if(window.location.hash == "#settings"){
ytproSettings();
}
}



// AdBlocker which removes the ad contents from the fetch requests itself !!
(() => {
const _origFetch = window.fetch;
window.fetch = async function(input, init) {
try {
const url = (typeof input === 'string') ? input : input.url;



//block ad urls
if(url.includes("googleads.g.doubleclick.net") || url.includes("youtube.com/youtubei/v1/player/ad_break") || url.includes("youtube.com/pagead/adview") || url.includes("youtube.com/api/stats/ads")){

//console.log("Blocked",url);
/*fetch 必须返回 Response（2026-12-01）：裸字符串会让调用方的 response.json()/
clone() 抛错。返回 200 + 空 JSON 对象，保持「请求成功但无内容」的语义，
调用方按 JSON 解析不会失败。*/
return new Response('{}', {status:200, statusText:'OK', headers:{'Content-Type':'application/json'}});
}else if(url.includes("youtube.com/youtubei/")){


const response = await _origFetch.apply(this, arguments);



try {

const clone = response.clone();
let data = await clone.json();


//older version
if(data?.responseContext?.webResponseContextExtensionData?.webResponseContextPreloadData?.preloadMessageNames?.[0] == "adSlotRenderer" || data?.responseContext?.webResponseContextExtensionData?.webResponseContextPreloadData?.preloadMessageNames?.[0] == "shortsAdsRenderer"){
data={};
}


//remove the ad content
delete data?.adSlots;
delete data?.playerAds;
delete data?.adPlacements;
delete data?.adBreakHeartbeatParams;


//newer version update: 09 Feb , 2026 23:27 IST
delete data?.[0]?.playerResponse?.adSlots;
delete data?.[0]?.playerResponse?.playerAds;
delete data?.[0]?.playerResponse?.adPlacements;
delete data?.[0]?.playerResponse?.adBreakHeartbeatParams;


const newBody = JSON.stringify(data);

// Build new headers (update content-type + content-length)
const newHeaders = new Headers(response.headers);
/*HTTP Content-Length 是字节数而非字符数（2026-12-01）：中文 JSON 用
newBody.length 会声明偏小。content-length 属 forbidden header，部分环境
Headers.set 会被忽略或抛错，故失败时回退为删除该头。*/
try{
  if(typeof TextEncoder!=="undefined"){
    newHeaders.set("content-length", String(new TextEncoder().encode(newBody).length));
  }else{
    newHeaders.delete("content-length");
  }
}catch(e){
  try{ newHeaders.delete("content-length"); }catch(e2){}
}
newHeaders.set("content-type", "application/json");

// Return modified Response
return new Response(newBody, {
status: response.status,
statusText: response.statusText,
headers: newHeaders
});
} catch (e) {
// not JSON, return original
return response;
}



}

return _origFetch.apply(this, arguments);

} catch (e) { /* ignore logging errors */ }

return _origFetch.apply(this, arguments);


};


})();



//modified XHR for the same purpose
const XHR = window.XMLHttpRequest;
const origOpen = XHR.prototype.open;
const origSend = XHR.prototype.send;

XHR.prototype.open = function(method, url, ...rest) {
this._interceptedMethod = method;
this._interceptedUrl = url;
return origOpen.apply(this, [method, url, ...rest]);
};

XHR.prototype.send = function(body) {
// Block certain URLs
if (
this._interceptedUrl.includes("googleads.g.doubleclick.net") ||
this._interceptedUrl.includes("youtube.com/youtubei/v1/player/ad_break") ||
this._interceptedUrl.includes("youtube.com/pagead/adview") ||
this._interceptedUrl.includes("youtube.com/api/stats/ads")
) {
//console.warn("Blocked:", this._interceptedUrl);
return;
}

// Freeze Homepage (XHR path): mirror the fetch snapshot behavior. When a frozen
// snapshot exists the request is short-circuited into a simulated 200 response;
// otherwise the real browse response is recorded for the next time.
if(localStorage.getItem("freezeHome")=="true" && this._interceptedUrl.indexOf("youtubei/v1/browse")>-1){
try{
var b=ytproFetchBodyText(body);
if(ytproIsHomeBrowse(this._interceptedUrl,b)){
var snap=ytproLoadHomeSnapshot();
if(snap!=null){
ytproFreezeDbg("XHR replay cached home feed");
var x=this;
/*responseType 归一：'' 等价 'text'。回放时按类型构造 response，避免
arraybuffer/document 等类型拿到字符串（2026-12-01 合同修复）。*/
var rt=(x.responseType==="")?"text":x.responseType;
Object.defineProperty(x,"readyState",{configurable:true,get:function(){return 4;}});
Object.defineProperty(x,"status",{configurable:true,get:function(){return 200;}});
Object.defineProperty(x,"statusText",{configurable:true,get:function(){return "OK";}});
Object.defineProperty(x,"responseText",{configurable:true,get:function(){ return (rt==="text")?snap:""; }});
Object.defineProperty(x,"response",{configurable:true,get:function(){
  if(rt==="json"){ try{ return JSON.parse(snap); }catch(e){ return snap; } }
  if(rt==="arraybuffer"){
    try{
      if(typeof TextEncoder!=="undefined"){
        var u8=new TextEncoder().encode(snap);
        return u8.buffer.slice(u8.byteOffset, u8.byteOffset+u8.byteLength);
      }
    }catch(e){}
    return snap;
  }
  /*document / blob / 未知类型：静默降级为字符串，不抛错中断调用方*/
  return snap;
}});
/*只通过事件派发触发一次（2026-12-01）：onreadystatechange / onload /
onloadend 属性处理器由 dispatchEvent 触发，不再手动调用，否则同一回调会
执行两次。*/
try{ x.dispatchEvent(new Event("readystatechange")); }catch(e){}
try{ x.dispatchEvent(new Event("load")); }catch(e){}
try{ x.dispatchEvent(new Event("loadend")); }catch(e){}
return;
}
ytproFreezeDbg("XHR record home feed for next freeze");
this.addEventListener("load",function(){
try{
if(this.status===200&&this.responseText){ ytproSaveHomeSnapshot(this.responseText); }
}catch(e){}
});
}
}catch(e){}
}

return origSend.apply(this, arguments);
};












/****** I LOVE YOU <3 *****/
/*YT ADS BLOCKER*/
function adsBlock(){


try{
document.getElementsByClassName('video-stream')[0].removeAttribute('disablepictureinpicture');
}catch{}


/*Block Ads*/
var ads=document.getElementsByTagName("ad-slot-renderer");
for(var x=ads.length-1;x>=0;x--){
try{ads[x].remove();}catch(e){}
}
try{
document.getElementsByClassName("ad-interrupting")[0].getElementsByTagName("video")[0].currentTime=document.getElementsByClassName("ad-interrupting")[0].getElementsByTagName("video")[0].duration;
document.getElementsByClassName("ytp-ad-skip-button-modern")[0].click();

}catch{}




/*Block Ads*/
try{
document.getElementsByTagName("ytm-promoted-sparkles-web-renderer")[0].remove();
}catch{}
try{
document.getElementsByTagName("ytm-companion-ad-renderer")[0].remove();
}catch{}

/*Remove Open App*/
try{
document.querySelectorAll("a").forEach(function(a){
  if(String(a.href||"").indexOf("intent://")>-1){ a.style.display="none"; }
});
}catch(e){}
/*Remove Promotion Element*/
try{document.getElementsByTagName("ytm-paid-content-overlay-renderer")[0].style.display="none";}catch{}

/*Hide Shorts*/
if(localStorage.getItem("shorts") == "true"){


for( x in document.getElementsByClassName("big-shorts-singleton")){
try{document.getElementsByClassName("big-shorts-singleton")[x].remove();
}catch{}
}

for( x in document.getElementsByTagName("ytm-reel-shelf-renderer")){
try{document.getElementsByTagName("ytm-reel-shelf-renderer")[x].remove();
}catch{}

for( x in document.getElementsByTagName("ytm-shorts-lockup-view-model")){
try{document.getElementsByTagName("ytm-shorts-lockup-view-model")[x].remove();
}catch{}

}

}
}




}





//Add Maximize Gesture
function addMaxButton(){


var pElem=document.getElementById('player-container-id');
var Ve=document.getElementById('player');
var Vv=document.getElementsByClassName('video-stream')[0];



if(pElem === document.fullscreenElement){


try{
if(zoomIn){
Ve.style.transform=`scale(${scale})`;
}else{
Ve.style.transform="scale(1)";  
}
}catch{}


}else{
try{
Ve.style.transform="scale(1)";
}catch{}
}


}


var YTPRO_NATIVE_SPEED_PRESETS=[0.5,0.75,0.9,1,1.25,1.5,2,3];
function ytproEnsureNativeSpeedStyle(){
  if(document.getElementById("ytproNativeSpeedStyle")){ return; }
  var st=document.createElement("style");
  st.id="ytproNativeSpeedStyle";
  st.textContent=".ytwVariableSpeedControllerViewModelButtonContainer [data-ytpro-speed].ytpro-speed-active button{box-shadow:inset 0 0 0 2px currentColor;}";
  (document.head||document.documentElement).appendChild(st);
}
function ytproUpdateNativeSpeedActive(rate){
  var r=(typeof rate==="number")?rate:parseFloat(rate);
  if(isNaN(r)){ return; }
  var btns=document.querySelectorAll(".ytwVariableSpeedControllerViewModelButtonContainer [data-ytpro-speed]");
  for(var i=0;i<btns.length;i++){
    var v=parseFloat(btns[i].getAttribute("data-ytpro-speed"));
    var on=Math.abs(v-r)<0.001;
    if(on){ btns[i].classList.add("ytpro-speed-active"); }
    else{ btns[i].classList.remove("ytpro-speed-active"); }
  }
}
function ytproApplyNativeSpeedPresets(el){
  if(!el){ return; }
  var current=el.querySelectorAll("[data-ytpro-speed]");
  if(current.length===YTPRO_NATIVE_SPEED_PRESETS.length){
    var v0=document.querySelector(".video-stream");
    ytproUpdateNativeSpeedActive(v0 ? v0.playbackRate : 1);
    return;
  }
  var tmpl=el.querySelector("ytw-variable-speed-controller-speed-button-view-model");
  if(!tmpl){ return; }
  ytproEnsureNativeSpeedStyle();
  var frag=document.createDocumentFragment();
  for(var i=0;i<YTPRO_NATIVE_SPEED_PRESETS.length;i++){
    (function(rate){
      var node=tmpl.cloneNode(true);
      node.setAttribute("data-ytpro-speed",String(rate));
      var btn=node.querySelector("button") || node;
      btn.setAttribute("aria-label",rate+"x");
      var text=node.querySelector(".ytSpecButtonShapeNextButtonTextContent");
      if(text){ text.textContent=rate+"x"; }
      var label=node.querySelector(".ytwVariableSpeedControllerSpeedButtonViewModelSpeedLabel");
      if(label){ label.remove(); }
      btn.addEventListener("click",function(e){
        e.preventDefault();
        e.stopPropagation();
        var slider=document.getElementById("slider");
        if(slider){
          slider.value=String(rate);
          try{ slider.dispatchEvent(new Event("input",{bubbles:true})); }catch(err){}
        }
        var video=document.querySelector(".video-stream");
        if(video){ try{ video.playbackRate=rate; }catch(err){} }
        ytproUpdateNativeSpeedActive(rate);
      });
      frag.appendChild(node);
    })(YTPRO_NATIVE_SPEED_PRESETS[i]);
  }
  el.innerHTML="";
  el.appendChild(frag);
  var v1=document.querySelector(".video-stream");
  ytproUpdateNativeSpeedActive(v1 ? v1.playbackRate : 1);
}
function extraSpeed(){
  var el=document.querySelector(".ytwVariableSpeedControllerViewModelButtonContainer");
  if(!el) return;
  var slider=document.getElementById("slider");
  if(slider && !slider.__ytproSpeedBound){
    slider.__ytproSpeedBound=true;
    var maxRate=YTPRO_SPEED_PRESETS[YTPRO_SPEED_PRESETS.length-1];
    if(parseFloat(slider.max)!==maxRate){
      slider.max = maxRate;
      slider.ariaValueMax = String(maxRate);
    }
    slider.addEventListener("input", function(){
      var video = document.querySelector(".video-stream");
      if (video){ video.playbackRate = parseFloat(slider.value); }
    });
  }
  ytproApplyNativeSpeedPresets(el);
}

/* ---- YTPro player controls ---- */
/*Speed button: injected into the native controls row right before the
autoplay toggle (fallback: CC button, then settings gear), so it shares the
line with autoplay / CC / gear and hides together with them. The whole
cluster is shifted left by one native button slot (margin-right on the row
container) so the gear lands where CC used to be, per the agreed layout.
Clicking the pill opens a single horizontal strip of presets right below it;
one tap applies - no nested dialogs. Nothing is ever appended to
.ytwVariableSpeedControllerViewModelButtonContainer (that crowded YouTube's
own speed sheet and clipped its preset numbers).*/

function ytproPlayerEl(){
  return document.getElementById("movie_player") || document.querySelector(".html5-video-player");
}

function ytproRemoveSpeedControls(){
  ["ytproSpeedPill","ytproSpeedPanel"].forEach(function(id){
    var el=document.getElementById(id);
    if(el){ el.remove(); }
  });
  if(ytproAutohideObs){ ytproAutohideObs.disconnect(); }
  ytproAutohideObs=null;
  ytproAutohideOverlay=null;
}

function ytproRemoveSpeedPill(){
  /*只清旧顶栏胶囊残留；面板由操作条/全屏倍速入口管理，不在这里移除。
  2026-12-13：旧实现连面板一起清，pkc 每轮调用会把刚打开的面板立刻删掉。*/
  var pill=document.getElementById("ytproSpeedPill");
  if(pill){ pill.remove(); }
}

var ytproAutohideObs=null;
var ytproAutohideOverlay=null;
function bindAutohideWatch(player){
  if(ytproAutohideObs){ return; }
  ytproAutohideObs=new MutationObserver(function(){
    ytproFabsSync();
    try{ ytproLockMaintain(); }catch(e){}
    if(player.classList.contains("ytp-autohide")){
      var panel=document.getElementById("ytproSpeedPanel");
      /*面板打开期间保留，避免用户还没点档位就被控制条自动隐藏移除。*/
      if(panel){ try{ player.classList.remove("ytp-autohide"); }catch(e){} }
    }
  });
  ytproAutohideObs.observe(player,{attributes:true,attributeFilter:["class"]});
  var ytproAutohideOv=document.getElementById("player-control-overlay");
  if(ytproAutohideOv){
    ytproAutohideObs.observe(ytproAutohideOv,{attributes:true,attributeFilter:["class"]});
    ytproAutohideOverlay=ytproAutohideOv;
  }
}

function buildSpeedStrip(){
  var strip=document.createElement("div");
  strip.id="ytproSpeedPanel";
  /*宽度锁定为「每行 5 档」（2026-12-13）：
  5×56 + 4×8 + 左右内边距 20 = 332px。不锁定的话容器（实际可用 403px）
  一行能塞 6 个，10 档会变成 6+4，与文档描述的 5+5 不符。
  固定宽度后每行恰满 5 档，不会因视口宽度变化而重新分行。*/
  strip.setAttribute("style","position:absolute;z-index:2147483646;display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;justify-content:center;width:332px;background:rgba(18,18,18,.95);border-radius:16px;padding:10px 10px 2px 10px;box-shadow:0 4px 16px rgba(0,0,0,.5);pointer-events:auto;");
  YTPRO_SPEED_PRESETS.forEach(function(r){
    var it=document.createElement("div");
    it.setAttribute("data-rate",String(r));
    it.textContent=r+"x";
    /*两行网格（每行 5 档）：固定项宽 56px，不依赖 gap（老 WebView 兼容）。
    第 5、10 档取消右 margin，让 5 档恰好占满一行。*/
    var mr=((YTPRO_SPEED_PRESETS.indexOf(r)+1)%5===0)?"0 0 8px 0":"0 4px 8px 4px";
    it.setAttribute("style","width:56px;height:40px;line-height:40px;margin:"+mr+";border-radius:12px;font-size:14px;font-weight:600;color:#fff;background:rgba(255,255,255,.12);cursor:pointer;text-align:center;box-sizing:border-box;");
    it.addEventListener("click",function(e){
      e.stopPropagation();
      YTProSpeed.set(r);
      closeStrip();
    });
    strip.appendChild(it);
  });
  /*必须在冒泡阶段停止：capture 阶段在 strip 截断会让点击到不了子档位，
  这正是“点击后无法确认倍速”的根因。冒泡阶段 target 先收到，再到 strip 停住，
  既保留档位点击又阻止冒泡到 document 关闭器。*/
  strip.addEventListener("click",function(e){ e.stopPropagation(); },false);
  strip.addEventListener("touchstart",function(e){ e.stopPropagation(); },{passive:true});
  var closeStrip=function(){
    if(strip.parentNode){ strip.remove(); }
    document.removeEventListener("touchstart",onDocDown,true);
    document.removeEventListener("mousedown",onDocDown,true);
  };
  var onDocDown=function(e){
    if(strip.contains(e.target)){ return; }
    var pill=document.getElementById("ytproSpeedPill");
    if(pill && pill.contains(e.target)){ return; }
    closeStrip();
  };
  setTimeout(function(){
    document.addEventListener("touchstart",onDocDown,true);
    document.addEventListener("mousedown",onDocDown,true);
  },0);
  return strip;
}

function toggleSpeedStrip(pill){
  var old=document.getElementById("ytproSpeedPanel");
  if(old){ old.remove(); return; }

  var strip=buildSpeedStrip();
  var host=document.getElementById("player-container-id")||document.body;
  host.appendChild(strip);
  YTProSpeed.updateLabel(YTProSpeed.current);

  var hr=host.getBoundingClientRect();
  var pr=pill.getBoundingClientRect();
  var left=pr.left-hr.left+pr.width/2-strip.offsetWidth/2;
  left=Math.max(12,Math.min(left,hr.width-strip.offsetWidth-12));
  strip.style.left=left+"px";
  var below=pr.bottom-hr.top+8;
  if(below+strip.offsetHeight < hr.height-8){ strip.style.top=below+"px"; }
  else{ strip.style.top=(pr.top-hr.top-strip.offsetHeight-8)+"px"; }
}

function injectSpeedControls(){
  if(typeof window.isPIP!=="undefined" && window.isPIP){ ytproRemoveSpeedControls(); return; }
  var video=document.querySelector(".video-stream");
  if(video){ bindSpeedWatch(video); }

  if(window.location.href.indexOf("youtube.com/watch") < 0){ ytproRemoveSpeedControls(); return; }

  if(video){ YTProSpeed.ensureVideoReset(video); }

  var player=ytproPlayerEl();
  if(player){ bindAutohideWatch(player); }

  if(localStorage.getItem("ytproSpeedBtn") == "false"){
    ytproRemoveSpeedPill();
    return;
  }

  /*倍速入口：播放器设置菜单（原生）与全屏 FAB 容器内的胶囊
  （ytproFullSpeedFab，见 ytproFullSpeedSync），两者共用 YTProSpeed 状态。*/
  ytproRemoveSpeedPill();
  return;
}

/*锚点链说明保留备查（顶栏胶囊已移除，不再使用）：桌面形态用 .ytp-*；
m.youtube.com 用 .player-settings-icon / .ytmClosedCaptioningButtonButton /
.ytwAutonavToggleButtonHost。mweb 顶栏胶囊需爬到 PLAYER-TOP-CONTROLS 行层
插为行首元素，否则会撑破原生包装组件。若未来恢复顶栏胶囊，按此实现。*/
function ytproSpeedPillLegacyInject_UNUSED(){
  var gear=document.querySelector(".ytp-settings-button")||document.querySelector(".player-settings-icon");
  var cc=document.querySelector(".ytp-subtitles-button")||document.querySelector(".ytmClosedCaptioningButtonButton");
  var auto=document.querySelector(".ytp-autonav-toggle-button")||document.querySelector(".ytwAutonavToggleButtonHost");
  var anchor=auto||cc||gear;
  if(!anchor || !anchor.isConnected){ return; }

  /*mweb 顶栏结构与桌面不同：三个原生按钮各住在一个按单按钮尺寸定做的包装组件里
  （player-autonav-toggle / 字幕开关组件 / 设置按钮的匿名 div）。旧实现把药丸插成
  「按钮的兄弟」，等于塞进包装组件内部：包装被撑大、自动播放按钮被挤到第二行，
  顶部控件不再处于同一水平线（2026-09-29 模拟回归）。mweb 必须爬到顶栏行层——
  player-top-controls 的直接子 div——把药丸插成该行的第一个元素，原生组件不动。
  桌面形态（.ytp-right-controls 本身就是行）保持旧行为：按钮的兄弟＝同行插槽。
  不用 Element.closest（老 WebView 可能没有），手工向上走 parentNode。*/
  var mountParent=anchor.parentElement;
  var mountBefore=anchor;
  try{
    var n=anchor;
    while(n && n.parentElement){
      if(String(n.parentElement.tagName).toUpperCase()=="PLAYER-TOP-CONTROLS"){
        mountParent=n;
        mountBefore=n.firstElementChild;
        break;
      }
      n=n.parentElement;
    }
  }catch(e2){}

  var pill=document.getElementById("ytproSpeedPill");
  if(pill && (!pill.isConnected || pill.parentElement!==mountParent)){ pill.remove(); pill=null; }
  if(pill && mountBefore!==pill && pill.nextElementSibling!==mountBefore){ mountParent.insertBefore(pill,mountBefore); }
  if(!pill){
    pill=document.createElement("div");
    pill.id="ytproSpeedPill";
    pill.setAttribute("style","display:flex;align-items:center;justify-content:center;min-width:36px;height:40px;padding:0 8px;color:#fff;font-size:13px;font-weight:500;pointer-events:auto;cursor:pointer;text-shadow:0 0 2px rgba(0,0,0,.5);");
    pill.textContent=YTProSpeed.current+"x";
    pill.addEventListener("click",function(e){
      e.stopPropagation();
      toggleSpeedStrip(pill);
    });
    pill.addEventListener("touchstart",function(e){ e.stopPropagation(); },{passive:true});
    mountParent.insertBefore(pill,mountBefore);
  }

  /*Shift the whole button cluster left by one native slot so the gear takes
  CC's old spot, CC takes autoplay's, autoplay moves one further left and the
  pill occupies the vacated slot (agreed layout). Measured live, applied once
  per container instance so re-injection never stacks offsets.
  mweb 顶栏是另一套结构，不做这个偏移，避免把错误的 margin 加到容器上。*/
  var container=anchor.parentElement;
  var desktopCluster=!!(gear && gear.classList && gear.classList.contains("ytp-settings-button"));
  var gr=gear?gear.getBoundingClientRect():null;
  var cr=cc?cc.getBoundingClientRect():null;
  var slot=(gr && cr && gr.left>cr.left)?Math.round(gr.left-cr.left):44;
  if(desktopCluster && container && !container.__ytproShiftApplied && slot>8){
    container.__ytproShiftApplied=true;
    container.style.marginRight=slot+"px";
  }

  /*controls went away or auto-hid: drop the open strip too*/
  var panel=document.getElementById("ytproSpeedPanel");
  if(panel){
    var player=ytproPlayerEl();
    if(panel.getAttribute("data-mount")!=="bar" && !pill.isConnected){ panel.remove(); }
  }
}


//https://youtube.com/watch?v=SInH_fP0deQ



/*Aspect ratio control*/
function aspectMode(){
  return localStorage.getItem("aspectMode") || "fit";
}

/*轻量模式：关闭动画/过渡并给 feed 图片加 content-visibility。
选择器用 :not(#movie_player) 排除播放器容器，不影响播放器自身动画。
老 WebView 若不支持 content-visibility 会忽略该声明，不影响其余规则。*/
function ytproApplyLite(){
  var el=document.getElementById("ytpro_lite");
  if(localStorage.getItem("ytpro_lite") != "true"){
    if(el){ el.remove(); }
    return;
  }
  if(!el){
    el=document.createElement("style");
    el.id="ytpro_lite";
    (document.head||document.documentElement).appendChild(el);
  }
  el.textContent=":not(#movie_player):not(#movie_player *){animation-duration:0.001ms!important;transition-duration:0.001ms!important}img[src*=\"i.ytimg.com\"]:not(#movie_player):not(#movie_player *){content-visibility:auto}";
}

/*4 组内容隐藏开关（ytpro_hideStyles 存 JSON 对象）。与 Hide Shorts 独立：
Hide Shorts 是 DOM remove，这里是 CSS display:none。选择器取 m.youtube.com 移动端
渲染器。2026-12-01：含 :has() 的规则必须与普通选择器拆成两条独立规则——
旧引擎不支持 :has() 时，同一逗号选择器列表会整条失效，连带普通选择器一起
失效，而不是只忽略 :has() 部分。*/
var YTPRO_HIDE_STYLES={
  "hide-related-videos":{
    label:"隐藏相关视频",
    css:"ytm-watch-next-secondary-results-renderer,ytm-item-section-renderer[section-identifier='related-items']{display:none!important}"
  },
  "hide-end-screens":{
    label:"隐藏片尾卡片（同时隐藏片尾订阅卡片）",
    css:".ytp-ce-element,.ytp-endscreen-content,.ytp-pause-overlay{display:none!important}"
  },
  "hide-community-posts":{
    label:"隐藏社区帖",
    css:"ytm-post-renderer,ytm-backstage-post-thread-renderer{display:none!important}\nytm-rich-section-renderer:has(ytm-post-renderer){display:none!important}"
  },
  "hide-mix-playlist":{
    label:"隐藏 Mixes 播放列表",
    css:"ytm-compact-radio-renderer,ytm-compact-playlist-renderer{display:none!important}\nytm-rich-item-renderer:has(ytm-compact-playlist-renderer){display:none!important}"
  }
};

function ytproHideStylesApply(){
  var el=document.getElementById("ytpro_user_builtin");
  var cfg={};
  try{ cfg=JSON.parse(localStorage.getItem("ytpro_hideStyles")||"{}")||{}; }catch(e){ cfg={}; }
  var css="";
  for(var k in YTPRO_HIDE_STYLES){
    if(cfg[k]===true){ css+="/*"+YTPRO_HIDE_STYLES[k].label+"*/\n"+YTPRO_HIDE_STYLES[k].css+"\n"; }
  }
  if(!css){ if(el){ el.remove(); } return; }
  if(!el){ el=document.createElement("style"); el.id="ytpro_user_builtin"; (document.head||document.documentElement).appendChild(el); }
  el.textContent=css;
}

function ytproHideStyleState(k,part){
  /*渲染 hideStyles JSON 开关的样式：part 0=轨道（裸颜色），1=圆点（完整声明）*/
  var cfg={};
  try{ cfg=JSON.parse(localStorage.getItem("ytpro_hideStyles")||"{}")||{}; }catch(e){ cfg={}; }
  var on=(cfg[k]===true);
  if(part==1){ return ytproSwKnob(on); }
  return ytproSwTrack(on);
}

function ytproToggleHideStyle(k){
  if(!YTPRO_HIDE_STYLES[k]) return;
  var cfg={};
  try{ cfg=JSON.parse(localStorage.getItem("ytpro_hideStyles")||"{}")||{}; }catch(e){ cfg={}; }
  cfg[k]=!cfg[k];
  localStorage.setItem("ytpro_hideStyles",JSON.stringify(cfg));
  ytproHideStylesApply();
}

/*SB 分类开关的胶囊样式（docs/design/SB分类跳过.md）：part 0=轨道, 1=圆点，
配色与 ytproHideStyleState 完全一致，避免面板内出现两种开关样式。*/
function ytproSbCatState(k,part){
  var on=ytproSbCatEnabled(k);
  if(part==1){ /*圆点：开=靠右，关=靠左。返回完整声明串*/ return ytproSwKnob(on); }
  /*轨道：只返回颜色值，供模板 background:${...} 与 el.style.background 共用*/
  return ytproSwTrack(on);
}

function ytproToggleSbCat(k){
  if(!YTPRO_SB_CATEGORIES){ return; }
  var known=false;
  for(var i=0;i<YTPRO_SB_CATEGORIES.length;i++){ if(YTPRO_SB_CATEGORIES[i].key===k){ known=true; break; } }
  if(!known){ return; }
  var cfg={};
  try{ cfg=JSON.parse(localStorage.getItem("ytpro_sbCats")||"{}")||{}; }catch(e){ cfg={}; }
  /*ytproSbCatEnabled 语义是「非 false 即开」，这里取反也要走同一谓词*/
  cfg[k]=!ytproSbCatEnabled(k);
  localStorage.setItem("ytpro_sbCats",JSON.stringify(cfg));
  ytproSbCatApply();
}

/*切换类别后绿条不会自动重画（skipSponsor 只在 #sDiv 不存在时才追加），
必须主动移除，让下一次 ontimeupdate 按新配置重画。*/
function ytproSbCatApply(){
  var d=document.getElementById("sDiv");
  if(d){ d.remove(); }
}

function applyAspect(){
  var v=document.getElementsByClassName('video-stream')[0];
  if(!v) return;
  var m=aspectMode();
  var fit = m === "fill" ? "fill" : (m === "crop" ? "cover" : "contain");
  try{ v.style.objectFit = fit; }catch(err){}
}

function cycleAspect(){
  var m=aspectMode();
  var next = m === "fit" ? "fill" : (m === "crop" ? "fit" : "crop");
  localStorage.setItem("aspectMode", next);
  applyAspect();
  updateAspectButton();
}

function aspectLabel(){
  var m=aspectMode();
  var t = m === "fill" ? "填充" : (m === "crop" ? "裁剪" : "适应");
  return `<svg xmlns="http://www.w3.org/2000/svg" height="22" viewBox="0 0 24 24" width="22"><path fill="${c}" d="M19 5v14H5V5h14zm0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"/></svg><span style="margin-left:8px">画面比例：${t}<span>`;
}

function updateAspectButton(){
  var b=document.getElementById("ytproAspectBtn");
  if(!b){ return; }
  /*新样式按钮走统一模板（含「比例：X」短词化），旧目标（legacy）走原 aspectLabel。*/
  if(String(b.className||"").indexOf("ytpro-ab-btn")>-1){
    b.innerHTML=ytproAbIcon(YTPRO_AB_INNER.crop)+'<span>'+ytproAbAspectText()+'</span>';
    b.setAttribute("aria-label",ytproAbAspectAria());
  }else{
    b.innerHTML=aspectLabel();
  }
}


/*Mutation Observer*/
//as i have been developing YTPRO for almost 4 years now
//thus it still contains the code which i used when i was a
//totally noob in copy pasting , that time i wasn't aware of
//plenty of things and by which i used `setInterval` instead
//of mutation observer , i shall be optimizing the code in future
//releases but rn only a few code blocks will be in the obesrver

const targetNode = document.body;
const config = { childList: true, subtree: true };

/* MutationObserver 节流（2026-11-08，issue #155 过热修复）：
   DOM 变化是爆发式的（一次交互触发几十次 mutation），若每次都同步执行
   extraSpeed/adsBlock/applyAspect 等开销较大的回调，会显著推高 CPU 占用。
   采用「首个变化开启 200ms 窗口，窗口内的后续变化合并到同一次执行」的节流：
   - 待执行期间不再排新定时器、也不重置计时器，所以执行时机是首个变化后
     约 200ms，而不是最后一次变化后 200ms；
   - 不改成「每次变化都重置计时器」的原因是防饿死：YouTube 页面的小 mutation
     持续不断，每次重置会让回调被无限推迟，设置入口/控件显隐等更新永远不出现；
   - 回调本身用 requestAnimationFrame 包裹，避免阻塞主线程渲染。
   实测（browser-sim）：9ms 内 120 次 mutation 只排 1 个定时器；
   ytproObserverRun 自身改 DOM 会再次触发观察器，稳态约每 200ms 运行一次。 */
var ytproObserverPending=false;
var ytproObserverTimer=null;
function ytproObserverFlush(){
  ytproObserverTimer=null;
  if(ytproObserverPending){
    ytproObserverPending=false;
    requestAnimationFrame(function(){
      ytproObserverRun();
    });
  }
}
function ytproObserverRun(){


//watch 页原生「保存到播放列表」按钮复用
try{ ytproWatchSaveButtonSync(); ytproInjectWatchSaveButton(); }catch(e){}

//speed

extraSpeed();

//ytpro speed pill + screenshot pill inside the native controls bar
injectSpeedControls();

//PiP: 清理注入元素 + 隐藏原生齿轮; 全屏右下角快捷按钮组同步
hidePipInjected();
ytproFabsSync();
  
//ads Block
adsBlock();


//mE button
addMaxButton();

//aspect ratio
applyAspect();

//lite mode style
ytproApplyLite();

//user builtin content-hiding styles
ytproHideStylesApply();

//settingsTab
addSettingsTab();


/* 2026-11-08 issue #133：元数据未就绪时不锁方向（null），
   只在确实知道横竖屏时才上报，避免平板横屏盒子误判。
   2026-12-01：非全屏不主动上报方向——普通播放页会误触发原生方向逻辑；
   全屏内的自愈由 ytproSyncFullscreen 在导航/全屏事件/loadedmetadata 承担。*/
try{
  var ytproStrict=ytproFullscreenIsPortraitStrict();
  if(ytproStrict !== null && (document.fullscreenElement || document.webkitFullscreenElement)){
    Android.fullScreen(ytproStrict);
  }
}
catch{}


}

function ytproMutationNodeKind(node){
  var p=node;
  while(p && p.nodeType===1){
    var tag=String(p.tagName||"").toLowerCase();
    var id=String(p.id||"").toLowerCase();
    var cls=String(p.className||"").toLowerCase();
    var section="";
    try{ section=String(p.getAttribute("section-identifier")||"").toLowerCase(); }catch(e){}
    var mark=tag+" "+id+" "+cls;
    if(mark.indexOf("ytpro")>=0){ return "ignore"; }
    if(mark.indexOf("ytm-comment")>=0 || mark.indexOf("comment-thread")>=0 ||
       mark.indexOf("related-items")>=0 || mark.indexOf("watch-next")>=0 ||
       mark.indexOf("ytm-rich-item-renderer")>=0 || section.indexOf("comment")>=0 ||
       section.indexOf("related")>=0 || section.indexOf("watch-next")>=0){ return "ignore"; }
    if(mark.indexOf("ytm-engagement-panel")>=0 || mark.indexOf("bottom-sheet-container")>=0 ||
       mark.indexOf("dialog")>=0 || mark.indexOf("ytw-scrim")>=0){ return "bar"; }
    if(mark.indexOf("watch-below-the-player")>=0 || mark.indexOf("ytm-slim-video-metadata")>=0 ||
       mark.indexOf("ytvideo")>=0 ||
       mark.indexOf("compactifyvideoactionbar")>=0 || mark.indexOf("slim-video-action-bar")>=0 ||
       mark.indexOf("movie_player")>=0 || mark.indexOf("player-container-id")>=0 ||
       mark.indexOf("video-stream")>=0 || mark.indexOf("ytp-")>=0 ||
       mark.indexOf("speed")>=0 || mark.indexOf("dislike")>=0 ||
       mark.indexOf("ad-slot-renderer")>=0 || mark.indexOf("ad-interrupting")>=0 ||
       mark.indexOf("ytm-promoted-sparkles-web-renderer")>=0 ||
       mark.indexOf("ytm-companion-ad-renderer")>=0 ||
       mark.indexOf("ytm-paid-content-overlay-renderer")>=0 ||
       mark.indexOf("ytp-ad-")>=0){ return "feature"; }
    p=p.parentElement;
  }
  return "none";
}
function ytproMutationKinds(records){
  var bar=false,features=false;
  for(var i=0;i<records.length;i++){
    var record=records[i];
    var kind=ytproMutationNodeKind(record.target);
    if(kind==="ignore"){ continue; }
    if(kind==="bar"){ bar=true; }
    if(kind==="feature"){ features=true; }
    if(record.addedNodes){
      for(var j=0;j<record.addedNodes.length;j++){
        var childKind=ytproMutationNodeKind(record.addedNodes[j]);
        if(childKind==="bar"){ bar=true; }
        if(childKind==="feature"){ features=true; }
      }
    }
    if(record.target && record.target.nodeType===1){
      var targetTag=String(record.target.tagName||"").toLowerCase();
      if(targetTag==="ytm-engagement-panel" || targetTag==="bottom-sheet-container" ||
         targetTag==="dialog" || targetTag==="ytw-scrim"){ bar=true; }
    }
  }
  return {bar:bar||features,features:features};
}
const observer = new MutationObserver(function(records){
  var kinds=ytproMutationKinds(records||[]);
  if(!kinds.bar && !kinds.features){ return; }
  ytproScheduleSync(kinds.bar,kinds.features);
});

// Start observing changes in the body
observer.observe(targetNode, config);




/* ---- Fullscreen quick actions + PiP cleanup ---- */
/*Fullscreen right-bottom FAB cluster (screenshot + more videos), shown only
while the document is fullscreen, fading together with the native ytp-autohide
chrome. Mounted inside the live fullscreen element because onShowCustomView
paints only the fullscreen subtree — body-mounted overlays never render. In
PiP mode (window.isPIP) every YTPro injectable is removed and YouTube's own
player chrome is hidden via the ytpro-pip-style CSS, so no residual
gear/pill/FAB lingers in the tiny PiP window.*/

var ytproPipGearHidden=false;

function hidePipInjected(){
  if(typeof window.isPIP==="undefined" || !window.isPIP){
    if(ytproPipGearHidden){
      var gear=document.querySelector(".ytp-settings-button");
      if(gear){ gear.style.display=""; }
      ytproPipGearHidden=false;
    }
    return;
  }
  ["ytproSpeedPill","ytproSpeedPanel","ytproFullFabs"].forEach(function(id){
    var el=document.getElementById(id);
    if(el){ el.remove(); }
  });
  var gear=document.querySelector(".ytp-settings-button");
  if(gear){ gear.style.display="none"; ytproPipGearHidden=true; }
}

var YTPRO_MORE_SVG=`<svg xmlns="http://www.w3.org/2000/svg" height="22" viewBox="0 0 24 24" width="22" fill="#fff"><path d="M4 6h2v2H4V6zm0 5h2v2H4v-2zm0 5h2v2H4v-2zm16-8v2H8V8h12zm0 5v2H8v-2h12zm0 5v2H8v-2h12z"/></svg>`;

function ytproFabsHost(){
  var h=document.getElementById("ytproFullFabs");
  var fsEl=document.fullscreenElement||document.webkitFullscreenElement||document.body;
  if(h && h.parentNode!==fsEl){ h.remove(); h=null; }
  if(!h){
    h=document.createElement("div");
    h.id="ytproFullFabs";
    h.setAttribute("style","position:fixed;right:12px;bottom:96px;z-index:2147483646;display:flex;flex-direction:column;align-items:center;gap:10px;pointer-events:none;visibility:hidden;");
    fsEl.appendChild(h);
  }
  return h;
}

function ytproFab(svg,title,cb){
  var d=document.createElement("div");
  d.setAttribute("style","width:44px;height:44px;border-radius:50%;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;pointer-events:auto;cursor:pointer;");
  d.title=title;
  d.innerHTML=svg;
  d.addEventListener("click",function(e){ e.stopPropagation(); cb(); });
  d.addEventListener("touchstart",function(e){ e.stopPropagation(); },{passive:true});
  return d;
}

function openMoreVideos(){
  var sel=[
    ".ytp-playlist-menu-button",
    '[aria-label*="list" i]',
    '[aria-label*="more" i]',
    '[aria-label*="related" i]',
    '[aria-label*="next" i]'
  ];
  for(var n=0;n<sel.length;n++){
    var node;
    try{ node=document.querySelector(sel[n]); }catch(err){ node=null; }
    if(node && node.isConnected){ node.click(); return; }
  }
  try{ Android.showToast("未找到原生「更多视频」入口，请运行探针后反馈"); }catch(err){}
}

function injectMoreVidButton(){
  var host=ytproFabsHost();
  if(document.getElementById("ytproMoreVidFAB")){ return; }
  var m=ytproFab(YTPRO_MORE_SVG,"更多视频",openMoreVideos);
  m.id="ytproMoreVidFAB";
  host.insertBefore(m,host.firstChild);
}

/*全屏倍速胶囊（2026-12-13，解决“全屏时无倍速入口”）：挂在 FAB 容器
（全屏才创建、随控制条 autohide 显隐），复用同一倍速面板与 YTProSpeed
状态，与操作条按钮、设置面板共享单一事实源，三处入口不冲突。
设置面板「倍速按钮」开关关闭时不注入。*/
function ytproFullSpeedSync(){
  try{
    if(localStorage.getItem("ytproSpeedBtn")=="false"){
      var old=document.getElementById("ytproFullSpeedFab");
      if(old){ old.remove(); }
      return;
    }
    var fs=!!(document.fullscreenElement||document.webkitFullscreenElement);
    if(!fs){
      var g=document.getElementById("ytproFullSpeedFab");
      if(g){ g.remove(); }
      return;
    }
    var host=document.getElementById("ytproFullFabs");
    if(!host){ host=ytproFabsHost(); }
    if(!host){ return; }
    if(document.getElementById("ytproFullSpeedFab")){ return; }
    var s=ytproFab(YTPRO_AB_INNER.speed,"播放倍速",function(){
      var btn=document.getElementById("ytproFullSpeedFab");
      if(btn){ ytproToggleSpeedFromBar(btn); }
    });
    s.id="ytproFullSpeedFab";
    host.appendChild(s);
  }catch(e){}
}

function ytproFabsSync(){
  var host=document.getElementById("ytproFullFabs");
  if(typeof window.isPIP!=="undefined" && window.isPIP){ if(host){ host.remove(); } return; }
  var fs=!!(document.fullscreenElement||document.webkitFullscreenElement);
  if(!fs){ if(host && host.parentNode){ host.remove(); } return; }
  injectMoreVidButton();
  ytproFullSpeedSync();
  /*injectMoreVidButton 会创建 host，必须重新读取（2026-12-01）：首次全屏时
  上面读到的 host 为 null，直接写 host.style 会抛 TypeError。*/
  host=document.getElementById("ytproFullFabs");
  if(!host){ return; }
  var player=ytproPlayerEl();
  var hide=!!(player && player.classList && player.classList.contains("ytp-autohide"));
  host.style.visibility=hide?"hidden":"visible";
  host.style.opacity=hide?"0":"1";
}

document.addEventListener("fullscreenchange",ytproFabsSync);
document.addEventListener("webkitfullscreenchange",ytproFabsSync);
window.addEventListener("resize",ytproFabsSync);

/* ---- TEMP DIAGNOSTIC: 全屏触点命中检测（仅开发者模式，定位完成后删除本段）----
   用途：定位「全屏下原生齿轮点不动」。devMode 关闭时整段直接 return，零影响。
   走 Android.showToast 而不是 eruda：eruda 浮层挂在 body 上，而 Android WebView
   全屏只渲染 fullscreen 子树内的节点，全屏下看不见 eruda 面板。
   不改变任何 DOM、不拦任何事件，只读取命中结果并上报。
   同一段还承担「隐藏片尾卡片」的取证：播放到距结束 8 秒内报一次播放器里与
   片尾相关的类名。*/
(function(){
  if(localStorage.getItem("devMode") != "true"){ return; }

  function ytproProbeDesc(el){
    if(!el){ return "null"; }
    var cn = (typeof el.className === "string") ? el.className : "";
    cn = cn.replace(/^\s+|\s+$/g,"").replace(/\s+/g,".");
    return el.tagName + (el.id ? ("#"+el.id) : "") + (cn ? ("."+cn) : "");
  }

  function ytproProbeRect(r){
    if(!r){ return "null"; }
    return Math.round(r.left)+","+Math.round(r.top)+" "+Math.round(r.width)+"x"+Math.round(r.height);
  }

  function ytproProbeToast(msg){
    try{ Android.showToast(msg); }catch(e){}
  }

  function ytproProbeGearEl(){
    /* mweb 的真实齿轮是 .player-settings-icon；.ytp-settings-button 仅作兜底对照*/
    return document.querySelector(".player-settings-icon") || document.querySelector(".ytp-settings-button");
  }

  function ytproProbeEnv(){
    var fs=document.fullscreenElement||document.webkitFullscreenElement;
    var vv=window.visualViewport;
    var gear=ytproProbeGearEl();
    return "env fs="+(fs?ytproProbeDesc(fs):"none")
      +" win="+window.innerWidth+"x"+window.innerHeight
      +" vv="+(vv?(Math.round(vv.width)+"x"+Math.round(vv.height)+"@"+Math.round(vv.offsetTop)):"none")
      +" scr="+screen.width+"x"+screen.height
      +" gear="+(gear?ytproProbeRect(gear.getBoundingClientRect()):"none");
  }

  var ytproProbeLast="";

  document.addEventListener("touchstart", function(e){
    if(!(document.fullscreenElement||document.webkitFullscreenElement)){ return; }
    if(!e.touches || e.touches.length !== 1){ return; }
    var t=e.touches[0];
    var x=Math.round(t.clientX), y=Math.round(t.clientY);
    var hit=null;
    try{ hit=document.elementFromPoint(x,y); }catch(err){}
    var msg="hit "+x+","+y+" -> "+ytproProbeDesc(hit);
    if(msg === ytproProbeLast){ return; }
    ytproProbeLast=msg;
    setTimeout(function(){ ytproProbeLast=""; }, 1500);
    ytproProbeToast(msg);
  }, {capture:true, passive:true});

  document.addEventListener("fullscreenchange", function(){
    if(!(document.fullscreenElement||document.webkitFullscreenElement)){ return; }
    setTimeout(function(){ ytproProbeToast(ytproProbeEnv()); }, 1200);
  });

  /* 片尾卡片取证：播放到距结束 8 秒内报一次播放器内与片尾相关的类名，
     用来判断「隐藏片尾卡片」的 .ytp-ce-element / .ytp-endscreen-content /
     .ytp-pause-overlay 在 mweb 上是否还有对应标记。只读类名，不改 DOM。*/
  var ytproProbeEndDone=false;
  document.addEventListener("timeupdate", function(e){
    if(ytproProbeEndDone){ return; }
    var v=e.target;
    if(!v || v.tagName !== "VIDEO" || !isFinite(v.duration) || v.duration <= 0){ return; }
    if(v.duration - v.currentTime > 8){ return; }
    ytproProbeEndDone=true;
    var seen={}, out=[], nodes=document.querySelectorAll("[class]");
    for(var i=0;i<nodes.length && i<4000 && out.length<12;i++){
      var cn=nodes[i].className;
      if(typeof cn !== "string"){ continue; }
      if(!/ce-|endscreen|pause-overlay|autonav/i.test(cn)){ continue; }
      var key=cn.replace(/^\s+|\s+$/g,"").split(/\s+/)[0];
      if(!key || seen[key]){ continue; }
      seen[key]=1; out.push(key);
    }
    ytproProbeToast("endscreen: "+(out.length?out.join("|"):"none"));
  }, true);
})();

/*Update your app bruh*/
function updateModel(){
var x=document.createElement("div");

x.setAttribute("style",`height:100%;width:100%;position:fixed;display:grid;align-items:center;top:0;left:0;background:rgba(0,0,0,.6);z-index:99999;`);

x.innerHTML=`
<div style="height:auto;width:70%;padding:20px;background:rgba(0,0,0,.6);border:1px solid #888;box-shadow:0px 0px 5px black;color:white;backdrop-filter:blur(10px);border-radius:15px;margin:auto">
<h2> 强制更新 </h2><br>
YTPro 新版本 ${YTProVer} 已发布，更新以获取最新功能。
<br>- 本次为强制更新，修复了大量问题并改进功能 <br>
- 修复下载功能，切换为 SABR 下载器<br>
- 新增视频音轨合并（muxing）<br>
- 修复亮度与音量手势控制<br>
- 优化下载与设置菜单界面<br>
- 新增最高 10 倍速播放<br>
- 修复若干问题并改进功能<br>
- 完整列表 <u data-action="url" >点这里</u>
<br>
<br>
<div style="display:flex;">
<!--<button style="border:0;border-radius:10px;height:30px;width:150px;background:;" data-action="cancel">Cancel</button>-->
<button style="border:0;border-radius:10px;height:30px;width:150px;background:rgba(255,50,50,.7);float:right;" data-action="download" >立即更新</button>
</div>

</div>
`;

x.addEventListener("click",(e)=>{
  var el=e.target.closest("[data-action]");
  if(!el) return;
  var action=el.dataset.action;
  
  if(action == "url"){
    Android.oplink('https://github.com/prateek-chaubey/YTPRO/releases');
  }else if(action == "download"){
    Android.downvid('YTPRO.zip','https://nightly.link/prateek-chaubey/YTPro/workflows/gradle/main/YTPRO.zip','application/zip');  
  }else if(action =="cancel"){
    el.parentElement.parentElement.parentElement.remove();
  }
  
})

document.body.appendChild(x);
}





window.onload = function(){ 
if(parseFloat(Android.getInfo()) < parseFloat(YTProVer) && (window.location.href == "https://m.youtube.com/" || window.location.href == "https://m.youtube.com") ){
updateModel();
}

};




document.addEventListener('click',(event) => {

let anchor = event.target.closest('a');
if (anchor){


if(anchor.href.includes("www.youtube.com/redirect")){

try{
document.getElementsByClassName('video-stream')[0].pause();
}catch{}

const url=new URL(anchor.href).searchParams.get("q");

setTimeout(()=>{Android.oplink(url)},50);

event.preventDefault();
event.stopPropagation(); 

}


}
},
true);




}
