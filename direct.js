"use strict";
const $ = id => document.getElementById(id);
const video = $("screen"), start = $("connect"), statusLine = $("status");
const touches = new Map(), enc = new TextEncoder();
let peer, channel, timer, ticks = 0, lastFrame = 0, lastTime = 0;
let previousRtp, reading = false;
let reportedAt=-Infinity;
let secret = location.hash.slice(1);
let relay, automatic, routeLabel, paired, busy=false, callback;
history.replaceState(null, "", location.pathname);
let endpoint = location.origin, connecting = false;
let managing=false, resuming=false;
const installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
$("install").hidden = !!installed;
let updateWorker=null, reloadPending=false, bindingInMemory=false;

/** 只在首页空闲时启用新版本，保留剪贴板草稿、邀请、临时配对以及正在进行的连接。 */
function applyUpdate() {
    if(!updateWorker && !reloadPending) return;
    $("upgrade").hidden=false;
    if(document.hidden || peer || connecting || busy || secret || bindingInMemory ||
       !$("guard").hidden || $("home").hidden || $("link").value || $("pair").open) return;
    if(reloadPending) {
        reloadPending=false;
        location.reload();
    } else if(updateWorker) {
        updateWorker.postMessage("activate-idle");
        updateWorker=null;
    }
}

/** 首次安装无需刷新。后续版本下载完毕只发出就绪通知，播放或编辑时禁止自动重载。 */
async function installShell() {
    const sw=navigator.serviceWorker;
    let previous=sw.controller;
    sw.addEventListener("controllerchange",()=>{
        if(previous && previous!==sw.controller) {
            reloadPending=true;
            updateWorker=null;
            applyUpdate();
        }
        previous=sw.controller;
    });
    const reg=await sw.register("./sw.js",{updateViaCache:"none"});
    const observe=()=>{
        const worker=reg.installing || reg.waiting;
        if(!worker) return;
        const ready=()=>{
            if(worker.state==="installed" && sw.controller) {
                updateWorker=worker;
                applyUpdate();
            }
        };
        worker.addEventListener("statechange",ready);
        ready();
    };
    reg.addEventListener("updatefound",observe);
    observe();
    document.addEventListener("visibilitychange",()=>{
        if(!document.hidden && navigator.onLine) reg.update().catch(()=>{});
        applyUpdate();
    });
    $("pair").addEventListener("toggle",applyUpdate);
    new MutationObserver(applyUpdate).observe($("guard"),{attributes:true,attributeFilter:["hidden"]});
}
if ("serviceWorker" in navigator) installShell().catch(() => {
    $("install").hidden = false;
    $("install").textContent = "离线首页不可用，联网时仍可连接。";
});

/** 只向当前入口或电脑生成的受限 HTTPS 地址发送配对请求。 */
function allowed(origin) {
    return origin === location.origin || /^https:\/\/[a-z0-9-]{5,63}\.(?:app\.)?lhr\.life$/.test(origin);
}

/** 配对与连接期间锁定输入，避免不同邀请的答复发送到错误地址。 */
function lock(value) {
    $("read").disabled = $("forget").disabled = value;
    $("assistant-preview").disabled=value;
    $("assistant-first").disabled=value;
    $("link").disabled = value;
}

/** 离线页面不能发起连接，也不能在恢复网络时自动产生流量费。 */
function network() {
    $("offline").hidden = navigator.onLine;
    if (!navigator.onLine && peer) finish("网络已断开，联网后请重新连接。");
}
window.addEventListener("online", network);
window.addEventListener("offline", network);
network();

/** 仅为同源浏览器保存不可导出的解密密钥和标识，不保存二维码。 */
function storage(value) {
    return new Promise((resolve,reject)=>{
        const req=indexedDB.open("skylight-mobile",1);
        req.onupgradeneeded=()=>req.result.createObjectStore("binding");
        req.onerror=reject;
        req.onsuccess=()=>{
            const db=req.result;
            const tx=db.transaction("binding",value===undefined?"readonly":"readwrite");
            const store=tx.objectStore("binding");
            const op=value===null?store.delete("device"):value?store.put(value,"device"):store.get("device");
            tx.oncomplete=()=>{ db.close(); resolve(op.result); };
            tx.onabort=()=>{ db.close(); reject(new Error()); };
        };
    });
}

