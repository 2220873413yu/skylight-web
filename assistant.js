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
    const ocrHints = {
        collect:"只采清单内的普通资源。X 和 Y 均为 10 至 99，每行一组，也可用分号隔开。停止不撤队。",
        league:"查找本联盟资源矿，维持一支队伍。矿满时等待，不建矿、不撤回已有队伍。",
        hunt:"将主城置于世界地图中央，输入 1 至 200 格。只查找附近可见的普通野怪。出征消耗体力，可能损兵。",
        training:"可多选。训练会消耗普通资源，不使用训练加速。",
        hero:"输入一名英雄的完整姓名（2 至 5 个汉字）。恢复时使用 1 个五分钟英雄恢复加速。",
        beacon:"资源事件会派队，救援和怪物仅巡查。宝藏需全选，只领取已完成的奖励，不派斥候。"
    };
    root.innerHTML = '<div class="shell">'+
        '<header><b class="brand"><i></i>天窗</b><span class="wordmark">SKYLIGHT</span><button id="g-back" hidden>查看画面</button><button id="g-disconnect" hidden>断开</button></header>'+
        '<div class="intro"><h1>驻守助手</h1><select id="g-pick" aria-label="云手机" hidden></select></div>'+
        '<section class="card device"><div><small id="g-badge">正在连接</small><h2 id="g-name">等待设备</h2>'+
        '<span id="g-summary">正在同步设置</span></div><button id="g-pause" disabled>全部暂停</button></section>'+
        '<section id="g-execution" class="card" hidden aria-label="任务执行方式">'+
        '<div role="group" aria-label="选择执行方式">'+
        '<button id="g-execution-ocr">画面识别<small></small></button>'+
        '<button id="g-execution-desktop">电脑版助手<small></small></button></div>'+
        '<p id="g-role"></p><small id="g-mode-lock"></small></section>'+
        '<p id="g-task-message" role="status" hidden></p>'+
        '<p id="g-guide"></p><details id="g-setup" hidden><summary>如何接入电脑版助手</summary>'+
        '<ol><li>在下方设置预期登录平台，登录授权由本人完成。</li>'+
        '<li>已登记的专用助手就绪后会自动接入。未登记时可在对应的电脑版窗口点「天窗接入」。普通雷电窗口不能代替这台云手机的专用会话。</li>'+
        '<li>显示助手在线后，点任务名称设置并启动，或使用右侧开关。查看画面无需等待助手接入。</li></ol></details>'+
        '<p id="g-note" role="status" aria-live="polite"></p>'+
        '<section id="g-alliance" class="card" hidden><div class="row"><h3>联盟采集</h3>'+
        '<button id="g-alliance-run" disabled>开始联盟采集</button></div>'+
        '<p id="g-alliance-status" role="status"></p>'+
        '<small>无需坐标 · 自动查找本联盟资源矿，只派一队。回城后补队，停止不撤回。</small></section>'+
        '<section id="g-city" hidden><div class="card"><div class="row"><h3>兵营训练</h3>'+
        '<button id="g-training-run" disabled>开始训练</button></div>'+
        '<div id="g-units">'+choices.training.map(([id,name],i)=>'<label><input type="checkbox" value="'+id+'">'+name+
        '<small>'+["粮木各 3000","粮矿各 3000","木矿各 3000","粮木矿各 2000"][i]+'</small></label>').join("")+'</div>'+
        '<p id="g-training-status" role="status"></p><small>每人消耗如上。轮流训练至满员，不使用加速。</small></div>'+
        '<div class="card"><div class="row"><h3>英雄恢复</h3><button id="g-hero-run" disabled>开始恢复</button></div>'+
        '<input id="g-hero-name" maxlength="5" placeholder="输入一名英雄，如霍光" aria-label="恢复英雄姓名">'+
        '<p id="g-hero-status" role="status"></p><small>只用 1 个五分钟英雄恢复加速。未找到休息中的目标时每五分钟复查。</small></div>'+
        '<div class="card" id="g-wild" hidden><div class="row"><h3>自动打野</h3><button id="g-hunt-run" disabled>开始打野</button></div>'+
        '<label for="g-radius">距主城最多（格）</label><input id="g-radius" type="number" inputmode="numeric" min="1" max="200" step="1" value="20" required>'+
        '<p id="g-hunt-status" role="status"></p><small id="g-hunt-hint"></small></div>'+
        '<div class="card" id="g-tower" hidden><div class="row"><h3>烽火台</h3><button id="g-beacon-run" disabled>开启烽火台</button></div>'+
        '<div id="g-events">'+choices.beacon.map(([id,name])=>'<label><input type="checkbox" value="'+id+'">'+name+'</label>').join("")+'</div>'+
        '<p id="g-beacon-status" role="status"></p><small id="g-beacon-hint"></small></div></section>'+
        '<section id="g-coords" hidden><h3>普通采集</h3><div class="card">'+
        '<label for="g-points">资源坐标</label><small id="g-total"></small>'+
        '<textarea id="g-points" spellcheck="false" autocomplete="off" placeholder="每行一组 X,Y&#10;例如 97,192&#10;105,206"></textarea>'+
        '<small id="g-invalid" role="alert"></small><div class="actions"><button id="g-store">保存清单</button>'+
        '<button id="g-collect-run">开始采集</button></div></div>'+
        '<p id="g-policy">仅采清单内的资源，优先补少的，同类优先近点。电脑版自动选将并按队列继续采集，不使用恢复道具。停止后已派出的队伍不会撤回。</p></section>'+
        '<section id="g-practice" hidden><div id="g-scene" class="card"></div><button id="g-refresh">重新检查当前页面</button></section>'+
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
        '<button id="g-save">保存</button><button id="g-start" hidden>保存并启动</button></div></dialog></div>';
    const get = id => root.querySelector("#g-"+id);
    const modal=get("editor"), pick=get("pick"), notice=get("note");
    let state=null, session=0, timer=null, busy=false, editKey=null, editVersion=null;
    let data=null, pending=null, queued=null, sequence=0, token="", preview=false;
    let inspectFirst=false, site=null;
    let practice=false;
    const rows = new Map();

    /** 只有明确声明两种执行方式的新版控制器才显示切换入口。 */
    function execution(s) {
        return s?.desktop_tasks===true && !s.rehearsal && ["ocr","desktop"].includes(s.execution_mode)?
            s.execution_mode:null;
    }

    /** 等待任务停止和会话释放，避免同一角色由两个执行端同时控制。 */
    function modeLock(s) {
        if(s.active.length || s.requested.length) return "切换前请全部暂停，等待任务停止。";
        if(s.execution_mode==="desktop" && s.desktop_online) return "切换前请在电脑断开专用助手会话。";
        return s.mode_locked?"当前暂时无法切换，请查看任务状态。":"";
    }

    // 只提交用户选择，等待电脑回执后更新选中项，不在本地搬运两种模式的任务配置。
    for(const value of ["ocr","desktop"]) get("execution-"+value).onclick=()=>{
        const mode=execution(state);
        if(!mode || mode===value || modeLock(state) || root.hidden || modal.open || queued || busy==="write") return;
        send({op:"execution_mode",value,version:state.version});
    };

    /** 不展示角色身份，只说明控制目标、当前连接和手动操作的影响。 */
    function showExecution(s) {
        const mode=execution(s), ocr=mode==="ocr";
        get("execution").hidden=!mode;
        get("task-message").textContent=mode && typeof s.task_message==="string"?s.task_message:"";
        get("task-message").hidden=!get("task-message").textContent;
        for(const key of ["platform","mode"]) rows.get(key).open.parentElement.hidden=ocr;
        get("options").parentElement.hidden=ocr;
        if(!mode) return;
        const lock=modeLock(s);
        for(const key of ["ocr","desktop"]) {
            const btn=get("execution-"+key);
            btn.setAttribute("aria-pressed",String(mode===key));
            btn.disabled=!!lock;
            btn.querySelector("small").textContent=key==="ocr"?(s.ocr_ready?"已就绪":"未就绪"):
                (s.desktop_online?"已连接":"未连接");
        }
        get("role").textContent=ocr?"操作云手机当前登录的角色。手动点击或滑动游戏画面会自动暂停识图任务。":
            "操作电脑版专用会话中的角色。请在电脑核对角色，手动操作前先全部暂停。";
        get("mode-lock").textContent=lock;
        if(ocr) {
            get("badge").textContent=s.online?"画面识别已就绪":"画面识别未就绪";
            get("setup").hidden=true;
            if(!s.failed) get("guide").textContent="先回到世界地图并关闭弹窗。开启后自动操作，暂停不会撤回已派出的队伍。";
        }
    }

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
                if(value && key==="hero" && !state.desktop_tasks && !confirm("英雄恢复可能消耗恢复道具，确定开启？")) return;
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

    /** 本机预览只承认服务器识别到的页面，不复用派队确认流程。 */
    function previewPanel(reply) {
        const initial=!practice;
        practice=true;
        get("practice").hidden=false;
        root.dataset.practice="true";
        get("setup").hidden=get("navigation").hidden=true;
        get("badge").textContent="Windows · 仅预览";
        get("summary").textContent="游戏画面只读，禁止派队";
        get("guide").textContent="点「查看画面」核对游戏。返回助手后，只显示当前页面能用的操作。";
        const box=get("scene"), info=reply.practice;
        if(initial || reply.preview_changed) {
            box.replaceChildren(node("strong","正在识别当前页面…"));
            const current=session;
            setTimeout(()=>{
                if(current===session && practice && !root.hidden) get("refresh").click();
            },initial?50:900);
        }
        if(reply.error) {
            box.replaceChildren(node("strong","这一步已停止"),node("small","请检查画面后重新识别。"));
            return;
        }
        if(!info) return;
        const title=(info.level?info.level+" 级 "+info.kind:"");
        const labels={map:"世界地图",list:"附近资源",vacant:title,occupied:title,scout:title,
                      party:"西施 · 采集队伍",other:"未识别到可操作页面"};
        const notes={map:"打开资源列表后可选择具体地点。",list:"选择一处查看详情，不会出征。",
            vacant:"暂无守军 · 存量 "+info.amount+"。请先看画面核实归属。",
            occupied:"未能确认无人驻守且可采集，已停止。",
            scout:"这里只有侦察按钮，无法采集。关闭详情后可以换一处。",
            party:"负重 "+info.capacity+" · 每分钟 "+info.speed+" · 行军 "+info.seconds+" 秒。仅临时选将，未派出。",
            other:"先查看游戏并核对当前位置。不会尝试点击未知按钮。"};
        box.replaceChildren(node("strong",labels[info.page]),node("small",notes[info.page]));
        /** 固定的预览命令只携带本次步骤号，位置由电脑重新核实。 */
        function action(id,label,op,suffix="") {
            const button=node("button",label);
            button.id="practice-"+id;
            button.onclick=()=>{
                if(!practice || !state || busy==="write" || queued || root.hidden) return;
                if(op==="harvest_team" && !confirm("已确认无主、暂无守军且没有争夺？仅在空队伍临时选择西施，读取预览后停止。")) return;
                send({op,field:info.key+suffix,version:state.version});
            };
            box.append(button);
        }
        if(info.page==="list") info.cards.forEach((card,i)=>{
            if(["伐木场","农田"].includes(card.kind))
                action("card-"+i,"第 "+(i+1)+" 处 · "+card.level+" 级"+card.kind,"harvest_open",String(i));
        });
        if(info.page==="vacant") action("team","仅预览西施队伍","harvest_team");
        if(["vacant","scout","occupied","party"].includes(info.page))
            action("close",info.page==="party"?"退出临时选将":"关闭资源详情","harvest_close");
        get("navigation").hidden=info.page!=="map";
    }
    get("refresh").onclick=()=>{
        if(practice && state && !root.hidden) send({op:"harvest_scan",field:"",version:state.version});
    };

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

    /** 识图运行时只允许开关已配置任务；电脑版仍按各任务及共享选项分别上锁。 */
    function locked(key) {
        const active=[...state.requested,...state.active];
        return (execution(state)==="ocr" && (active.length>0 || state.mode_locked)) || active.includes(key) ||
            (key==="mode" && active.some(k=>k==="collect" || k==="hero")) ||
            (key==="platform" && (state.bound || state.online));
    }

    /** 根据各项真实配置给出摘要，明确区分等待回执和执行端失联。 */
    function describe(k,v) {
        if(k==="hunt") return v+" 格以内";
        if(k==="league") return "一支队伍 · 矿满等待";
        if(k==="collect") return v.length?v.length+" 处资源点":"添加资源坐标";
        if(k==="hero" && execution(state)==="ocr") return v[0]||"输入一名英雄姓名";
        if(k==="hero") return v.length?v.length+" 名英雄":"选择恢复英雄";
        if(k==="platform") return v||"未指定";
        return choices[k].filter(([n])=>Array.isArray(v)?v.includes(n):v===n).map(x=>x[1]).join("、")||"未选择";
    }

    /** 只刷新服务器确认的状态。切换执行方式后关闭旧编辑器，避免把编号当成姓名提交。 */
    function paint(s) {
        if(modal.open && execution(state)!==execution(s)) {
            modal.close();
            notice.textContent="执行方式已切换，请重新核对设置。";
        }
        state=s;
        root.dataset.engine=s.desktop_tasks?"desktop":"standard";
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
        if(s.desktop_tasks && !s.rehearsal) {
            get("badge").textContent=s.online?"电脑版助手在线":"电脑版助手未连接";
            if(!s.failed) get("guide").textContent=s.online?
                "任务由电脑版持续执行。开启后自动派队，不逐次确认。全部暂停不会撤回已出发的队伍。":
                "当前仅能保存设置和查看游戏。等待这台云手机的专用助手接入，连接后不会自动派队。";
        }
        get("setup").hidden=preview || s.online;
        showExecution(s);
        root.dataset.online=String(s.online);
        root.dataset.version=s.version;
        for(const [key,{open,summary,toggle,phase,receipt}] of rows) {
            const active=s.active.includes(key), wanted=s.requested.includes(key);
            // 电脑版可保存三位坐标及独立宝藏事件，切到识图后必须先修正，不能直接开启。
            const mismatched=execution(s)==="ocr" && (
                (key==="collect" && s.options.collect.some(pair=>pair.some(n=>n<10 || n>99))) ||
                (key==="beacon" && s.options.beacon.includes(2) && s.options.beacon.length!==4));
            const missing=mismatched || (key!=="league" && Array.isArray(s.options[key]) && !s.options[key].length);
            const last=s.receipts?.[key];
            const result=last && {on:"确认开启",off:"确认关闭",unknown:"连接中断，待核对",
                rejected:"未确认，请核对",declined:"未开启，请检查设置"}[last[1]];
            receipt.textContent=result?stamp(last[0])+" · "+result:"";
            summary.textContent=describe(key,s.options[key]);
            if(mismatched) summary.textContent+=key==="collect"?" · 请改为两位坐标":" · 宝藏需全选";
            if(s.desktop_tasks && key==="hero") summary.textContent+=execution(s)==="ocr"?
                " · 消耗 1 个五分钟加速":" · 会使用恢复道具";
            if(s.desktop_tasks && key==="hunt") {
                const p=s.hunt_progress;
                summary.textContent+=active && wanted && p?
                    " · 跟踪 "+p.tracked+" 队 · 本轮完成 "+p.completed+" 个"+
                    (p.waiting?" · 等待 "+p.waiting+" 个目标":"")+(p.paused?" · 已暂停找怪":""):
                    " · 自动派队，可能损兵";
            }
            if(s.desktop_tasks && key==="collect" && active && wanted && s.progress) {
                const p=s.progress;
                summary.textContent="已定位 "+p.located+"/"+p.total+
                    (p.limit?" · 队伍 "+p.used+"/"+p.limit:"")+(p.queue_full?" · 满队等待":"");
            }
            toggle.setAttribute("aria-checked",String(active));
            toggle.disabled=!s.online || active!==wanted || (missing && !active) || (s.desktop_tasks && s.failed && !active);
            phase.textContent=active!==wanted?(wanted?"开启中":"暂停中"):active?"已开启":missing?"待设置":"";
            phase.dataset.active=String(active && wanted);
            open.disabled=false;
        }
        get("pause").disabled=(!s.online && !execution(s)) || !(s.active.length||s.requested.length);
        const log=get("log");
        log.replaceChildren();
        for(const [time,text] of s.log.slice(0,6)) {
            const line=node("div");
            line.append(node("time",stamp(time)),node("span",text));
            log.append(line);
        }
        if(!s.log.length) log.append(node("small","暂无操作记录"));
        if(modal.open && editVersion!==s.version) {
            get("start").disabled=true;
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

    /** 按执行方式呈现设置，识图只允许输入一名英雄姓名，电脑版保留编号清单。 */
    function edit(key) {
        if(!state || busy==="write" || queued) return;
        const ocr=execution(state)==="ocr";
        if(ocr && !ocrHints[key]) return;
        editKey=key;
        editVersion=state.version;
        get("title").textContent=names[key];
        get("help").textContent=ocr?ocrHints[key]:hints[key];
        get("error").textContent="";
        get("reload").hidden=true;
        const readonly=preview || key==="league" || locked(key);
        get("save").hidden=readonly;
        get("start").hidden=readonly || !state.desktop_tasks || !state.online || state.failed || !tasks.some(([k])=>k===key);
        if(!get("start").hidden) get("start").textContent="开始"+names[key];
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
            const field=node(key==="hunt" || (ocr && key==="hero")?"input":"textarea");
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
            } else if(ocr && key==="hero") {
                field.placeholder="例如 霍光";
            } else {
                field.placeholder=key==="collect"?"例如 97，192\n105，206":"例如 12，32，51";
                if(ocr) field.placeholder="例如 66，48\n59，65";
                if(key==="collect") coordinateTools(tools,field);
            }
            fields.append(field);
        }
        if(readonly) {
            const why=preview?"只读示例，未连接电脑。":key==="league"?"":key==="platform"?
                "平台已绑定。":ocr?"修改设置前请全部暂停。":"请先关闭相关任务再修改。";
            get("help").textContent=why+get("help").textContent;
            for(const el of fields.querySelectorAll("input,textarea")) el.disabled=true;
        } else {
            if(tools.childElementCount) fields.append(tools);
            validate();
        }
        modal.showModal();
        modal.scrollTop=0;
    }

    /** 区分识图与电脑版的坐标范围和英雄格式，保留全角数字和中文标点输入。 */
    function readValue(key,raw) {
        const fields=get("fields");
        const ocr=execution(state)==="ocr";
        if(choices[key]) {
            const list=[...fields.querySelectorAll(":checked")].map(n=>n.value);
            if(ocr && key==="beacon" && list.includes("2") && list.length!==4)
                throw new Error("识图模式下，宝藏仅支持全选后领取已完成奖励。");
            return Array.isArray(state.options[key])?list.map(Number):list[0]||"";
        }
        const text=(raw??fields.firstChild.value).normalize("NFKC").trim();
        if(key==="hunt") {
            if(!/^\d+$/.test(text) || Number(text)<1 || Number(text)>200) throw new Error("请输入 1 至 200 的整数。");
            return Number(text);
        }
        if(!text) return [];
        if(ocr && key==="hero") {
            if(!/^[一-龥]{2,5}$/.test(text)) throw new Error("请输入一名英雄的完整姓名（2 至 5 个汉字）。");
            return [text];
        }
        const coords=key==="collect", limit=coords?100:1000;
        const parts=text.split(coords?/[;\n]/:/[,、;\s]+/).map(v=>v.trim()).filter(Boolean);
        if(!parts.length || parts.length>limit) throw new Error("请输入 1 至 "+limit+" 项，清空内容可移除全部。");
        const seen=new Map();
        return parts.map((item,i)=>{
            const match=coords?/^(\d+)(?:\s*[,、]\s*|\s+)(\d+)$/.exec(item):/^(\d+)$/.exec(item);
            const numbers=match?.slice(1).map(Number);
            if(ocr && coords && (!match || match.slice(1).some(n=>!/^[1-9]\d$/.test(n))))
                throw new Error("第 "+(i+1)+" 项的 X 和 Y 均需为 10 至 99 的两位数。");
            if(!match || numbers.some(n=>coords?n>10000:n<1 || n>10000000))
                throw new Error("第 "+(i+1)+" 项"+(coords?"需填两个 0 至 10000 的整数。":"需填写有效的英雄编号。"));
            const id=numbers.join(",");
            if(seen.has(id) && raw!==undefined) return null;
            if(seen.has(id)) throw new Error("第 "+(i+1)+" 项与第 "+seen.get(id)+" 项重复。");
            seen.set(id,i+1);
            return coords?numbers:numbers[0];
        }).filter(v=>v!==null);
    }

    /** 坐标只在点击保存或开始时提交，轮询和执行回执不得替换未保存的草稿。 */
    let draftVersion=null;
    const soldiers=Array.from(get("units").querySelectorAll("input")), heroName=get("hero-name");
    const events=Array.from(get("events").querySelectorAll("input"));
    const radius=get("radius"), fields={training:soldiers,hero:[heroName],beacon:events,hunt:[radius]};
    /** 只发送兵种、事件编号或英雄全名，禁止网页传入游戏触点或使用次数。 */
    function selection(key) {
        if(key==="hunt") return radius.valueAsNumber;
        return key!=="hero"?fields[key].filter(el=>el.checked).map(el=>Number(el.value)):
            (/^[一-龥]{2,5}$/.test(heroName.value.trim())?[heroName.value.trim()]:[]);
    }
    /** 运行中的配置来自当前窗口的执行器，空闲时保留未提交的选择。 */
    function drawCity() {
        const worker=!!state?.beacon_worker;
        get("city").hidden=!worker && (!state?.map_mode || !state.city_status);
        for(const el of get("city").children) el.hidden=worker && el!==get("tower");
        if(get("city").hidden) return;
        get("wild").hidden=worker?!state.hunt_worker:!Object.hasOwn(state.city_status,"hunt");
        get("hunt-hint").textContent=(worker?"电脑版助手 · 按设定范围自动找怪。":
            "电脑版未连接。识图试用需将我的主城置于地图中央，只找附近普通强盗，使用关羽默认编队，每次最多派一队。")+
            "仅胜券在握时出征，会消耗体力，可能损兵。不使用疾行令。";
        get("tower").hidden=!worker && !Object.hasOwn(state.city_status,"beacon");
        get("beacon-hint").textContent=worker?
            "电脑版执行 · 救援到达后撤回，怪物仅胜券在握时出征，资源正常采完，宝藏使用已有斥候，完成自动领奖。":
            "本机地图 · 资源自动派队并领取本轮奖励。救援、怪物仅巡查。勾选其余三项后可选宝藏，允许领取全部已完成事件奖励。不派斥候。";
        for(const key of worker?["beacon","hunt"]:Object.keys(fields)) {
            const on=state.requested.includes(key), btn=get(key+"-run"), chosen=worker?state.beacon_items:state.city_selected[key]||[];
            if(key==="hunt") {
                if(on) radius.value=worker?state.hunt_radius:chosen[0];
                radius.disabled=on;
                btn.disabled=!on && (!radius.validity.valid || (worker && (state.failed || state.active.includes(key))));
                btn.textContent=on?"停止打野":worker?"开始打野":"识图打一次";
                btn.setAttribute("aria-pressed",String(on));
                get("hunt-status").textContent=worker?(on!==state.active.includes(key)?"等待电脑版回执":
                    on?"电脑版打野已开启":"电脑版打野已关闭"):state.city_status.hunt;
                continue;
            }
            if(on && key!=="hero") fields[key].forEach(el=>el.checked=chosen.includes(Number(el.value)));
            if(on && key==="hero") heroName.value=chosen[0]||"";
            fields[key].forEach(el=>el.disabled=on);
            if(key==="beacon" && !worker && !on) {
                const treasure=events.find(el=>el.value==="2");
                treasure.disabled=events.some(el=>el!==treasure && !el.checked);
                if(treasure.disabled) treasure.checked=false;
            }
            btn.textContent=(on?"停止":"开始")+({training:"训练",hero:"恢复",beacon:"烽火台"})[key];
            btn.disabled=!on && (!selection(key).length || (worker && (state.failed || state.active.includes(key))));
            btn.setAttribute("aria-pressed",String(on));
            get(key+"-status").textContent=worker?(on!==state.active.includes(key)?"等待电脑版回执":
                on?"电脑版烽火台已开启":"电脑版烽火台已关闭"):state.city_status[key];
        }
    }
    Object.values(fields).flat().forEach(el=>el.oninput=drawCity);
    for(const key of Object.keys(fields)) get(key+"-run").onclick=()=>{
        const worker=(key==="beacon" && state?.beacon_worker)||(key==="hunt" && state?.hunt_worker);
        if((!state?.map_mode && !worker) || root.hidden || busy==="write" || queued || get(key+"-run").disabled) return;
        const stop=state.requested.includes(key);
        const op=worker?("worker_"+key+(stop?"_stop":"")):(stop?"switch":"city_start");
        send({op,field:key,value:stop?false:selection(key),version:state.version});
    };
    function drawCoordinates() {
        drawCity();
        const points=get("points"), run=get("collect-run");
        const active=state.active.includes("collect"), wanted=state.requested.includes("collect");
        const alliance=state.requested.includes("league"), leagueActive=state.active.includes("league");
        get("alliance").hidden=!state.league_access;
        get("alliance-run").disabled=!state.league_access || (!alliance && leagueActive);
        get("alliance-run").textContent=alliance?"停止联盟采集":"开始联盟采集";
        get("alliance-run").setAttribute("aria-pressed",String(alliance));
        get("alliance-status").textContent=state.league_status||
            (leagueActive===alliance?(leagueActive?"电脑版已开启联盟采集":"联盟采集已关闭"):"等待电脑版回执");
        const busyTask=active||wanted, changed=draftVersion!==null && draftVersion!==state.version;
        if(draftVersion===null) points.value=state.options.collect.map(pair=>pair.join(", ")).join("\n");
        let values=null;
        try {
            values=readValue("collect",points.value);
            get("invalid").textContent=changed?"另一端已更新，请重新打开助手后核对。":"";
        } catch(e) {get("invalid").textContent=e.message;}
        get("total").textContent=values?values.length+" / 100 处 · 自动去重":"请检查格式";
        points.disabled=busyTask;
        get("store").disabled=busyTask||!values||changed||(state.map_mode&&state.requested.length>0);
        run.disabled=busyTask?!wanted:(!(state.online||state.map_mode)||!state.can_start||!values?.length||changed);
        run.textContent=busyTask?(wanted?"停止采集":"正在停止…"):state.rehearsal?"开始演练":"开始采集";
        get("name").textContent=state.name;
        get("badge").textContent=state.rehearsal?"离线演练 · 无游戏连接":state.online?"电脑版助手已连接":"专用助手未连接";
        get("summary").textContent=state.failed?"状态异常，请核对电脑版":!state.online?"仅保存清单 · 未启动采集":
            active!==wanted?"等待电脑版回执":active?"采集开关已开启":"采集已停止";
        // 游戏投屏、独立助手会话和本窗口的启动权限是三项不同的状态。
        const reason=state.failed?"请先核对电脑版助手的任务状态。":
            !state.online?"这台云手机未接入电脑版助手。请在对应的独立助手中核对角色并点「天窗接入」，此页会自动更新。":"";
        const limit=!state.can_start&&!state.failed?"本窗口未授权启动采集。请改用 Collect.cmd。":"";
        get("guide").textContent=reason+limit;
        if(active && wanted && state.progress) {
            const {located,total,queue_full,used,limit}=state.progress;
            const teams=Number.isInteger(limit)?"已出征 "+used+" / "+limit+" 队 · ":"";
            get("guide").textContent=teams+"已定位 "+located+" / "+total+" 处 · "+
                (queue_full?"等待空闲队伍":"按库存、距离和武将状态筛选")+"。定位数量不代表已派队。";
        }
        get("guide").dataset.alert=String(!!state.failed);
        if(state.map_mode) {
            const queue=Number.isInteger(state.map_used)?
                "已出征 "+state.map_used+" / "+(state.map_limit??"待核实")+" 队":"按游戏空位补队";
            get("badge").textContent="本机地图采集 · 自动补队";
            get("summary").textContent=(state.requested.length?state.requested.map(k=>names[k]).join("、")+"运行中 · ":"待启动 · ")+queue;
            get("guide").textContent=alliance&&!busyTask?"":state.map_status;
        }
        get("policy").textContent=state.map_mode?
            "只采清单内的农田、伐木场和铁矿。优先选择有采集或负重加成的空闲武将，按游戏可用空位逐队派出，满队后等待。会占用队伍和普通体力，不使用道具或购买队列。请保持世界地图，手动操作或关闭窗口会停止补队。":
            "仅采清单内的资源，优先补少的，同类优先近点。电脑版自动选将并按队列继续采集，不使用恢复道具。停止后已派出的队伍不会撤回。";
        run.setAttribute("aria-describedby","g-guide g-invalid");
        return values;
    }
    get("points").oninput=()=>{
        if(!state?.collection_only) return;
        draftVersion??=state.version;
        notice.textContent="";
        drawCoordinates();
    };
    /** 直接提交当前文本框的整份清单。停止不依赖坐标框内容。 */
    function submitCoordinates(save) {
        if(!state?.collection_only || root.hidden || busy==="write" || queued) return;
        const value=drawCoordinates();
        if(get(save?"store":"collect-run").disabled) return;
        const stop=!save && state.requested.includes("collect");
        send({op:stop?"switch":save?"save":"collect_start",field:"collect",value:stop?false:value,version:state.version});
    }
    get("store").onclick=()=>submitCoordinates(true);
    get("collect-run").onclick=()=>submitCoordinates(false);
    /** 联盟任务只提交布尔开关，不发送普通采集文本或覆盖尚未保存的清单。 */
    get("alliance-run").onclick=()=>{
        if(!state?.league_access || root.hidden || busy==="write" || queued || get("alliance-run").disabled) return;
        send({op:"switch",field:"league",value:!state.requested.includes("league"),version:state.version});
    };

    /** 识图英雄仅限一名，电脑版的大清单只展示前几项，避免千个按钮拖慢手机。 */
    function validate() {
        const key=editKey, items=get("items"), count=get("count");
        get("start").disabled=true;
        items.replaceChildren();
        count.textContent="";
        try {
            const value=readValue(key);
            get("error").textContent=editVersion===state.version?"":"另一端已更新，草稿未保存，请核对后重新编辑。";
            if(Array.isArray(value)) {
                const limit=key==="collect"?100:key==="hero"?(execution(state)==="ocr"?1:1000):choices[key].length;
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
            get("start").disabled=editVersion!==state.version || (Array.isArray(value) && !value.length);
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

    /** 识图任务显式标注执行端，排队期间模式或版本变化时禁止跨模式写入。 */
    async function send(cmd={op:"read"}) {
        if(root.hidden || preview) return;
        const current=session;
        const writing=cmd.op!=="read";
        if(["start","save","switch"].includes(cmd.op) && execution(state)==="ocr") {
            if(cmd.version!==state.version || (cmd.op!=="switch" && locked(cmd.field))) {
                (modal.open?get("error"):notice).textContent="任务状态已更新，请重新核对。";
                return;
            }
            cmd={...cmd,engine:"ocr"};
        }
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
            if(state?.collection_only) get("coords").inert=true;
            notice.textContent=cmd.op==="menu"?"正在核对地图，请勿同时操作…":
                cmd.op==="harvest_locate"?"正在打开资源详情…":cmd.op==="harvest_verified"?
                "正在核对地点、守军和库存…":"正在提交…";
            notice.dataset.ok="false";
            get("save").disabled=get("cancel").disabled=true;
            get("fields").inert=true;
            if(practice) {
                get("practice").inert=true;
                notice.textContent=cmd.op==="harvest_scan"?"正在核对当前页面…":"正在核对菜单…";
            }
        }
        try {
            let reply=desktop?await local("/"+pick.value,cmd):await remote(cmd);
            for(let i=0;practice && cmd.op==="harvest_team" && reply.preview_only &&
                    ["general","review"].includes(reply.practice?.page) && i<2;i++) {
                if(current!==session || root.hidden || document.hidden) return;
                notice.textContent=i?"正在读取负重和行军时间…":"正在核对空队伍与西施…";
                reply=await remote({op:"harvest_continue",field:reply.practice.key,version:reply.state.version});
            }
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
            if(reply.state?.collection_only===true && !preview) {
                state=reply.state;
                root.dataset.coords="true";
                get("coords").hidden=false;
                if(writing && !reply.error) {
                    if(cmd.field!=="collect" && draftVersion!==null) draftVersion=state.version;
                    else draftVersion=null;
                }
                drawCoordinates();
                if(writing) notice.textContent=reply.error || (cmd.op==="save"?"清单已保存，本次只保存坐标":"");
                return;
            }
            if(reply.preview_only===true && !desktop && !preview) {
                if(reply.unchanged!==undefined && state?.version===reply.unchanged) return;
                if(!reply.state) throw new Error();
                paint(reply.state);
                if(cmd.op==="menu" && reply.menu_sent) reply.preview_changed=true;
                previewPanel(reply);
                notice.textContent=reply.error || "";
                return;
            }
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
            // 只提示本次刷新新增的拒绝，避免把上次任务记录显示成新故障。
            const declined=state && !writing && tasks.filter(([key])=>state.requested.includes(key) &&
                !reply.state.requested.includes(key) && reply.state.receipts?.[key]?.[1]==="declined");
            // 识图工作进程可在设置版本不变时更新任务状态。
            if(!state || state.version!==reply.state.version || state.online!==reply.state.online ||
                execution(state) || execution(reply.state) ||
                (inspectFirst && get("navigation").hidden)) paint(reply.state);
            showManual(reply);
            if(reply.error) {
                notice.textContent="";
                (modal.open?get("error"):notice).textContent=reply.error;
            } else if(cmd.op==="execution_mode") {
                notice.dataset.ok=String(execution(state)===cmd.value);
                notice.textContent=execution(state)===cmd.value?"已切换，请核对设置后手动开启任务。":"未确认切换，请核对执行方式。";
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
                notice.textContent=cmd.op==="save"?(execution(state)?"已保存设置":"已保存，两端共用此设置"):
                    cmd.op==="pause" && !state.active.length && !state.requested.length?
                        "已撤销请求，当前无已确认开启的任务":"已提交，等待助手确认";
            } else if(declined?.length) {
                notice.dataset.ok="false";
                notice.textContent=declined.map(([,title])=>title).join("、")+"未开启，请检查设置。";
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
                showExecution(null);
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
                get("coords").inert=false;
                get("practice").inert=false;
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
        draftVersion=null;
        get("coords").inert=false;
        inspectFirst=false;
        site=null;
        practice=false;
        root.dataset.practice="false";
        get("practice").hidden=true;
        get("practice").inert=false;
        get("scene").replaceChildren();
        root.scrollTop=0;
        busy=false;
        queued=null;
        clearInterval(timer);
        modal.close();
        root.hidden=false;
        root.dataset.online="false";
        delete root.dataset.engine;
        get("badge").textContent="正在连接";
        state=null;
        showExecution(null);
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
        get("coords").hidden=true;
        root.dataset.coords="false";
        get("points").value="";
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
        practice=false;
        root.dataset.practice="false";
        get("practice").hidden=true;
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
    /** 在同一版本下保存并启动，识图运行中禁止改配置，断线后不重发。 */
    function submitSettings(start) {
        if(!state || get("save").hidden || queued || busy==="write") return;
        if(execution(state)==="ocr" && locked(editKey)) return;
        if(start && (get("start").hidden || get("start").disabled || !state.desktop_tasks || !state.online)) return;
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
        send({op:start?"start":"save",version:editVersion,field:editKey,value:checked.value});
    }
    get("save").onclick=()=>submitSettings(false);
    get("start").onclick=()=>submitSettings(true);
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
