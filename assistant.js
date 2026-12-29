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
        collect:"逐个添加或粘贴坐标，每组用换行或分号隔开。X 和 Y 均为 0 至 10000。采集不主动使用恢复道具。",
        league:"维护一支本方队伍。采空或位置满时等待，不建矿。关闭开关不会撤回已有队伍。",
        hunt:"输入 1 至 200 格。不会自动使用疾行令。",
        training:"可多选。默认不使用训练加速。",
        hero:"输入 1 至 10000000 的英雄编号，用逗号或空格分隔。开启恢复可能消耗道具。",
        beacon:"可多选。宝藏只使用已有斥候。",
        platform:"设置预期登录平台。实际登录需在游戏内本人授权，此处不会替你登录或切换账号。",
        mode:"普通采集与英雄恢复共用此项。修改前请关闭这两项。重新接入助手后恢复普通模式。"
    };
    root.innerHTML = '<div class="shell">'+
        '<header><b class="brand"><i></i>天窗</b><span class="wordmark">SKYLIGHT</span><button id="g-back" hidden>查看画面</button><button id="g-disconnect" hidden>断开</button></header>'+
        '<div class="intro"><h1>驻守助手</h1><select id="g-pick" aria-label="云手机" hidden></select></div>'+
        '<section class="card device"><div><small id="g-badge">正在连接</small><h2 id="g-name">等待设备</h2>'+
        '<span id="g-summary">正在同步设置</span></div><button id="g-pause" disabled>全部暂停</button></section>'+
        '<p id="g-guide"></p><details id="g-setup" hidden><summary>如何接入电脑版助手</summary>'+
        '<ol><li>在下方设置预期登录平台，登录授权由本人完成。</li>'+
        '<li>在电脑版助手确认已为本机建立独立会话，再点「天窗接入」并核对角色。若没有专用会话，请保留原助手运行。</li>'+
        '<li>这里显示「助手在线」后，点任务名称修改设置，再单独开启开关。查看画面无需等待助手接入。</li></ol></details>'+
        '<p id="g-note" role="status" aria-live="polite"></p>'+
        '<section id="g-navigation" hidden><h3>打开游戏菜单</h3><div id="g-menus" class="card"></div>'+
        '<small>从世界地图打开「附近资源」，仅查看列表。下方的自动任务需要另接驻守助手。</small>'+
        '<div id="g-once" hidden><h3>普通采集 · 一次</h3><div class="card choices">'+
        '<button id="g-wood">伐木场</button><button id="g-grain">农田</button></div>'+
        '<small id="g-steps">先停在附近资源列表。只检查选定类型中等级最高的一处。临时选择西施，派出前再由你确认。</small>'+
        '<button id="g-verified" hidden>核实无主，预览西施队伍</button></div></section>'+
        '<div class="columns"><section><h3>自动任务</h3><div id="g-list" class="card"></div></section>'+
        '<div><section><h3>设置</h3><div id="g-options" class="card"></div></section>'+
        '<section><h3>最近记录</h3><div id="g-log" class="card"></div></section></div></div>'+
        '<dialog id="g-editor" aria-labelledby="g-title"><h2 id="g-title"></h2><p id="g-help"></p>'+
        '<div id="g-fields"></div><small id="g-count" aria-live="polite"></small><div id="g-items"></div>'+
        '<p id="g-error" role="alert"></p><button id="g-reload" hidden>放弃草稿，读取最新设置</button><div class="actions"><button id="g-cancel">取消</button>'+
        '<button id="g-save">保存</button></div></dialog></div>';
    const get = id => root.querySelector("#g-"+id);
    const modal=get("editor"), pick=get("pick"), notice=get("note");
    let state=null, session=0, timer=null, busy=false, editKey=null, editVersion=null;
    let data=null, pending=null, queued=null, sequence=0, token="", preview=false;
    let inspectFirst=false, site=null;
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
        const receipt=node("small","","receipt");
        open.append(node("strong",title),summary,receipt);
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
        rows.set(key,{open,summary,toggle,phase,receipt});
    }
    for(const task of tasks) addRow(...task);
    addRow("platform",names.platform);
    addRow("mode",names.mode);

    // 浏览游戏入口使用本次电脑单独授予的权限，与六项任务的执行确认分开。
    for(const [field,title] of Object.entries({collect:"附近资源",league:"联盟资源",hunt:"讨伐说明",training:"兵营",hero:"英雄",beacon:"烽火台"})) {
        const button=node("button",title);
        button.id="menu-"+field;
        button.onclick=()=>{
            if(!state || preview || desktop || get("navigation").hidden || queued || busy==="write") return;
            if(confirm("确认当前在世界地图，打开「"+title+"」菜单？请暂时不要同时操作游戏。"))
                send({op:"menu",field,version:state.version});
        };
        get("menus").append(button);
    }

    // 第一次确认只允许准备临时队伍。下面核对实际负重和预计耗时之后才可能提交。
    for(const field of ["wood","grain"]) {
        get(field).onclick=()=>{
            if(!state || preview || desktop || get("once").hidden || get("navigation").hidden ||
               queued || busy==="write" || root.hidden) return;
            const name=get(field).textContent;
            const question=inspectFirst?"从附近资源列表打开等级最高的一处"+name+"？请查看归属和守军，暂不选将。":
                "当前在附近资源列表吗？将检查"+name+"，仅在无人驻守时临时选择西施。暂不派出。";
            if(confirm(question)) send({op:inspectFirst?"harvest_locate":"harvest",field,version:state.version});
        };
    }

    // 查看新画面后再由本人核实归属。此步骤只检查队伍，不能代替最终确认。
    get("verified").onclick=()=>{
        if(!site || !state || root.hidden || document.hidden || get("once").hidden ||
           get("navigation").hidden || queued || busy==="write") return;
        const question="已亲自确认当前"+site.level+"级"+site.kind+"无主、暂无守军且没有争夺吗？"+
            "不确定请取消。继续只会检查空队伍并临时选择西施，暂不派出。";
        if(confirm(question)) send({op:"harvest_verified",field:site.field,version:state.version});
    };

    /** 只根据电脑本次回执展示可用步骤。即使设置未发生变化，也要更新临时授权。 */
    function showManual(reply) {
        inspectFirst=reply.harvest_inspect_first===true && !get("navigation").hidden;
        const candidate=reply.harvest_site;
        site=inspectFirst && !get("once").hidden && candidate &&
            /^[0-9a-f]{24}$/.test(candidate.field) && ["伐木场","农田"].includes(candidate.kind) &&
            Number.isInteger(candidate.level) ? candidate : null;
        get("verified").hidden=!site;
        get("wood").parentElement.hidden=!!site;
        if(!inspectFirst) {
            get("steps").textContent="先停在附近资源列表。只检查选定类型中等级最高的一处。临时选择西施，派出前再由你确认。";
            return;
        }
        const used=reply.harvest_used===true;
        get("badge").textContent=used?"单次许可已用":get("once").hidden?"菜单可用":"单次采集可用";
        get("summary").textContent="六项自动任务尚未接入";
        get("guide").textContent=used?"请查看游戏确认派队结果。本轮不会再次派出。":site?
            "已查看 "+site.level+" 级"+site.kind+"。请在下方核对后预览队伍。":
            "先在世界地图关闭弹窗，点「附近资源」。看到列表后回助手，选择伐木场或农田。";
        get("steps").textContent=site?"不确定归属或有守军时，请返回画面。切换地点或超时需重新查看。":
            "只打开同类中等级最高的一处。查看后不要触碰地图，回助手核实无主，再预览队伍。";
        get("setup").hidden=true;
    }

    /** 步骤号由电脑发放，最多检查资源、查看队伍、选将、读数。缺少二次确认不会出征。 */
    async function prepareHarvest(current,field,reply,verified=false) {
        const labels=["正在核对无人驻守和库存…","正在检查空队伍与西施…","正在读取负重和耗时…"];
        for(let i=verified?1:0; i<=labels.length; i++) {
            if(reply.error) return reply;
            if(current!==session || document.hidden || root.hidden || !reply.harvest_access ||
                !reply.menu_access || !/^[0-9a-f]{24}$/.test(reply.harvest_next)) throw new Error();
            const next={field:reply.harvest_next,version:reply.state.version};
            if(i===labels.length) {
                const info=reply.harvest_review;
                if(!info || ![info.amount,info.capacity,info.speed,info.seconds].every(
                    n=>Number.isSafeInteger(n) && n>0)) throw new Error();
                const question="确认只派西施采集一次？会占用一支队伍，可能消耗行军体力。\n"+
                    (verified?field:get(field).textContent)+"存量 "+info.amount+"，负重 "+info.capacity+
                    "，速度 "+info.speed+"/分，预计行军 "+info.seconds+" 秒。\n请在 12 秒内确认。";
                const accept=confirm(question);
                if(current!==session || document.hidden || root.hidden) throw new Error();
                notice.textContent=accept?"正在核对队伍并提交一次…":"正在取消…";
                return await remote({...next,op:accept?"harvest_confirm":"harvest_cancel"});
            }
            notice.textContent=labels[i];
            reply=await remote({...next,op:"harvest_next"});
        }
    }

    /** 仅解释执行端的开关，日期采用手机本地时间，避免将昨天的记录误读为刚刚发生。 */
    function stamp(seconds) {
        const when=new Date(seconds*1000);
        const day=when.toDateString()===new Date().toDateString()?"":(when.getMonth()+1)+"/"+when.getDate()+" ";
        return day+when.toLocaleTimeString("zh-CN",{hour12:false});
    }

    /** 在编辑器打开时检查运行锁，不能通过调整共用选项改变已启动的任务。 */
    function locked(key) {
        const active=[...state.requested,...state.active];
        return active.includes(key) || (key==="mode" && active.some(k=>k==="collect" || k==="hero")) ||
            (key==="platform" && (state.bound || state.online));
    }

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
        const waiting=tasks.filter(([k])=>s.requested.includes(k)!==s.active.includes(k)).length;
        get("summary").textContent=s.online?(s.rehearsal?"演练开关 ":"已确认开启 ")+s.active.length+" / 6"+
            (waiting?" · "+waiting+" 项待确认":""):"可保存设置，无法确认游戏任务状态";
        get("guide").textContent=preview?"仅展示设置，不会连接设备。":s.failed?
            "有操作未确认，请先在电脑端核对任务状态。":s.rehearsal?
            "演练只测试开关，不会操作游戏。":s.online?
            "断开手机后，电脑仍会执行已开启的任务。暂停不会撤回已派出的队伍。":
            "请在电脑版助手中确认这台云手机的专用会话。接入后需手动开启任务。";
        get("guide").dataset.alert=String(!!s.failed);
        get("setup").hidden=preview || s.online;
        root.dataset.online=String(s.online);
        root.dataset.version=s.version;
        for(const [key,{open,summary,toggle,phase,receipt}] of rows) {
            const active=s.active.includes(key), wanted=s.requested.includes(key);
            const missing=key!=="league" && Array.isArray(s.options[key]) && !s.options[key].length;
            const last=s.receipts?.[key];
            const result=last && {on:"确认开启",off:"确认关闭",unknown:"连接中断，待核对",rejected:"未确认，请核对"}[last[1]];
            receipt.textContent=result?stamp(last[0])+" · "+result:"";
            summary.textContent=describe(key,s.options[key]);
            toggle.setAttribute("aria-checked",String(active));
            toggle.disabled=!s.online || active!==wanted || (missing && !active);
            phase.textContent=active!==wanted?(wanted?"开启中":"暂停中"):active?"已开启":missing?"待设置":"";
            phase.dataset.active=String(active && wanted);
            open.disabled=false;
        }
        get("pause").disabled=!s.online || !(s.active.length||s.requested.length);
        const log=get("log");
        log.replaceChildren();
        for(const [time,text] of s.log.slice(0,6)) {
            const line=node("div");
            line.append(node("time",stamp(time)),node("span",text));
            log.append(line);
        }
        if(!s.log.length) log.append(node("small","暂无操作记录"));
        if(modal.open && editVersion!==s.version) {
            get("error").textContent="另一端已更新，草稿未保存，请核对后重新编辑。";
            get("reload").hidden=false;
        }
    }

    /** 快捷按钮只更新本地草稿，保存时再与 Windows 核对版本。 */
    function shortcut(group,label,action) {
        const button=node("button",label);
        button.type="button";
        button.onclick=action;
        group.append(button);
        return button;
    }

    /** 用数字键盘逐条录入坐标，未点添加时阻止保存半条坐标。 */
    function coordinateTools(group,field) {
        const axes=["X","Y"].map(axis=>{
            const input=node("input");
            input.inputMode="numeric";
            input.autocomplete="off";
            input.placeholder=axis;
            input.setAttribute("aria-label",axis+" 坐标");
            group.append(input);
            return input;
        });
        shortcut(group,"添加",()=>{
            const before=field.value;
            field.value=[before.trim(),axes.map(n=>n.value.trim()).join(", ")].filter(Boolean).join("\n");
            if(!validate()) { field.value=before; return; }
            for(const input of axes) input.value="";
            axes[0].focus();
        });
    }

    /** 打开单项编辑器，记录用户看到的版本，提交时仍由电脑端核对。 */
    function edit(key) {
        if(!state || busy==="write" || queued) return;
        editKey=key;
        editVersion=state.version;
        get("title").textContent=names[key];
        get("help").textContent=hints[key];
        get("error").textContent="";
        get("reload").hidden=true;
        const readonly=preview || key==="league" || locked(key);
        get("save").hidden=readonly;
        get("cancel").textContent=readonly?"关闭":"取消";
        get("count").textContent="";
        get("items").replaceChildren();
        const fields=get("fields"), value=state.options[key];
        fields.replaceChildren();
        const tools=node("div",undefined,"tools");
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
            if(Array.isArray(value)) {
                for(const checked of [true,false]) shortcut(tools,checked?"全选":"清空",()=>{
                    for(const box of fields.querySelectorAll("input")) box.checked=checked;
                    validate();
                });
            }
        } else if(key!=="league") {
            const field=node(key==="hunt"?"input":"textarea");
            field.setAttribute("aria-label",names[key]);
            field.value=key==="hunt"?value:key==="hero"?value.join(", "):value.map(p=>p.join(", ")).join("\n");
            field.autocomplete="off";
            field.spellcheck=false;
            if(key==="hunt") {
                field.inputMode="numeric";
                for(const radius of [10,20,50,100,200]) shortcut(tools,radius+" 格",()=>{
                    field.value=String(radius);
                    validate();
                });
            } else {
                field.placeholder=key==="collect"?"例如 97，192\n105，206":"例如 12，32，51";
                if(key==="collect") coordinateTools(tools,field);
            }
            fields.append(field);
        }
        if(readonly) {
            const why=preview?"只读示例，未连接电脑。":key==="league"?"":key==="platform"?
                "平台已绑定。":"请先关闭相关任务再修改。";
            get("help").textContent=why+hints[key];
            for(const el of fields.querySelectorAll("input,textarea")) el.disabled=true;
        } else {
            if(tools.childElementCount) fields.append(tools);
            validate();
        }
        modal.showModal();
        modal.scrollTop=0;
    }

    /** 支持中文标点、全角数字与批量粘贴。拒绝重复值、小数、科学计数法和残缺坐标。 */
    function readValue(key) {
        const fields=get("fields");
        if(choices[key]) {
            const list=[...fields.querySelectorAll(":checked")].map(n=>n.value);
            return Array.isArray(state.options[key])?list.map(Number):list[0]||"";
        }
        const text=fields.firstChild.value.normalize("NFKC").trim();
        if(key==="hunt") {
            if(!/^\d+$/.test(text) || Number(text)<1 || Number(text)>200) throw new Error("请输入 1 至 200 的整数。");
            return Number(text);
        }
        if(!text) return [];
        const coords=key==="collect", limit=coords?100:1000;
        const parts=text.split(coords?/[;\n]/:/[,、;\s]+/).map(v=>v.trim()).filter(Boolean);
        if(!parts.length || parts.length>limit) throw new Error("请输入 1 至 "+limit+" 项，清空内容可移除全部。");
        const seen=new Map();
        return parts.map((item,i)=>{
            const match=coords?/^(\d+)(?:\s*[,、]\s*|\s+)(\d+)$/.exec(item):/^(\d+)$/.exec(item);
            const numbers=match?.slice(1).map(Number);
            if(!match || numbers.some(n=>coords?n>10000:n<1 || n>10000000))
                throw new Error("第 "+(i+1)+" 项"+(coords?"需填两个 0 至 10000 的整数。":"需填写有效的英雄编号。"));
            const id=numbers.join(",");
            if(seen.has(id)) throw new Error("第 "+(i+1)+" 项与第 "+seen.get(id)+" 项重复。");
            seen.set(id,i+1);
            return coords?numbers:numbers[0];
        });
    }

    /** 输入时校验并展示可删除的前几项，后续内容在原文本框中保留，避免千个按钮拖慢手机。 */
    function validate() {
        const key=editKey, items=get("items"), count=get("count");
        items.replaceChildren();
        count.textContent="";
        try {
            const value=readValue(key);
            get("error").textContent=editVersion===state.version?"":"另一端已更新，草稿未保存，请核对后重新编辑。";
            if(Array.isArray(value)) {
                const limit=key==="collect"?100:key==="hero"?1000:choices[key].length;
                count.textContent="已选 "+value.length+" / "+limit+(value.length?"":" · 未设置时不能开启");
                if(key==="collect" || key==="hero") {
                    for(const [i,v] of value.slice(0,8).entries()) {
                        const title=String(v);
                        shortcut(items,title+" ×",()=>{
                            get("fields").firstChild.value=value.filter((_,n)=>n!==i).join(key==="hero"?", ":"\n");
                            validate();
                        }).setAttribute("aria-label","移除 "+title);
                    }
                    if(value.length>8) items.append(node("small","其余 "+(value.length-8)+" 项请在上方编辑"));
                }
            }
            return {value};
        } catch(error) {
            get("error").textContent="设置无效，"+error.message;
            return null;
        }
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
            // 采集要做多帧核验。给单步识别、触点回执及网络留出时间，超时仍然不重发。
            const timeout=cmd.op.startsWith("harvest")?11000:6000;
            const deadline=setTimeout(()=>{ if(data===channel) channel.close(); reject(new Error()); },timeout);
            const prefix=String(++sequence)+" ";
            pending={resolve,reject,deadline,prefix};
            try { channel.send(prefix+JSON.stringify(cmd)); }
            catch(error) { clearTimeout(deadline); pending=null; reject(error); }
        });
    }

    /** 读请求允许覆盖旧快照，写失败绝不自动重试，冲突展示在当前编辑器。 */
    async function send(cmd={op:"read"}) {
        if(root.hidden || preview) return;
        const current=session;
        const writing=cmd.op!=="read";
        if(busy) {
            // 刷新期间允许排队一次人工操作。保留点击时的版本，不覆盖另一端的改动。
            if(writing && busy==="read" && (!queued || cmd.op==="pause")) queued=cmd;
            else if(writing) {
                notice.dataset.ok="false";
                notice.textContent="上一项仍在处理，请稍后再试。";
            }
            return;
        }
        busy=writing?"write":"read";
        if(!writing && state?.conditional) cmd={op:"read",version:state.version};
        if(writing) {
            notice.textContent=cmd.op==="menu"?"正在核对地图，请勿同时操作…":
                cmd.op==="harvest_locate"?"正在打开资源详情…":cmd.op==="harvest_verified"?
                "正在核对地点、守军和库存…":"正在提交…";
            notice.dataset.ok="false";
            get("save").disabled=get("cancel").disabled=true;
            get("fields").inert=true;
        }
        try {
            let reply=desktop?await local("/"+pick.value,cmd):await remote(cmd);
            if(cmd.op==="harvest" && !desktop) reply=await prepareHarvest(current,cmd.field,reply);
            if(cmd.op==="harvest_verified" && !desktop && current===session && site)
                reply=await prepareHarvest(current,site.level+" 级"+site.kind,reply,true);
            // 每次只接收上一步的短期续步号，不传触点或游戏文本，最多两次后续导航。
            for(let i=0;cmd.op==="menu" && !desktop && !reply.error && reply.menu_next && i<2;i++) {
                if(current!==session || document.hidden || root.hidden) return;
                if(!reply.menu_access || !/^[0-9a-f]{24}$/.test(reply.menu_next)) throw new Error();
                notice.textContent="正在核对下一页，请勿同时操作…";
                reply=await remote({op:"menu_step",field:reply.menu_next,version:reply.state.version});
            }
            if(current!==session) return;
            const now=reply.state || state;
            get("navigation").hidden=desktop || preview || reply.menu_access!==true ||
                !now || now.rehearsal || now.online || now.failed || !!now.active.length || !!now.requested.length;
            get("once").hidden=get("navigation").hidden || reply.harvest_access!==true;
            if(!writing && state?.conditional && reply.unchanged===state.version) {
                if(inspectFirst && reply.menu_access!==true) paint(state);
                showManual(reply);
                return;
            }
            if(!reply.state) throw new Error();
            if(!state || state.version!==reply.state.version || state.online!==reply.state.online ||
                (inspectFirst && get("navigation").hidden)) paint(reply.state);
            showManual(reply);
            if(reply.error) {
                notice.textContent="";
                (modal.open?get("error"):notice).textContent=reply.error;
            } else if(cmd.op==="harvest_locate") {
                if(!reply.harvest_located) throw new Error();
                queueMicrotask(()=>{ if(current===session && !root.hidden) get("back").click(); });
            } else if(cmd.op==="harvest" || cmd.op==="harvest_verified") {
                if(!reply.harvest_sent && !reply.harvest_cancelled) throw new Error();
                notice.textContent=reply.harvest_sent?"已发送一次，请查看游戏结果。":"取消派出，临时选择仍在游戏中。";
                queueMicrotask(()=>{ if(current===session && !root.hidden) get("back").click(); });
            } else if(cmd.op==="menu") {
                if(reply.menu_sent===true) {
                    notice.textContent="菜单操作已发送，请查看游戏。";
                    queueMicrotask(()=>{ if(current===session && !root.hidden) get("back").click(); });
                } else notice.textContent="未确认菜单操作，请查看游戏。";
            } else if(state.failed && cmd.op!=="save") {
                notice.dataset.ok="false";
                notice.textContent="未能确认任务状态，请在电脑端核对。";
            } else if(writing) {
                modal.close();
                notice.dataset.ok=String(cmd.op==="save");
                notice.textContent=cmd.op==="save"?"已保存，两端共用此设置":
                    cmd.op==="pause" && !state.active.length && !state.requested.length?
                        "已撤销请求，当前无已确认开启的任务":"已提交，等待助手确认";
            } else if(notice.textContent.includes("同步中断")) {
                notice.textContent="同步已恢复，请核对最新状态。";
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
                get("guide").textContent="连接恢复后会重新读取状态，未确认的操作请在电脑核对。";
                get("setup").hidden=true;
                get("navigation").hidden=true;
                state=null;
                for(const row of rows.values()) {
                    row.open.disabled=row.toggle.disabled=true;
                    row.toggle.setAttribute("aria-checked","false");
                    row.phase.textContent=row.receipt.textContent="";
                }
                get("pause").disabled=true;
                if(modal.open) modal.close();
            }
        } finally {
            if(current===session) {
                busy=false;
                get("save").disabled=get("cancel").disabled=false;
                get("fields").inert=false;
                const next=queued;
                queued=null;
                if(next && state) send(next);
            }
        }
    }

    /** 新实例或新通道开始时抛弃上次状态和定时器。 */
    function start() {
        session++;
        inspectFirst=false;
        site=null;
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
        get("guide").textContent="";
        get("setup").hidden=true;
        get("setup").open=false;
        get("navigation").hidden=true;
        get("save").disabled=get("cancel").disabled=false;
        get("fields").inert=false;
        get("log").replaceChildren();
        get("pause").disabled=true;
        for(const row of rows.values()) {
            row.open.disabled=row.toggle.disabled=true;
            row.summary.textContent=row.phase.textContent=row.receipt.textContent="";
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
        get("items").replaceChildren();
        get("log").replaceChildren();
        get("navigation").hidden=true;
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
            if(channel.readyState!=="open" || queued || busy==="write") return;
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
    get("reload").onclick=()=>{
        if(!state || queued || busy==="write") return;
        modal.close();
        edit(editKey);
    };
    modal.oncancel=event=>{ if(busy==="write" || queued) event.preventDefault(); };
    get("cancel").onclick=()=>modal.close();
    get("fields").oninput=()=>{ if(!get("save").hidden) validate(); };
    get("save").onclick=()=>{
        if(!state || get("save").hidden || queued || busy==="write") return;
        if(get("fields").querySelector(".tools input") &&
           [...get("fields").querySelectorAll(".tools input")].some(input=>input.value.trim())) {
            get("error").textContent="还有坐标未添加，请点添加或清空 X 和 Y。";
            return;
        }
        const checked=validate();
        if(!checked) return;
        if(editKey==="platform" && !checked.value) {
            get("error").textContent="请选择登录平台。";
            return;
        }
        send({op:"save",version:editVersion,field:editKey,value:checked.value});
    };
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