/** 绑定只在当前电脑入口存活期间有效，禁止导出浏览器端密钥。 */
async function remember(hex) {
    const raw=Uint8Array.from(hex.match(/../g),b=>parseInt(b,16));
    const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
    const id=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",raw)),
        b=>b.toString(16).padStart(2,"0")).join("");
    raw.fill(0);
    paired={key,id,endpoint};
    $("forget").hidden=false;
    bindingInMemory=true;
    await storage(paired).then(()=>{ bindingInMemory=false; }).catch(()=>{});
}

/** 按随机挑战领取新的加密邀请，旧会话尚在清理时只做有限重试。 */
async function recover(fallback=false, clicked=false) {
    if (busy || connecting || document.hidden) return;
    busy=true;
    lock(true);
    start.disabled=true;
    statusLine.textContent=fallback?"正在尝试备用中转…":"正在核对配对…";
    try {
        paired ||= await storage();
        if (!paired) {
            statusLine.textContent="请在家里电脑开启天窗，复制配对二维码中的邀请链接。";
            start.textContent="输入配对邀请";
            start.disabled=false;
            start.onclick=()=>{ $("pair").open=true; $("link").focus(); };
            return;
        }
        $("forget").hidden=false;
        endpoint=paired.endpoint || location.origin;
        if(!allowed(endpoint)) throw new Error();
        for(let i=0;i<14 && !document.hidden;i++){
            const challenge=crypto.getRandomValues(new Uint8Array(32));
            const res=await fetch(endpoint+"/resume",{method:"POST",body:challenge,redirect:"error",cache:"no-store",
                credentials:"omit",headers:{Authorization:"Bearer "+paired.id}});
            if(res.status===409){
                await new Promise(resolve=>setTimeout(resolve,700));
                continue;
            }
            if(!res.ok) throw new Error();
            const buf=new Uint8Array(await res.arrayBuffer());
            const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:buf.slice(0,12),additionalData:challenge},
                paired.key,buf.slice(12));
            secret=new TextDecoder().decode(data);
            const previousMode=automatic?"a-":relay?"r-":"";
            setup();
            const sameMode=previousMode===(automatic?"a-":relay?"r-":"");
            busy=false;
            if(((fallback && relay) || (clicked && sameMode)) && !document.hidden) await connect();
            return;
        }
        throw new Error();
    } catch {
        statusLine.textContent="无法获取有效邀请。若电脑已更换网址或关闭入口，请重新扫码。";
        start.disabled=false;
        start.textContent="重试配对";
        start.onclick=()=>recover(false,true);
    } finally { busy=false; lock(connecting); applyUpdate(); }
}

/** 只读取扫码片段中的会话密钥，不在网络请求、缓存、会话存储中传递原值。 */
function setup() {
    $("copy").hidden=installed || !navigator.clipboard || endpoint!==location.origin ||
        !/^(?:[ar]-)?[a-f0-9]{64}$/.test(secret) || location.pathname!=="/";
    document.querySelector("footer").textContent="只使用点对点连接 · 直连失败将停止";
    relay=secret.startsWith("r-");
    automatic=secret.startsWith("a-");
    if(relay || automatic) secret=secret.slice(2);
    routeLabel=relay?"加密中转":"直连";
    start.onclick=connect;
    start.textContent="开始直连";
    if (!window.isSecureContext || !window.crypto?.subtle || !window.RTCPeerConnection ||
        !video.requestVideoFrameCallback) {
        statusLine.textContent = "当前页面无法使用安全直连，请用 Safari 打开有效的 HTTPS 邀请。";
    } else if (!/^[a-f0-9]{64}$/.test(secret)) {
        statusLine.textContent = "请扫描家里电脑上的天窗测试二维码。";
    } else {
        start.disabled = false;
        $("assistant-mode").hidden=false;
        statusLine.textContent = "请确认电脑上显示的云手机名称，再连接。邀请两分钟内有效。";
        if (automatic) {
            statusLine.textContent="优先直连。失败后尝试一次加密中转，会产生云端流量费。";
            document.querySelector("footer").textContent="加密中转共用十分钟额度";
            start.textContent="连接并允许备用中转";
        }
        if (relay) {
            document.querySelector("footer").textContent = "限时加密中转 · 截止时间以电脑端为准";
            statusLine.textContent = "仅用于限时测试，连接会产生服务器流量费。请核对电脑上的设备名称。";
            start.textContent = "开始加密中转";
        }
    }
}

