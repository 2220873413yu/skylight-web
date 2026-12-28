"use strict";
// 电脑与手机共用一套页面和消息格式。所有来自实例的文字都经 textContent 写入。
window.SkylightAssistant = (() => {
    const root = document.getElementById("guard");
    const desktop = root.dataset.desktop === "yes";
    const tasks = [
        ["collect","普通采集","粮木铁资源清单"], ["league","联盟采集","一支队伍，矿满等待"],
        ["hunt","自动打野","距主城最大范围"], ["training","兵营训练","选择训练兵种"],
        ["hero","英雄恢复","选择恢复英雄"], ["beacon","烽火台","选择处理事件"]
    ];
    const names = {platform:"登录平台", mode:"恢复模式", ...Object.fromEntries(tasks.map(([k,n])=>[k,n]))};
    const choices = {
        training:[[411,"步兵"],[412,"弓兵"],[413,"骑兵"],[803,"斥候"]],
        beacon:[[1,"救援"],[4,"怪物"],[3,"资源"],[2,"宝藏"]],
        platform:["安卓微信","安卓 QQ","iOS 微信","iOS QQ"].map(x=>[x,x]),
        mode:[["normal","普通"],["fast","快速"]]
    };
    const hints = {
        collect:"每行一组坐标，例如 97,192。最多 100 组，采集不主动使用恢复道具。",
        league:"维护一支本方队伍。采空或位置满时等待，不建矿。关闭开关不会撤回已有队伍。",
        hunt:"输入 1 至 200 格。不会自动使用疾行令。",
        training:"可多选。默认不使用训练加速。",
        hero:"输入英雄编号，用逗号或空格分隔。开启恢复可能消耗道具。",
        beacon:"可多选。宝藏只使用已有斥候。",
        platform:"设置预期登录平台。实际登录需在游戏内本人授权，此处不会替你登录或切换账号。",
        mode:"普通采集与英雄恢复共用此项。修改前请关闭这两项。重新接入助手后恢复普通模式。"
    };
    root.innerHTML = '<div class="shell">'+
        '<header><b class="brand"><i></i>天窗</b><span class="wordmark">SKYLIGHT</span><button id="g-back" hidden>查看画面</button><button id="g-disconnect" hidden>断开</button></header>'+
        '<div class="intro"><h1>驻守助手</h1><select id="g-pick" aria-label="云手机" hidden></select></div>'+
        '<section class="card device"><div><small id="g-badge">正在连接</small><h2 id="g-name">等待设备</h2>'+
        '<span id="g-summary">正在同步设置</span></div><button id="g-pause" disabled>全部暂停</button></section>'+
        '<p id="g-note" role="status" aria-live="polite"></p>'+
        '<div class="columns"><section><h3>自动任务</h3><div id="g-list" class="card"></div></section>'+
        '<div><section><h3>设置</h3><div id="g-options" class="card"></div></section>'+
        '<section><h3>最近记录</h3><div id="g-log" class="card"></div></section></div></div>'+
        '<dialog id="g-editor"><h2 id="g-title"></h2><p id="g-help"></p><div id="g-fields"></div>'+
        '<p id="g-error" role="alert"></p><div class="actions"><button id="g-cancel">取消</button>'+
        '<button id="g-save">保存</button></div></dialog></div>';
    const get = id => root.querySelector("#g-"+id);
    const modal=get("editor"), pick=get("pick"), notice=get("note");
    let state=null, session=0, timer=null, busy=false, editKey=null, editVersion=null;
    let data=null, pending=null, queued=null, sequence=0, token="", preview=false;
    const rows = new Map();

    /** 生成无 HTML 插值的可访问控件，保证实例名称和服务器提示不能注入页面。 */
    function node(tag, text, cls) {
        const el=document.createElement(tag);
        if (text!==undefined) el.textContent=text;
        if (cls) el.className=cls;
        return el;
    }

    /** 详细设置与运行开关分开，查看某一项不会意外启动。 */
    function addRow(key, title, hint) {
        const row=node("div",undefined,"row");
        const open=node("button",undefined,"open");
        open.id="setting-"+key;
        const summary=node("small",hint);
        open.append(node("strong",title),summary);
        open.onclick=()=>edit(key);
        row.append(open);
        const toggle=node("button",undefined,"toggle");
        const phase=node("span","","phase");
        if (hint) {
            toggle.id="toggle-"+key;
            toggle.setAttribute("role","switch");
            toggle.setAttribute("aria-label",title);
            toggle.onclick=()=>{
                const value=!state.requested.includes(key);
                if(value && key==="hero" && !confirm("英雄恢复可能消耗恢复道具，确定开启？")) return;
                send({op:"switch",version:state.version,field:key,value});
            };
            row.append(phase,toggle);
        } else {
            open.classList.add("option");
        }
        get(hint?"list":"options").append(row);
        rows.set(key,{open,summary,toggle,phase});
    }
    for(const task of tasks) addRow(...task);
    addRow("platform",names.platform);
    addRow("mode",names.mode);

    /** 根据各项真实配置给出摘要，明确区分等待回执和执行端失联。 */
    function describe(k,v) {
        if(k==="hunt") return v+" 格以内";
        if(k==="league") return "一支队伍 · 矿满等待";
        if(k==="collect") return v.length?v.length+" 处资源点":"添加资源坐标";
        if(k==="hero") return v.length?v.length+" 名英雄":"选择恢复英雄";
        if(k==="platform") return v||"未指定";
        return choices[k].filter(([n])=>Array.isArray(v)?v.includes(n):v===n).map(x=>x[1]).join("、")||"未选择";
    }

    /** 只刷新服务器确认的状态，不打断另一端正在编辑的草稿。 */
    function paint(s) {
        state=s;
        get("name").textContent=s.name;
        get("badge").textContent=s.rehearsal?"离线演练":s.online?"助手在线":"执行端未连接";
        get("summary").textContent=s.online?(s.rehearsal?"演练开关 ":"已确认开启 ")+s.active.length+" / 6":
            "可保存设置，无法确认游戏任务状态";
        root.dataset.online=String(s.online);
        root.dataset.version=s.version;
        for(const [key,{open,summary,toggle,phase}] of rows) {
            const active=s.active.includes(key), wanted=s.requested.includes(key);
            summary.textContent=describe(key,s.options[key]);
            toggle.setAttribute("aria-checked",String(active));
            toggle.disabled=!s.online || active!==wanted;
            phase.textContent=!s.online?"":active!==wanted?"确认中":active?"已开启":"";
            open.disabled=key==="platform" && s.bound;
        }
        get("pause").disabled=!s.online || !(s.active.length||s.requested.length);
        const log=get("log");
        log.replaceChildren();
        for(const [time,text] of s.log.slice(0,6)) {
            const line=node("div");
            line.append(node("time",new Date(time*1000).toLocaleTimeString("zh-CN",{hour12:false})),node("span",text));
            log.append(line);
        }
        if(!s.log.length) log.append(node("small","暂无操作记录"));
        if(modal.open && editVersion!==s.version) get("error").textContent="另一端已更新，请关闭后重新编辑。";
    }

    /** 打开单项编辑器，记录用户看到的版本，提交时仍由电脑端核对。 */
    function edit(key) {
        if(!state || busy==="write" || queued) return;
        editKey=key;
        editVersion=state.version;
        get("title").textContent=names[key];
        get("help").textContent=hints[key];
        get("error").textContent="";
        get("save").hidden=preview || key==="league";
        get("cancel").textContent=preview?"关闭":"取消";
        const fields=get("fields"), value=state.options[key];
        fields.replaceChildren();
        if(choices[key]) {
            for(const [id,label] of choices[key]) {
                const item=node("label"), box=node("input");
                box.type=Array.isArray(value)?"checkbox":"radio";
                box.name="choice";
                box.value=String(id);
                box.checked=Array.isArray(value)?value.includes(id):id===value;
                item.append(box,node("span",label));
                fields.append(item);
            }
        } else if(key!=="league") {
            const field=node(key==="hunt"?"input":"textarea");
            field.setAttribute("aria-label",names[key]);
            field.value=key==="hunt"?value:key==="hero"?value.join(", "):value.map(p=>p.join(", ")).join("\n");
            if(key==="hunt") { field.type="number"; field.min=1; field.max=200; }
            fields.append(field);
        }
        if(preview) {
            get("help").textContent="只读示例，未连接电脑。"+hints[key];
            for(const el of fields.querySelectorAll("input,textarea")) el.disabled=true;
        }
        modal.showModal();
    }

    /** 将中文逗号与换行规范化成类型明确的数组，非法文本交由校验提示。 */
    function readValue(key) {
        const fields=get("fields");
        if(choices[key]) {
            const list=[...fields.querySelectorAll(":checked")].map(n=>n.value);
            return Array.isArray(state.options[key])?list.map(Number):list[0]||"";
        }
        const text=fields.firstChild.value.trim();
        if(key==="hunt") return Number(text);
        if(!text) return [];
        const parse=line=>line.trim().split(/[,，\s]+/).map(n=>/^\d+$/.test(n)?Number(n):null);
        return key==="collect"?text.split(/\r?\n/).filter(x=>x.trim()).map(parse):parse(text);
    }

    /** 桌面只访问同源回环服务，令牌只放在内存及请求头。 */
    async function local(path,cmd) {
        const result=await fetch(path,{method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
            headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(cmd),
            signal:AbortSignal.timeout(5000)});
        if(!result.ok) throw new Error();
        return result.json();
    }

    /** 每次只有一个在途请求，超时关闭通道，迟到的确认不能覆盖下一次操作。 */
    function remote(cmd) {
        return new Promise((resolve,reject)=>{
            const channel=data;
            if(!channel || channel.readyState!=="open" || pending) return reject(new Error());
            const deadline=setTimeout(()=>{ if(data===channel) channel.close(); reject(new Error()); },6000);
            const prefix=String(++sequence)+" ";
            pending={resolve,reject,deadline,prefix};
            channel.send(prefix+JSON.stringify(cmd));
        });
    }

    /** 读请求允许覆盖旧快照，写失败绝不自动重试，冲突展示在当前编辑器。 */
    async function send(cmd={op:"read"}) {
        if(root.hidden || preview) return;
        const current=session;
        const writing=cmd.op!=="read";
        if(busy) {
            // 刷新期间允许排队一次人工操作。保留点击时的版本，不覆盖另一端的改动。
            if(writing && busy==="read" && !queued) queued=cmd;
            else if(writing) {
                notice.dataset.ok="false";
                notice.textContent="上一项仍在处理，请稍后再试。";
            }
            return;
        }
        busy=writing?"write":"read";
        if(writing) { notice.textContent=""; notice.dataset.ok="false"; }
        try {
            const reply=desktop?await local("/"+pick.value,cmd):await remote(cmd);
            if(current!==session) return;
            if(!reply.state) throw new Error();
            if(!state || state.version!==reply.state.version || state.online!==reply.state.online) paint(reply.state);
            if(reply.error) {
                (modal.open?get("error"):notice).textContent=reply.error;
            } else if(state.failed && cmd.op!=="save") {
                notice.dataset.ok="false";
                notice.textContent="助手未能执行，已暂停。请在电脑端核对。";
            } else if(writing) {
                modal.close();
                notice.dataset.ok=String(cmd.op==="save");
                notice.textContent=cmd.op==="save"?"已保存，两端共用此设置":"已提交，等待助手确认";
            } else if(!state.online && notice.textContent.includes("等待助手确认")) {
                notice.textContent="执行端已断开，请在电脑端核对。";
            } else if(notice.textContent.includes("等待助手确认") &&
                     state.requested.length===state.active.length && state.requested.every(k=>state.active.includes(k))) {
                notice.dataset.ok="true";
                notice.textContent="已同步";
            }
        } catch {
            if(current===session) {
                queued=null;
                notice.dataset.ok="false";
                root.dataset.online="false";
                notice.textContent="同步中断，请核对连接，未自动重发操作。";
                get("badge").textContent="同步中断";
                get("summary").textContent="任务状态未知";
                state=null;
                for(const row of rows.values()) { row.open.disabled=true; row.toggle.disabled=true; }
                get("pause").disabled=true;
                if(modal.open) modal.close();
            }
        } finally {
            if(current===session) {
                busy=false;
                const next=queued;
                queued=null;
                if(next && state) send(next);
            }
        }
    }

    /** 新实例或新通道开始时抛弃上次状态和定时器。 */
    function start() {
        session++;
        root.scrollTop=0;
        busy=false;
        queued=null;
        clearInterval(timer);
        modal.close();
        root.hidden=false;
        root.dataset.online="false";
        get("badge").textContent="正在连接";
        state=null;
        notice.textContent="";
        get("name").textContent="正在同步";
        get("summary").textContent="";
        get("log").replaceChildren();
        get("pause").disabled=true;
        for(const row of rows.values()) {
            row.open.disabled=row.toggle.disabled=true;
            row.summary.textContent=row.phase.textContent="";
            row.toggle.setAttribute("aria-checked","false");
        }
        send();
        timer=setInterval(()=>send(),1200);
    }

    /** 释放待处理回执及轮询，离开手机端不停止已由 Windows 接管的任务。 */
    function hide() {
        session++;
        queued=null;
        clearInterval(timer);
        if(pending) { clearTimeout(pending.deadline); pending.reject(new Error()); pending=null; }
        modal.close();
        get("fields").replaceChildren();
        get("log").replaceChildren();
        root.dataset.online="false";
        root.hidden=true;
        preview=false;
        root.dataset.preview="false";
        state=null;
    }

    /** 仅接收当前已配对连接上由 Windows 创建的独立通道，拒绝复用旧会话。 */
    function attach(channel,open,close,abort,panelFirst,disconnect) {
        if(data) { channel.close(); return; }
        if(preview) hide();
        data=channel;
        const enter=document.getElementById("assistant-open");
        channel.onmessage=event=>{
            if(channel!==data || !pending || typeof event.data!=="string" || !event.data.startsWith(pending.prefix)) return;
            const call=pending;
            pending=null;
            clearTimeout(call.deadline);
            try { call.resolve(JSON.parse(event.data.slice(call.prefix.length))); } catch { call.reject(new Error()); }
        };
        channel.onclose=()=>{ if(channel===data) { detach(); abort(); } };
        enter.onclick=()=>{
            if(channel.readyState!=="open" || !root.hidden) return;
            open();
            channel.send("panel");
            start();
        };
        get("back").hidden=false;
        get("back").textContent="查看画面";
        get("disconnect").hidden=false;
        get("disconnect").onclick=disconnect;
        get("back").onclick=()=>{
            if(channel.readyState!=="open") return;
            hide();
            channel.send("watch");
            close();
        };
        // 浏览器可能在分派 datachannel 时已处于打开状态，每个连接只选一次初始模式。
        let selected=false;
        const ready=()=>{
            if(data!==channel || selected) return;
            selected=true;
            enter.hidden=false;
            if(panelFirst) enter.onclick();
            else channel.send("watch");
        };
        channel.onopen=ready;
        if(channel.readyState==="open") ready();
    }

    /** 无论断线或手动退出，都不在首页保留上次实例的管理入口。 */
    function detach() {
        hide();
        data=null;
        const enter=document.getElementById("assistant-open");
        enter.hidden=true;
        enter.onclick=null;
        get("back").onclick=null;
        get("disconnect").onclick=null;
    }

    get("pause").onclick=()=>send({op:"pause",version:state.version});
    get("cancel").onclick=()=>modal.close();
    get("save").onclick=()=>send({op:"save",version:editVersion,field:editKey,value:readValue(editKey)});
    if(!desktop) {
        // 公开的预览不访问配对数据、配置库或安卓实例，也不创建网络连接。
        document.getElementById("assistant-preview").onclick=()=>{
            if(data || !root.hidden || document.getElementById("home").hidden) return;
            preview=true;
            root.dataset.preview="true";
            root.hidden=false;
            root.scrollTop=0;
            notice.textContent="";
            get("disconnect").hidden=true;
            get("back").hidden=false;
            get("back").textContent="返回首页";
            get("back").onclick=hide;
            paint({name:"示例云手机",version:0,online:false,requested:[],active:[],log:[],
                options:{collect:[],league:null,hunt:20,training:[411],hero:[],beacon:[1],platform:"",mode:"normal"}});
            get("badge").textContent="只读预览 · 未连接";
            get("summary").textContent="点任务名称查看设置，配对后才能管理";
        };
    } else {
        token=location.hash.slice(1);
        history.replaceState(null,"",location.pathname);
        local("/list",{}).then(list=>{
            for (const entry of list) pick.add(new Option(entry.name,entry.key));
            pick.hidden=false;
            pick.onchange=start;
            start();
        }).catch(()=>{notice.textContent="请从 Windows 重新打开驻守管理页。";});
    }
    return {attach,detach};
})();