/** 收集完本次实际传输使用的地址再一次性上报，超时保留已经得到的地址。 */
function collect(pc) {
    return new Promise(resolve => {
        /** 结束本轮信令等待，不移除其他连接的事件。 */
        function finish() {
            clearTimeout(timeout);
            pc.removeEventListener("icegatheringstatechange", check);
            resolve();
        }
        /** 忽略 gathering 的中间状态。 */
        function check() { if (pc.iceGatheringState === "complete") finish(); }
        const timeout = setTimeout(finish, 5000);
        pc.addEventListener("icegatheringstatechange", check);
        check();
    });
}

/** 发送归一化触点，拒绝排队超过 32 个手势事件。 */
function send(action, point) {
    if (channel?.readyState !== "open") return;
    if (channel.bufferedAmount >= 192) { channel.close(); return; }
    const bytes = new ArrayBuffer(6), view = new DataView(bytes);
    view.setUint8(0, action);
    view.setUint8(1, point.id);
    view.setUint16(2, Math.round(point.x * 65535));
    view.setUint16(4, Math.round(point.y * 65535));
    channel.send(bytes);
}

/** 切换朝向和改变屏幕尺寸时先取消按下的手指，避免旧坐标造成一次额外滑动。 */
function cancelTouches() {
    for(const p of touches.values()) send(3,p);
    touches.clear();
}
window.addEventListener("resize",cancelTouches);
$("rotate").onclick=()=>{
    cancelTouches();
    const turned=$("surface").classList.toggle("turned");
    $("rotate").setAttribute("aria-pressed",String(turned));
    $("rotate").textContent=turned?"还原":"旋转";
};

/** 用视频真实边界换算横竖屏落点，并在手指移出边缘后继续追踪抬起。 */
function touch(event) {
    if (!ticks || managing || resuming || $("live").hidden || channel?.readyState !== "open") return;
    const action = {pointerdown:0,pointerup:1,pointermove:2,pointercancel:3,lostpointercapture:3}[event.type];
    let point = touches.get(event.pointerId);
    if (action === 0) {
        if (point || event.button !== 0 || touches.size >= 10) return;
        let id = 0;
        while ([...touches.values()].some(p => p.id === id)) id++;
        point = {id, x:0, y:0};
        touches.set(event.pointerId, point);
        video.setPointerCapture(event.pointerId);
    }
    if (!point) return;
    event.preventDefault();
    if (action !== 3) {
        const rect = video.getBoundingClientRect();
        if(!rect.width || !rect.height) { cancelTouches(); return; }
        const x=Math.min(1, Math.max(0, (event.clientX-rect.left)/rect.width));
        const y=Math.min(1, Math.max(0, (event.clientY-rect.top)/rect.height));
        [point.x,point.y]=$("surface").classList.contains("turned")?[y,1-x]:[x,y];
    }
    send(action, point);
    if (action === 1 || action === 3) touches.delete(event.pointerId);
}

/** 后台、掉线和手动断开都取消触点，立即销毁连接和画面。 */
function finish(text, fallback=false) {
    const pc = peer;
    peer = null;
    managing=resuming=false;
    window.SkylightAssistant.detach();
    clearTimeout(timer);
    cancelTouches();
    if (channel?.readyState === "open") {
        try { channel.send("bye"); } catch { /* 断网时由电脑端回收超时连接。 */ }
    }
    if (callback) video.cancelVideoFrameCallback(callback);
    pc?.close();
    channel=null;
    ticks=lastFrame=lastTime=0;
    reportedAt=-Infinity;
    previousRtp=null;
    video.dataset.frames="0";
    delete video.dataset.input;
    video.srcObject = null;
    $("live").hidden = true;
    $("home").hidden = false;
    statusLine.textContent = text;
    if(paired){
        start.disabled=false;
        start.textContent="重新连接";
        start.onclick=()=>recover(false,true);
        if(fallback && automatic && !document.hidden) recover(true);
    }
    applyUpdate();
}

/** 读取实际选中的候选对和视频流。Safari 未报告的指标直接省略，不用零代替。 */
async function quality(pc, fps) {
    if (reading || !pc) return;
    reading = true;
    const fields = [routeLabel, fps + " FPS"];
    try {
        const reports = await pc.getStats();
        const rows = Array.from(reports.values());
        const transport = rows.find(r => r.type === "transport" && r.selectedCandidatePairId);
        const pair = transport ? reports.get(transport.selectedCandidatePairId) :
            rows.find(r => r.type === "candidate-pair" && r.nominated && r.state === "succeeded");
        const rx = rows.find(r => r.type === "inbound-rtp" && (r.kind || r.mediaType) === "video");
        if (Number.isFinite(pair?.currentRoundTripTime))
            fields.push(Math.round(pair.currentRoundTripTime * 1000) + " ms");
        if (rx && previousRtp && previousRtp.id === rx.id && rx.timestamp > previousRtp.timestamp) {
            const mbps = (rx.bytesReceived - previousRtp.bytesReceived) * .008 / (rx.timestamp - previousRtp.timestamp);
            if (Number.isFinite(mbps) && mbps >= 0) fields.push(mbps.toFixed(1) + " Mbps");
            const lost = Math.max(0, rx.packetsLost - previousRtp.packetsLost);
            const all = rx.packetsReceived - previousRtp.packetsReceived + lost;
            if (all > 0) fields.push("丢包 " + (100 * lost / all).toFixed(1) + "%");
        }
        previousRtp = rx;
    } catch {
        // 统计接口不可用时继续显示呈现帧率，避免影响播放。
    } finally {
        reading = false;
        if (peer === pc) {
            if (video.dataset.input) fields.push("电脑已收触控");
            $("stats").textContent = fields.join(" · ");
        }
    }
}

/** 用浏览器实际交付给合成器的帧更新计数，卡住时不沿用之前的 FPS。 */
function display(now) {
    if (!peer || !video.videoWidth) return;
    if (managing) {
        callback=video.requestVideoFrameCallback(display);
        return;
    }
    resuming=false;
    if (ticks === 0) {
        clearTimeout(timer);
        $("home").hidden = true;
        $("live").hidden = false;
        lastTime = now;
    }
    video.dataset.frames = String(++ticks);
    // 仅在真实呈现新帧时回报。连续滑动时允许前面有少量触控包，给后续触控保留队列空间。
    // 严重积压时不发旧计数，下一帧重新判断。不能用定时器为冻结画面续期。
    if(now-reportedAt>=500 && channel?.readyState==="open" && channel.bufferedAmount<128) {
        channel.send("frames:"+ticks);
        reportedAt=now;
    }
    if (now - lastTime >= 1000) {
        const fps = Math.round((ticks-lastFrame)*1000/(now-lastTime));
        quality(peer, fps);
        lastFrame = ticks;
        lastTime = now;
    }
    clearTimeout(timer);
    timer = setTimeout(() => finish("连续 8 秒没有新画面，已断开。请重新扫码。"), 8000);
    callback=video.requestVideoFrameCallback(display);
}

/** 只接受与扫码页面明确展示的传输模式一致的候选，不自动切换或产生中转费用。 */
function candidateMode(sdp) {
    const candidates = sdp.split(/\r?\n/).filter(line => line.startsWith("a=candidate:"));
    return (!relay || candidates.length > 0) && candidates.every(line => / typ relay\b/i.test(line) === relay);
}

/** 答复与拒绝都经过同一次配对认证，及时释放被领走的邀请。 */
async function postReply(key,opts,text,pc) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({name:"AES-GCM", iv,
        additionalData:enc.encode("skylight-answer-v1")}, key, enc.encode(text));
    const body = new Uint8Array(12 + cipher.byteLength);
    body.set(iv);
    body.set(new Uint8Array(cipher), 12);
    if (peer !== pc) return;
    if (!(await fetch(endpoint+"/answer", {...opts, method:"POST", body})).ok) throw new Error();
}

/** 通过一次性加密邀请建立 H.264 和触控连接。只选助手时，电脑未授权则不发起视频连接。 */
async function connect() {
    if (connecting || !navigator.onLine || !allowed(endpoint)) return;
    connecting=true;
    $("copy").hidden=true;
    lock(true);
    start.disabled = true;
    statusLine.textContent = "正在验证一次性邀请…";
    const raw = Uint8Array.from(secret.match(/../g), s => parseInt(s,16));
    secret = "";
    try {
        const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt","decrypt"]);
        const token = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
        raw.fill(0);
        const headers = {Authorization:"Bearer " + Array.from(token, x=>x.toString(16).padStart(2,"0")).join("")};
        const opts = {headers, redirect:"error", credentials:"omit", cache:"no-store"};
        const res = await fetch(endpoint+"/offer", opts);
        if (!res.ok) throw new Error();
        const offer = new Uint8Array(await res.arrayBuffer());
        const dec = await crypto.subtle.decrypt({name:"AES-GCM", iv:offer.slice(0,12),
            additionalData:enc.encode("skylight-offer-v1")}, key, offer.slice(12));
        const {sdp,stun,turn,binding,assistant} = JSON.parse(new TextDecoder().decode(dec));
        if (document.hidden) throw new Error();
        if (!candidateMode(sdp) || Boolean(turn) !== relay ||
            (stun && !/^stun:[a-zA-Z0-9.-]+:\d{1,5}$/.test(stun))) throw new Error();
        if (relay && (stun || !/^turn:[0-9.]+:9443\?transport=udp$/.test(turn.urls) ||
            turn.username !== "skylight" || !/^[a-f0-9]{64}$/.test(turn.credential))) throw new Error();
        if (binding) await remember(binding);
        const panelFirst=$("assistant-first").checked;
        if(panelFirst && assistant!==true) {
            await postReply(key,opts,"decline-assistant-v1",peer);
            finish("本次邀请没有助手权限。取消勾选后可重新连接画面，或请电脑端开启助手权限。");
            return;
        }
        if (document.hidden) throw new Error();
        const pc = peer = new RTCPeerConnection({iceServers:relay ? [turn] : stun ? [{urls:stun}] : [],
            iceTransportPolicy:relay ? "relay" : "all", bundlePolicy:"max-bundle"});
        timer = setTimeout(() => finish(routeLabel + "超时，请检查当前网络。",pc.connectionState!=="connected"), 26000);
        pc.ondatachannel = e => {
            if (peer !== pc) return e.channel.close();
            if (assistant===true && e.channel.label==="assistant-v1") {
                // 助手页只维护管理通道。恢复观看时重新等待首个新画面再开启触控。
                window.SkylightAssistant.attach(e.channel,()=>{
                    managing=true;
                    cancelTouches();
                    clearTimeout(timer);
                },()=>{
                    managing=false;
                    resuming=true;
                    reportedAt=-Infinity;
                    lastFrame=ticks;
                    lastTime=performance.now();
                    previousRtp=null;
                    $("stats").textContent="正在恢复画面…";
                    clearTimeout(timer);
                    timer=setTimeout(()=>finish("恢复画面超时，请重新连接。"),12000);
                },()=>{ if(peer===pc) finish("助手通道已关闭，请重新连接。"); },panelFirst,
                ()=>{ if(peer===pc) finish("已断开。已确认的助手开关保留在电脑端。"); });
                return;
            }
            if (e.channel.label !== "touch" || channel) return e.channel.close();
            channel = e.channel;
            channel.onmessage = event => {
                if (peer === pc && typeof event.data === "string" && /^input:[1-9][0-9]{0,8}$/.test(event.data))
                    video.dataset.input = event.data.slice(6);
            };
            channel.onclose = () => { if (peer===pc) finish("操作通道已关闭，请重新扫码。"); };
        };
        pc.onconnectionstatechange = () => {
            if (peer !== pc) return;
            if (pc.connectionState === "connected" && !ticks)
                $("stats").textContent = routeLabel + "已连接，等待首帧…";
            if (peer && ["failed","disconnected","closed"].includes(pc.connectionState))
                finish(ticks || managing ? routeLabel + "已中断，请重新连接。" : "未能建立连接。",
                    !ticks && !managing && pc.connectionState==="failed");
        };
        pc.ontrack = e => {
            if (peer !== pc || e.track.kind !== "video") return;
            // 播放前使行内视频可见，避免 Safari 在隐藏元素上一直等不到首帧回调。
            $("home").hidden = true;
            $("live").hidden = false;
            video.muted = true;
            video.playsInline = true;
            video.srcObject = new MediaStream([e.track]);
            callback=video.requestVideoFrameCallback(display);
            video.play().catch(() => { if (peer===pc) finish("画面播放失败，请检查浏览器是否允许播放。"); });
        };
        statusLine.textContent = "正在尝试" + routeLabel + "…";
        await pc.setRemoteDescription({type:"offer", sdp});
        await pc.setLocalDescription(await pc.createAnswer());
        await collect(pc);
        if (peer !== pc || !candidateMode(pc.localDescription.sdp)) throw new Error();
        await postReply(key,opts,pc.localDescription.sdp,pc);
        if (peer === pc && !ticks && pc.connectionState !== "connected")
            $("stats").textContent = "正在建立" + routeLabel + "…";
    } catch {
        finish("无法使用此邀请，请检查网络并重新扫码。");
    } finally { connecting=false; lock(busy); applyUpdate(); }
}
for (const type of ["pointerdown","pointerup","pointermove","pointercancel","lostpointercapture"])
    video.addEventListener(type, touch);
video.addEventListener("contextmenu", e=>e.preventDefault());
start.onclick = () => recover();
$("stop").onclick = () => finish("已断开。");
window.addEventListener("pagehide", () => finish("页面已离开。"));
document.addEventListener("visibilitychange", () => {
    if (document.hidden && peer) finish("切到后台已断开。");
    if (!document.hidden && !peer && !secret && !busy && !paired) recover();
});
/** 主屏幕 App 和 Safari 可以有独立存储，允许在 App 内粘贴完整邀请。 */
$("copy").onclick=async()=>{
    if (!secret || endpoint!==location.origin) return;
    try {
        const prefix=relay?"r-":automatic?"a-":"";
        await navigator.clipboard.writeText(endpoint+"/#"+prefix+secret);
        statusLine.textContent="已复制，请立即打开主屏幕的天窗，粘贴邀请。请勿转发。";
    } catch {
        statusLine.textContent="无法复制，请用相机长按二维码提示并选择复制链接。";
    }
};
$("read").onclick=()=>{
    const text=$("link").value.trim();
    $("link").value="";
    const match=/^(https?:\/\/[^/?#]+)\/#((?:[ar]-)?[a-f0-9]{64})$/.exec(text);
    if (!match || !allowed(match[1])) {
        statusLine.textContent="邀请格式不正确，请复制电脑二维码中的完整链接。";
        return;
    }
    endpoint=match[1];
    secret=match[2];
    paired=null;
    $("pair").open=false;
    setup();
};
$("forget").onclick=async()=>{
    if(!confirm("清除这台设备保存的配对？下次需要新的邀请。")) return;
    lock(true);
    start.disabled=true;
    try {
        await storage(null);
        location.replace(location.pathname);
    } catch {
        statusLine.textContent="未能删除配对，请检查浏览器存储设置。";
        lock(false);
    }
};
if(secret) setup(); else recover();
