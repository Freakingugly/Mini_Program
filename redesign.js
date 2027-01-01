/* Medical Learning Platform — new dashboard, learning hub, KROK shell and analytics */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const safeHistory = () => {
    try { return typeof readHistory === "function" ? readHistory().filter(x => x && Number.isFinite(Number(x.score))) : []; }
    catch (_) { return []; }
  };
  const escText = (value) => String(value ?? "");
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const svgEl = (tag, attrs = {}) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k,v]) => node.setAttribute(k, String(v)));
    return node;
  };
  const avg = (items) => items.length ? Math.round(items.reduce((s,x)=>s+Number(x.score||0),0)/items.length) : 0;
  const best = (items) => items.length ? Math.max(...items.map(x=>Number(x.score)||0)) : 0;
  const dateLabel = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("uk-UA",{day:"2-digit",month:"2-digit"});
  };
  const makeMetric = (value,label) => {
    const card=make("div","ml-metric"); card.append(make("strong","",value),make("span","",label)); return card;
  };
  const makeAction = (icon,title,description,action) => {
    const button=make("button","ml-action-card"); button.type="button";
    button.append(make("span","ml-action-icon",icon));
    const copy=make("span","ml-action-copy"); copy.append(make("strong","",title),make("small","",description));
    button.append(copy,make("span","","›"));
    button.addEventListener("click",action); return button;
  };
  const buildChart = (items, compact=false) => {
    if (!items.length) {
      const empty=make("div","ml-chart-empty","Після перших завершених тестів тут з’явиться графік твоїх результатів.");
      return empty;
    }
    const data=items.slice(0,8).reverse();
    const width=720,height=compact?190:240,left=36,right=16,top=16,bottom=42;
    const plotW=width-left-right,plotH=height-top-bottom;
    const svg=svgEl("svg",{viewBox:`0 0 ${width} ${height}`,role:"img","aria-label":"Графік результатів останніх тестів"});
    [0,50,100].forEach(value=>{
      const y=top+plotH-(value/100)*plotH;
      svg.append(svgEl("line",{x1:left,y1:y,x2:width-right,y2:y,stroke:"var(--ml-border)","stroke-dasharray":"4 5"}));
      const label=svgEl("text",{x:left-9,y:y+4,"text-anchor":"end",fill:"var(--ml-muted)","font-size":"11"});
      label.textContent=String(value); svg.append(label);
    });
    const step=plotW/data.length,barW=Math.min(42,step*.52);
    data.forEach((item,index)=>{
      const score=Math.max(0,Math.min(100,Number(item.score)||0));
      const barH=Math.max(3,plotH*score/100),x=left+step*index+(step-barW)/2,y=top+plotH-barH;
      svg.append(svgEl("rect",{x,y,width:barW,height:barH,rx:8,fill:"url(#ml-chart-gradient)"}));
      const value=svgEl("text",{x:x+barW/2,y:Math.max(12,y-7),"text-anchor":"middle",fill:"var(--ml-text)","font-size":"11","font-weight":"700"});
      value.textContent=score+"%"; svg.append(value);
      const date=svgEl("text",{x:x+barW/2,y:height-14,"text-anchor":"middle",fill:"var(--ml-muted)","font-size":"10"});
      date.textContent=dateLabel(item.date||item.completed_at); svg.append(date);
    });
    const defs=svgEl("defs"),gradient=svgEl("linearGradient",{id:"ml-chart-gradient",x1:"0",y1:"0",x2:"0",y2:"1"});
    gradient.append(svgEl("stop",{offset:"0%","stop-color":"var(--ml-accent)"}),svgEl("stop",{offset:"100%","stop-color":"var(--ml-primary)"}));
    defs.append(gradient); svg.prepend(defs);
    const wrap=make("div","ml-chart-wrap"); wrap.append(svg); return wrap;
  };
  const addScreen = (id, html) => {
    if ($(id)) return $(id);
    const section=make("section","screen ml-screen"); section.id=id; section.innerHTML=html;
    const shell=document.querySelector(".app-shell")||document.body;
    const nav=document.querySelector(".home-bottom-nav");
    if(nav&&nav.parentElement===shell) shell.insertBefore(section,nav); else shell.append(section);
    return section;
  };
  const history=()=>safeHistory().sort((a,b)=>Date.parse(b.date||b.completed_at||0)-Date.parse(a.date||a.completed_at||0));
  const show = (id) => {
    document.body.classList.add("ml-redesign-active");
    if (typeof switchScreen==="function") switchScreen(id);
    if(id==="screen-dashboard") renderDashboard();
    if(id==="screen-statistics") renderStatistics();
    if(id==="screen-krok") renderKrok();
    document.querySelectorAll(".home-nav-item").forEach(b=>b.classList.toggle("active",b.dataset.mlTarget===id));
    const nav=$("btn-nav-profile"); if(nav&&id==="screen-profile") nav.classList.add("active");
  };
  const renderDashboard = () => {
    const items=history(), average=avg(items), top=best(items);
    const screen=$("screen-dashboard"); if(!screen)return;
    screen.innerHTML="";
    const hero=make("section","ml-hero");
    hero.append(make("span","ml-eyebrow","ТВІЙ НАВЧАЛЬНИЙ ПРОСТІР"),make("h1","","Навчайся впевнено. Розвивайся щодня."),make("p","","Тести, навчальні матеріали та підготовка до КРОК — в одному зручному місці."));
    const metrics=make("div","ml-metrics");
    metrics.append(makeMetric(items.length,"Завершено тестів"),makeMetric(items.length?average+"%":"—","Середній результат"),makeMetric(items.length?top+"%":"—","Найкращий результат"));
    const graph=make("section","ml-panel"); graph.append(make("h2","ml-section-title","Динаміка результатів"),buildChart(items,true));
    const quick=make("section",""); quick.append(make("h2","ml-section-title","Швидкий доступ"));
    const actions=make("div","ml-actions-grid");
    actions.append(
      makeAction("▤","Навчання","Звичайні тести, бібліотека та обране",()=>show("screen-learning")),
      makeAction("✚","Підготовка до КРОК","Чотири незалежні екзаменаційні напрями",()=>show("screen-krok")),
      makeAction("▥","Моя статистика","Результати, прогрес і складні теми",()=>show("screen-statistics")),
      makeAction("◉","Профіль","Налаштування та досягнення",()=>{if(typeof openProfile==="function")openProfile();else show("screen-profile");})
    );
    const auth=window.medicalAuthState||{},roles=Array.isArray(auth.roles)?auth.roles:[];
    if(auth.status==="authenticated"&&(roles.includes("teacher")||roles.includes("admin")||auth.isAdmin)){
      actions.append(makeAction("🎓","Кабінет викладача","Мої тести, результати студентів та імпорт",()=>{if(typeof window.medicalOpenTeacherScreen==="function")window.medicalOpenTeacherScreen();else $("btn-nav-teacher")?.click();}));
    }
    quick.append(actions);
    screen.append(hero,metrics,graph,quick);
  };
  const renderLearning = () => {
    const screen=$("screen-learning"); if(!screen)return;
    screen.innerHTML="";
    const header=make("header","ml-page-header"); const copy=make("div","");
    copy.append(make("h1","","Навчання"),make("p","","Усі інструменти для щоденної підготовки."));
    header.append(copy,make("span","ml-chip","Навчальна бібліотека"));
    const grid=make("div","ml-actions-grid");
    grid.append(
      makeAction("🧠","Звичайні тести","Предмети, рівні складності та тренування",()=>show("screen-home")),
      makeAction("📚","Бібліотека","Спільні й особисті навчальні матеріали",()=>{$("btn-open-library")?.click();}),
      makeAction("☆","Обрані запитання","Збережені питання для повторення",()=>{$("btn-nav-favorites")?.click();}),
      makeAction("⌕","Пошук запитань","Знайди питання за предметом і темою",()=>{$("btn-open-question-search")?.click();})
    );
    screen.append(header,grid);
  };
  let activeKrokDirection = null;
  let activeKrokAttempt = null;
  let activeKrokIndex = 0;
  let activeKrokTimer = null;
  let activeKrokAnswers = {};

  const getKrokClient = () => window.medicalSupabase || null;
  const invokeKrok = async (body) => {
    const client=getKrokClient();
    if(!client) throw new Error("Потрібно увійти через Telegram, щоб працювати з КРОК.");
    const {data,error}=await client.functions.invoke("krok-engine",{body});
    if(error) throw new Error(error.message||"Помилка сервера КРОК");
    if(data&&data.error) throw new Error(data.error);
    return data;
  };
  const renderKrok = async () => {
    const screen=$("screen-krok"); if(!screen)return;
    screen.innerHTML="";
    const header=make("section","ml-hero");
    header.append(make("span","ml-eyebrow","ОКРЕМИЙ ЕКЗАМЕНАЦІЙНИЙ МОДУЛЬ"),make("h1","","Підготовка до КРОК"),make("p","","Чотири незалежні банки запитань. Усі напрями відкриті для перегляду кожному користувачу."));
    const grid=make("div","ml-actions-grid ml-direction-grid");
    const loading=make("div","ml-chart-empty","Завантажую напрями та доступні запитання…");
    screen.append(header,loading,grid);
    const auth=window.medicalAuthState||{},roles=Array.isArray(auth.roles)?auth.roles:[];
    if(auth.status==="authenticated"&&(auth.isAdmin||roles.includes("admin")||roles.includes("teacher"))){const manage=make("button","ml-krok-primary","Керування банками КРОК");manage.type="button";manage.addEventListener("click",renderKrokManager);screen.insertBefore(manage,loading);}
    const client=getKrokClient();
    if(!client){loading.textContent="Увійди через Telegram, щоб завантажити банки КРОК. Перегляд напрямів буде доступний після авторизації.";return;}
    const {data:directions,error}=await client.from("krok_directions").select("id,title,subtitle,description,sort_order").eq("is_active",true).order("sort_order");
    if(error){loading.textContent="Не вдалося завантажити напрями КРОК. Спробуй оновити сторінку.";return;}
    loading.remove();
    for(const direction of (directions||[])){
      const {count}=await client.from("krok_questions").select("id",{count:"exact",head:true}).eq("direction_id",direction.id).eq("is_published",true);
      const card=make("button","ml-direction-card");card.type="button";
      const top=make("div","ml-direction-top");top.append(make("span","ml-direction-symbol",direction.id==="krok_m"?"М":direction.id==="krok_v"?"В":direction.id==="krok1"?"Ⅰ":"Ⅱ"),make("span","ml-status",String(count||0)+" запитань"));
      card.append(top,make("strong","",direction.title),make("p","",direction.description||direction.subtitle||""),make("span","ml-note","Відкрити банк →"));
      card.addEventListener("click",()=>openKrokDirection(direction));
      grid.append(card);
    }
    if(!directions||!directions.length)screen.append(make("div","ml-chart-empty","Напрями КРОК ще не налаштовані."));
  };

  const renderKrokManager = async () => {
    let screen=$("screen-krok-manager");
    if(!screen)screen=addScreen("screen-krok-manager","");
    screen.innerHTML="";show("screen-krok-manager");
    const client=getKrokClient(),auth=window.medicalAuthState||{};
    if(!client||auth.status!=="authenticated"){screen.append(make("div","ml-chart-empty","Потрібна авторизація викладача або адміністратора."));return;}
    const header=make("header","ml-page-header"),copy=make("div","");
    copy.append(make("h1","","Керування банками КРОК"),make("p","","Створення, перевірка та публікація запитань."));
    const back=make("button","ml-chip","← До КРОК");back.type="button";back.addEventListener("click",()=>show("screen-krok"));
    header.append(copy,back);screen.append(header);
    const directions=["krok1","krok2","krok_m","krok_v"];
    const directionSelect=make("select","ml-krok-select");
    const labels={krok1:"КРОК 1",krok2:"КРОК 2",krok_m:"КРОК М",krok_v:"КРОК В"};
    directions.forEach(id=>{const o=make("option","",labels[id]);o.value=id;directionSelect.append(o);});
    const form=make("section","ml-panel");
    form.append(make("h2","ml-section-title","Нове запитання"));
    const prompt=make("textarea","ml-krok-input");prompt.placeholder="Текст запитання";prompt.rows=4;
    const topic=make("input","ml-krok-input");topic.placeholder="Тема / розділ";
    const difficulty=make("select","ml-krok-select");
    [["easy","Легке"],["medium","Середнє"],["hard","Складне"]].forEach(([v,l])=>{const o=make("option","",l);o.value=v;difficulty.append(o);});
    const optionInputs=[];
    let editingQuestionId=null;
    for(let i=0;i<5;i++){const input=make("input","ml-krok-input");input.placeholder="Варіант "+String.fromCharCode(65+i);optionInputs.push(input);}
    const correct=make("select","ml-krok-select");
    ["A","B","C","D","E"].forEach((v,i)=>{const o=make("option","", "Правильна відповідь: "+v);o.value=String(i);correct.append(o);});
    const explanation=make("textarea","ml-krok-input");explanation.placeholder="Пояснення до правильної відповіді";explanation.rows=3;
    const imageUrl=make("input","ml-krok-input");imageUrl.placeholder="Посилання на зображення (необов’язково)";
    const publishLabel=make("label","ml-krok-publish");const publish=make("input","");publish.type="checkbox";publishLabel.append(publish,make("span","","Опублікувати одразу після збереження"));
    const save=make("button","ml-krok-primary","Зберегти запитання");save.type="button";
    form.append(directionSelect,prompt,topic,difficulty,...optionInputs,correct,explanation,imageUrl,publishLabel,save);
    const importPanel=make("section","ml-panel");
    importPanel.append(make("h2","ml-section-title","Імпорт запитань"));
    importPanel.append(make("p","ml-note","Word (.docx) і PDF: кожне питання окремо, п’ять варіантів A)–E) та рядок «Правильна відповідь: C». Excel (.xlsx/.xls): стовпці «Питання», «Варіант 1»–«Варіант 5», «Правильна відповідь»; необов’язковий стовпець «Тема». Один файл — до 100 запитань. Після розпізнавання обов’язково перевір попередній перегляд."));
    const fileInput=make("input","ml-krok-input");fileInput.type="file";fileInput.accept=".docx,.xlsx,.xls,.pdf,application/pdf";
    const importStatus=make("p","ml-note","Файл ще не вибрано. Для кожного запитання потрібні п’ять варіантів A–E.");
    const importPreview=make("div","ml-krok-import-preview");
    const publishImported=make("input","");publishImported.type="checkbox";
    const publishImportedLabel=make("label","ml-krok-publish");publishImportedLabel.append(publishImported,make("span","","Опублікувати імпортовані запитання одразу"));
    const importButton=make("button","ml-krok-primary","Імпортувати в обраний банк");importButton.type="button";importButton.disabled=true;
    let pendingKrokImport=[];
    const loadScript=async(src,test)=>{
      if(test())return;
      await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src=src;script.onload=resolve;script.onerror=()=>reject(new Error("Не вдалося завантажити модуль обробки файлу."));document.head.append(script);});
      if(!test())throw new Error("Модуль обробки файлу не завантажився.");
    };
    const parseTextQuestions=(raw)=>{
      const lines=String(raw||"").replace(/\r/g,"").split("\n").map(x=>x.trim()).filter(Boolean),out=[];
      let current=null;
      const flush=()=>{if(current){if(current.prompt&&current.options.length>=2)out.push(current);current=null;}};
      for(const line of lines){
        const ans=line.match(/^(?:правильн(?:а|ий)\s+відповідь|відповідь|answer|ключ)\s*[:：-]\s*([А-ДA-E1-5])/i);
        if(ans&&current){const v=ans[1].toUpperCase();current.correct_index=/^[1-5]$/.test(v)?Number(v)-1:({А:0,Б:1,В:2,Г:3,Д:4,A:0,B:1,C:2,D:3,E:4}[v]??-1);continue;}
        const opt=line.match(/^(?:([А-ДA-H])|([1-8]))[).:\-]\s*(.+)$/i);
        if(opt&&current){current.options.push(opt[3].trim());continue;}
        const numbered=line.match(/^(?:питання\s*)?\d+[).:\-]\s*(.+)$/i);
        if(numbered){flush();current={prompt:numbered[1],options:[],correct_index:-1};continue;}
        if(!current){current={prompt:line,options:[],correct_index:-1};continue;}
        if(!current.options.length)current.prompt+=" "+line;
        else if(current.options.length<8)current.options.push(line);
      }
      flush();return out;
    };
    const parseExcelQuestions=(rows)=>{
      if(!rows.length)return [];
      const norm=x=>String(x||"").toLowerCase().replace(/[\s_]+/g," ").trim();
      const headers=rows[0].map(norm),find=names=>headers.findIndex(h=>names.some(n=>h===n||h.includes(n)));
      const qi=find(["питання","запитання","question","текст питання"]);
      const oi=[1,2,3,4,5].map(n=>find(["варіант "+n,"відповідь "+n,"option "+n,"answer "+String.fromCharCode(64+n),"варіант "+String.fromCharCode(1039+n).toLowerCase()]));
      const ci=find(["правильна відповідь","правильний варіант","correct answer","correct option","ключ"]),ti=find(["тема","topic"]);
      if(qi<0||oi.some(x=>x<0)||ci<0)throw new Error("У таблиці потрібні стовпці: Питання, Варіант 1–5, Правильна відповідь.");
      return rows.slice(1).filter(r=>r[qi]).map(r=>{
        const options=oi.map(i=>String(r[i]||"").trim()),v=String(r[ci]||"").trim().toUpperCase();
        const idx=/^[1-5]$/.test(v)?Number(v)-1:({А:0,Б:1,В:2,Г:3,Д:4,A:0,B:1,C:2,D:3,E:4}[v]??options.findIndex(x=>norm(x)===norm(v)));
        return {prompt:r[qi],options,correct_index:idx,topic:ti>=0?String(r[ti]||"").trim():""};
      });
    };
    const extractPdfText=async(file)=>{
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",()=>!!window.pdfjsLib);
      window.pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      const pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
      let text="";
      for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
        importStatus.textContent="Читаю PDF: сторінка "+pageNo+" із "+pdf.numPages+"…";
        const page=await pdf.getPage(pageNo),content=await page.getTextContent();
        text+=content.items.map(item=>(item.str||"")+(item.hasEOL?"\n":" ")).join("")+"\n";
      }
      if(text.replace(/\s/g,"").length>100)return text;
      if(pdf.numPages>20)throw new Error("PDF схожий на сканований і має понад 20 сторінок. Для безпечного OCR розділи його на менші файли.");
      await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",()=>!!window.Tesseract);
      let ocr="";
      for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
        importStatus.textContent="OCR сканованого PDF: сторінка "+pageNo+" із "+pdf.numPages+"…";
        const page=await pdf.getPage(pageNo),viewport=page.getViewport({scale:1.5}),canvas=document.createElement("canvas");
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;
        const result=await window.Tesseract.recognize(canvas,"ukr+eng");
        ocr+=String(result.data.text||"")+"\n";
      }
      return ocr;
    };
    fileInput.addEventListener("change",async()=>{
      const file=fileInput.files&&fileInput.files[0];pendingKrokImport=[];importButton.disabled=true;importPreview.innerHTML="";
      if(!file){importStatus.textContent="Файл не вибрано.";return;}
      try{
        let questions=[];
        const ext=file.name.split(".").pop().toLowerCase();
        if(ext==="docx"){
          await loadScript("https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js",()=>!!window.mammoth);
          const result=await window.mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});
          questions=parseTextQuestions(result.value);
        }else if(ext==="xlsx"||ext==="xls"){
          await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",()=>!!window.XLSX);
          const workbook=window.XLSX.read(await file.arrayBuffer(),{type:"array"});
          questions=parseExcelQuestions(window.XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],{header:1,defval:""}));
        }else if(ext==="pdf"){
          questions=parseTextQuestions(await extractPdfText(file));
        }else throw new Error("Формат файлу не підтримується.");
        questions=questions.map(q=>({prompt:String(q.prompt||"").trim(),options:(q.options||[]).map(x=>String(x||"").trim()),correct_index:Number(q.correct_index),topic:String(q.topic||"").trim()}));
        const invalid=questions.filter(q=>!q.prompt||q.options.length!==5||q.options.some(x=>!x)||!Number.isInteger(q.correct_index)||q.correct_index<0||q.correct_index>=5);
        if(!questions.length)throw new Error("Не вдалося знайти запитання з п’ятьма варіантами A–E та правильною відповіддю.");
        if(questions.length>100)throw new Error("За один раз можна імпортувати не більше 100 запитань. Розділи файл на кілька частин.");
        if(invalid.length)throw new Error("Є "+invalid.length+" запитань із помилками або без правильної відповіді. Виправ документ і повтори імпорт.");
        pendingKrokImport=questions;
        importStatus.textContent="Розпізнано "+questions.length+" запитань. Перевір приклади нижче.";
        questions.slice(0,6).forEach((q,i)=>{
          const row=make("div","ml-krok-import-item");
          row.append(make("strong","",String(i+1)+". "+q.prompt),make("span","ml-note",(q.topic?"Тема: "+q.topic+" · ":"")+q.options.length+" варіанти · правильний: "+String.fromCharCode(65+q.correct_index)));
          importPreview.append(row);
        });
        if(questions.length>6)importPreview.append(make("p","ml-note","…і ще "+(questions.length-6)+" запитань."));
        importButton.disabled=false;
      }catch(error){importStatus.textContent=error.message;pendingKrokImport=[];importButton.disabled=true;}
    });
    importButton.addEventListener("click",async()=>{
      if(!pendingKrokImport.length)return;
      const userId=auth.user&&auth.user.id;if(!userId){importStatus.textContent="Не вдалося визначити обліковий запис.";return;}
      importButton.disabled=true;let saved=0;
      for(const q of pendingKrokImport){
        const {data:question,error}=await client.from("krok_questions").insert({
          direction_id:directionSelect.value,prompt:q.prompt,options:q.options,topic:q.topic||"Імпорт",
          difficulty:"medium",explanation:"",source_label:fileInput.files[0]?.name||"Імпорт",
          is_published:false,created_by:userId
        }).select("id").single();
        if(error||!question){importStatus.textContent="Збережено "+saved+" із "+pendingKrokImport.length+". Помилка створення запитання.";break;}
        const {error:keyError}=await client.from("krok_question_keys").insert({question_id:question.id,correct_index:q.correct_index});
        if(keyError){await client.from("krok_questions").delete().eq("id",question.id);importStatus.textContent="Збережено "+saved+" із "+pendingKrokImport.length+". Не вдалося зберегти правильну відповідь.";break;}
        if(publishImported.checked){
          const {error:pubError}=await client.from("krok_questions").update({is_published:true}).eq("id",question.id);
          if(pubError){importStatus.textContent="Збережено "+(saved+1)+" запитань, але публікація не вдалася.";saved++;break;}
        }
        saved++;
      }
      if(saved===pendingKrokImport.length)importStatus.textContent="Успішно імпортовано: "+saved+" запитань.";
      pendingKrokImport=[];importButton.disabled=true;importPreview.innerHTML="";refreshList();
    });
    importPanel.append(fileInput,importStatus,importPreview,publishImportedLabel,importButton);
    const listPanel=make("section","ml-panel");listPanel.append(make("h2","ml-section-title","Запитання в банку"));
    const refreshList=async()=>{
      listPanel.innerHTML="";listPanel.append(make("h2","ml-section-title","Запитання в банку"));
      const {data:questions,error}=await client.from("krok_questions").select("id,direction_id,prompt,topic,is_published,created_at").eq("direction_id",directionSelect.value).order("created_at",{ascending:false}).limit(100);
      if(error){listPanel.append(make("div","ml-chart-empty","Не вдалося завантажити список запитань."));return;}
      if(!questions||!questions.length){listPanel.append(make("div","ml-chart-empty","У цьому банку ще немає запитань."));return;}
      questions.forEach(q=>{
        const row=make("div","ml-krok-review");
        row.append(make("strong","",q.is_published?"Опубліковано":"Чернетка"),make("p","",q.prompt),make("span","ml-note",q.topic||"Без теми"));
        const actions=make("div","ml-krok-controls");
        const edit=make("button","ml-chip","Редагувати");edit.type="button";
        edit.addEventListener("click",async()=>{
          try{
            const data=await invokeKrok({action:"get_question_for_edit",question_id:q.id});
            const item=data.question;
            if((item.options||[]).length>5){if(typeof showToast==="function")showToast("Для редагування потрібен формат до п’яти варіантів.");return;}
            editingQuestionId=item.id;
            directionSelect.value=item.direction_id;prompt.value=item.prompt;topic.value=item.topic||"";
            difficulty.value=item.difficulty||"medium";optionInputs.forEach((input,index)=>input.value=item.options[index]||"");
            correct.value=String(data.correct_index||0);explanation.value=item.explanation||"";
            imageUrl.value=item.image_url||"";publish.checked=!!item.is_published;
            form.querySelector("h2").textContent="Редагувати запитання";
            save.textContent="Зберегти зміни";form.scrollIntoView({behavior:"smooth",block:"start"});
          }catch(error){if(typeof showToast==="function")showToast(error.message);}
        });
        const toggle=make("button","ml-chip",q.is_published?"Зняти з публікації":"Опублікувати");toggle.type="button";
        toggle.addEventListener("click",async()=>{const {error}=await client.from("krok_questions").update({is_published:!q.is_published,updated_at:new Date().toISOString()}).eq("id",q.id);if(error){if(typeof showToast==="function")showToast("Не вдалося змінити публікацію.");}else refreshList();});
        const remove=make("button","ml-chip","Видалити");remove.type="button";
        remove.addEventListener("click",async()=>{if(!confirm("Видалити це запитання?"))return;const {error}=await client.from("krok_questions").delete().eq("id",q.id);if(error){if(typeof showToast==="function")showToast("Не вдалося видалити запитання.");}else refreshList();});
        actions.append(edit,toggle,remove);row.append(actions);listPanel.append(row);
      });
    };
    directionSelect.addEventListener("change",refreshList);
    save.addEventListener("click",async()=>{
      const options=optionInputs.map(x=>x.value.trim()).filter(Boolean);
      if(prompt.value.trim().length<3||options.length<2){if(typeof showToast==="function")showToast("Додай текст запитання та щонайменше два варіанти відповіді.");return;}
      if(Number(correct.value)>=options.length){if(typeof showToast==="function")showToast("Обраний правильний варіант не заповнений.");return;}
      const userId=auth.user&&auth.user.id;
      if(!userId){if(typeof showToast==="function")showToast("Не вдалося визначити користувача.");return;}
      save.disabled=true;save.textContent="Зберігаю…";
      if(editingQuestionId){
        try{
          await invokeKrok({
            action:"update_question",question_id:editingQuestionId,prompt:prompt.value.trim(),options,
            correct_index:Number(correct.value),topic:topic.value.trim(),difficulty:difficulty.value,
            explanation:explanation.value.trim(),image_url:imageUrl.value.trim()||null,is_published:publish.checked
          });
          editingQuestionId=null;prompt.value="";topic.value="";optionInputs.forEach(x=>x.value="");
          explanation.value="";imageUrl.value="";publish.checked=false;
          form.querySelector("h2").textContent="Нове запитання";save.disabled=false;save.textContent="Зберегти запитання";
          if(typeof showToast==="function")showToast("Зміни запитання збережено.");refreshList();return;
        }catch(error){save.disabled=false;save.textContent="Зберегти зміни";if(typeof showToast==="function")showToast(error.message);return;}
      }
      const {data:question,error}=await client.from("krok_questions").insert({
        direction_id:directionSelect.value,prompt:prompt.value.trim(),options,topic:topic.value.trim(),
        difficulty:difficulty.value,explanation:explanation.value.trim(),image_url:imageUrl.value.trim()||null,
        is_published:false,created_by:userId
      }).select("id").single();
      if(error||!question){save.disabled=false;save.textContent="Зберегти запитання";if(typeof showToast==="function")showToast("Не вдалося зберегти запитання. Перевір права доступу.");return;}
      const {error:keyError}=await client.from("krok_question_keys").insert({question_id:question.id,correct_index:Number(correct.value)});
      if(keyError){
        await client.from("krok_questions").delete().eq("id",question.id);
        save.disabled=false;save.textContent="Зберегти запитання";if(typeof showToast==="function")showToast("Не вдалося зберегти правильну відповідь. Запитання скасовано.");return;
      }
      if(publish.checked){
        const {error:publishError}=await client.from("krok_questions").update({is_published:true}).eq("id",question.id);
        if(publishError&&typeof showToast==="function")showToast("Запитання збережено як чернетку: не вдалося опублікувати.");
      }
      prompt.value="";topic.value="";optionInputs.forEach(x=>x.value="");explanation.value="";imageUrl.value="";publish.checked=false;
      save.disabled=false;save.textContent="Зберегти запитання";
      if(typeof showToast==="function")showToast("Запитання збережено.");
      refreshList();
    });
    screen.append(form,importPanel,listPanel);
    await refreshList();
  };

  const openKrokDirection = async (direction) => {
    activeKrokDirection=direction;
    let screen=$("screen-krok-direction");
    if(!screen)screen=addScreen("screen-krok-direction","");
    screen.innerHTML="";
    show("screen-krok-direction");
    const header=make("header","ml-page-header");
    const title=make("div","");title.append(make("h1","",direction.title),make("p","",direction.description||direction.subtitle||"Окремий банк запитань"));
    const back=make("button","ml-chip","← Усі напрями");back.type="button";back.addEventListener("click",()=>show("screen-krok"));
    header.append(title,back);
    const tabs=make("div","ml-krok-tabs");
    const content=make("section","ml-panel");content.append(make("div","ml-chart-empty","Завантажую банк запитань…"));
    screen.append(header,tabs,content);
    const tabNames=[["all","Усі запитання"],["training","Тренування"],["exam","Імітація іспиту"],["attempts","Мої спроби"],["mistakes","Мої помилки"],["favorites","Обране"]];
    let selectedTab="all";
    const drawTab=(name)=>{
      selectedTab=name;
      tabs.innerHTML="";
      tabNames.forEach(([id,label])=>{
        const b=make("button","ml-krok-tab"+(selectedTab===id?" active":""));b.type="button";b.textContent=label;b.addEventListener("click",()=>drawTab(id));tabs.append(b);
      });
      loadTab();
    };
    const loadTab=async()=>{
      content.innerHTML="";
      const client=getKrokClient();
      if(!client){content.append(make("div","ml-chart-empty","Увійди через Telegram для роботи з КРОК."));return;}
      if(selectedTab==="all"||selectedTab==="training"||selectedTab==="exam"){
        const {data:questions,error}=await client.from("krok_questions").select("id,topic,difficulty").eq("direction_id",direction.id).eq("is_published",true);
        if(error){content.append(make("div","ml-chart-empty","Не вдалося завантажити банк запитань."));return;}
        const list=questions||[];
        const counts=new Map();list.forEach(q=>counts.set(q.topic||"Без теми",(counts.get(q.topic||"Без теми")||0)+1));
        content.append(make("h2","ml-section-title",selectedTab==="all"?"Банк запитань":selectedTab==="training"?"Режим тренування":"Імітація іспиту"));
        content.append(make("p","ml-note","Опубліковано запитань: "+list.length+". Правильні відповіді зберігаються окремо й не передаються в браузер до перевірки."));
        if(selectedTab==="all"){
          if(!list.length)content.append(make("div","ml-chart-empty","Банк поки порожній. Запитання з’являться після додавання та публікації викладачем або адміністратором."));
          else [...counts.entries()].sort((a,b)=>a[0].localeCompare(b[0],"uk")).forEach(([topic,n])=>content.append(make("div","ml-subject-row",topic+" · "+n+" запитань")));
          const controls=make("div","ml-actions-grid");
          controls.append(makeAction("🧠","Почати тренування","Без обмеження часу",()=>drawTab("training")),makeAction("⏱","Імітація іспиту","З таймером і підсумковим результатом",()=>drawTab("exam")));
          content.append(controls);
        } else {
          if(!list.length){content.append(make("div","ml-chart-empty","У цьому напрямі ще немає опублікованих запитань."));return;}
          const row=make("div","ml-krok-start-controls");
          const countLabel=make("label","ml-note","Кількість запитань");
          const count=make("select","ml-krok-select");count.id="ml-krok-count";
          [10,20,40,50,100,list.length].filter((v,i,a)=>v<=list.length&&a.indexOf(v)===i).sort((a,b)=>a-b).forEach(n=>{const opt=make("option","",String(n));opt.value=String(n);count.append(opt);});
          if(!count.options.length){const opt=make("option","",""+list.length);opt.value=String(list.length);count.append(opt);}
          row.append(countLabel,count);
          let reviewSelect=null;
          if(selectedTab==="training"){
            const reviewLabel=make("label","ml-note","Показувати правильну відповідь");
            reviewSelect=make("select","ml-krok-select");
            [["after_each","Після кожного запитання"],["after_finish","Після завершення тренування"]].forEach(([v,l])=>{const o=make("option","",l);o.value=v;reviewSelect.append(o);});
            row.append(reviewLabel,reviewSelect);
          }
          const startButton=make("button","ml-krok-primary",selectedTab==="training"?"Почати тренування":"Почати іспит");startButton.type="button";
          startButton.addEventListener("click",()=>startKrokAttempt(direction.id,selectedTab,Number(count.value),reviewSelect?reviewSelect.value:"after_finish"));
          content.append(row,startButton);
          if(selectedTab==="exam")content.append(make("p","ml-note","За замовчуванням на іспит відводиться 180 хвилин. Результат і розбір відповідей з’являться після завершення."));
        }
        return;
      }
      if(selectedTab==="attempts"){
        const {data:attempts,error}=await client.from("krok_attempts").select("id,mode,total_count,correct_count,score,elapsed_seconds,completed_at,status").eq("direction_id",direction.id).order("started_at",{ascending:false}).limit(30);
        if(error){content.append(make("div","ml-chart-empty","Не вдалося завантажити історію спроб."));return;}
        content.append(make("h2","ml-section-title","Мої спроби"));
        if(!attempts||!attempts.length)content.append(make("div","ml-chart-empty","Тут з’являться твої завершені тренування та іспити."));
        else attempts.forEach(a=>{
          const line=make("div","ml-subject-row");
          const title=make("strong","",a.mode==="exam"?"Імітація іспиту":"Тренування");
          const summary=make("span","",a.status==="in_progress"?"У процесі":String(a.score)+"% · "+a.correct_count+"/"+a.total_count);
          const action=make("button","ml-chip",a.status==="in_progress"?"Продовжити":"Розбір");action.type="button";
          action.addEventListener("click",async()=>{
            try{
              if(a.status==="in_progress")await resumeKrokAttempt(a.id);
              else{const data=await invokeKrok({action:"finish",attempt_id:a.id});renderKrokResult(data.result);}
            }catch(error){if(typeof showToast==="function")showToast(error.message);}
          });
          line.append(title,summary,action);content.append(line);
        });
        return;
      }
      if(selectedTab==="favorites"){
        content.append(make("h2","ml-section-title","Обране"));
        const {data:favs,error:favError}=await client.from("krok_favorites").select("question_id,created_at").order("created_at",{ascending:false}).limit(100);
        if(favError){content.append(make("div","ml-chart-empty","Не вдалося завантажити обране."));return;}
        const ids=(favs||[]).map(x=>x.question_id);
        if(!ids.length){content.append(make("div","ml-chart-empty","Тут будуть запитання, які ти збережеш з банку КРОК."));return;}
        const {data:qs}=await client.from("krok_questions").select("id,prompt,topic,options").in("id",ids);
        (qs||[]).forEach(q=>{
          const card=make("div","ml-krok-review");
          card.append(make("strong","",q.topic||"Запитання"),make("p","",q.prompt));
          const remove=make("button","ml-chip","★ Прибрати з обраного");remove.type="button";
          remove.addEventListener("click",async()=>{const {error}=await client.from("krok_favorites").delete().eq("question_id",q.id);if(!error)card.remove();});
          card.append(remove);content.append(card);
        });
        return;
      }
      if(selectedTab==="mistakes"){
        content.append(make("h2","ml-section-title","Мої помилки"));
        const {data:attempts,error:attemptError}=await client.from("krok_attempts").select("id").eq("direction_id",direction.id).neq("status","in_progress").order("started_at",{ascending:false}).limit(100);
        if(attemptError){content.append(make("div","ml-chart-empty","Не вдалося завантажити історію відповідей."));return;}
        const attemptIds=(attempts||[]).map(x=>x.id);
        if(!attemptIds.length){content.append(make("div","ml-chart-empty","Після перших спроб тут з’являться запитання для повторення."));return;}
        const {data:wrong,error:wrongError}=await client.from("krok_attempt_answers").select("question_id,selected_index,created_at").in("attempt_id",attemptIds).eq("is_correct",false).order("created_at",{ascending:false}).limit(100);
        if(wrongError){content.append(make("div","ml-chart-empty","Не вдалося завантажити помилки."));return;}
        const unique=[...new Set((wrong||[]).map(x=>x.question_id))];
        if(!unique.length){content.append(make("div","ml-chart-empty","Чудово! У завершених спробах поки немає помилок."));return;}
        const {data:qs}=await client.from("krok_questions").select("id,prompt,topic").in("id",unique);
        (qs||[]).forEach(q=>{const card=make("div","ml-krok-review bad");card.append(make("strong","",q.topic||"Потрібно повторити"),make("p","",q.prompt));content.append(card);});
        return;
      }
    };
    drawTab("all");
  };

  const resumeKrokAttempt = async (attemptId) => {
    const data=await invokeKrok({action:"resume",attempt_id:attemptId});
    activeKrokAttempt=data;activeKrokAnswers={};activeKrokIndex=0;
    (data.answers||[]).forEach(a=>{activeKrokAnswers[a.question_id]={selected_index:a.selected_index,feedback:a.feedback||null};});
    const firstOpen=data.questions.findIndex(q=>!activeKrokAnswers[q.id]||(data.mode==="exam"||data.answer_review==="after_finish"));
    activeKrokIndex=firstOpen>=0?firstOpen:Math.max(0,data.questions.length-1);
    if(activeKrokTimer){clearInterval(activeKrokTimer);activeKrokTimer=null;}
    renderKrokAttempt();
    if(data.time_limit_seconds>0)startKrokTimer();
  };

  const startKrokAttempt = async (directionId,mode,count,answerReview) => {
    try {
      const data=await invokeKrok({action:"start",direction_id:directionId,mode:mode==="exam"?"exam":"training",count,answer_review:answerReview});
      activeKrokAttempt=data;activeKrokIndex=0;activeKrokAnswers={};
      if(activeKrokTimer){clearInterval(activeKrokTimer);activeKrokTimer=null;}
      renderKrokAttempt();
      if(data.time_limit_seconds>0)startKrokTimer();
    } catch(error){if(typeof showToast==="function")showToast(error.message);else alert(error.message);}
  };

  const startKrokTimer = () => {
    if(activeKrokTimer)clearInterval(activeKrokTimer);
    const attempt=activeKrokAttempt;
    const expires=Date.parse(attempt.started_at)+attempt.time_limit_seconds*1000;
    const tick=()=>{
      const remaining=Math.max(0,Math.ceil((expires-Date.now())/1000));
      const timer=$("ml-krok-timer");
      if(timer)timer.textContent=String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0");
      if(remaining<=0){clearInterval(activeKrokTimer);activeKrokTimer=null;finishKrokAttempt();}
    };
    tick();activeKrokTimer=setInterval(tick,1000);
  };

  const renderKrokAttempt = () => {
    let screen=$("screen-krok-attempt");
    if(!screen)screen=addScreen("screen-krok-attempt","");
    screen.innerHTML="";
    show("screen-krok-attempt");
    const attempt=activeKrokAttempt,question=attempt.questions[activeKrokIndex];
    const top=make("div","ml-page-header");
    const heading=make("div","");heading.append(make("h1","",attempt.direction),make("p","",attempt.mode==="exam"?"Імітація іспиту":"Тренування"));
    const timer=make("span","ml-chip");timer.id="ml-krok-timer";if(attempt.time_limit_seconds>0)timer.textContent="180:00";else timer.textContent="Без таймера";
    top.append(heading,timer);
    const progress=make("div","ml-krok-progress");const fill=make("span","");fill.style.width=((activeKrokIndex+1)/attempt.total_count*100)+"%";progress.append(fill);
    const panel=make("section","ml-panel");
    panel.append(make("div","ml-krok-question-meta","Запитання "+(activeKrokIndex+1)+" із "+attempt.total_count+(question.topic?" · "+question.topic:"")));
    const prompt=make("h2","ml-krok-question",question.prompt);panel.append(prompt);
    const favorite=make("button","ml-chip","☆ Зберегти запитання");favorite.type="button";
    favorite.addEventListener("click",async()=>{
      const client=getKrokClient();if(!client)return;
      const {error}=await client.from("krok_favorites").insert({question_id:question.id});
      if(!error||error.code==="23505"){favorite.textContent="★ В обраному";favorite.disabled=true;}
      else if(typeof showToast==="function")showToast("Не вдалося зберегти запитання.");
    });
    panel.append(favorite);
    if(question.image_url){const img=document.createElement("img");img.src=question.image_url;img.alt="Зображення до запитання";img.className="ml-krok-image";panel.append(img);}
    const options=make("div","ml-krok-options");
    (question.options||[]).forEach((option,index)=>{
      const b=make("button","ml-krok-option");b.type="button";b.textContent=String.fromCharCode(65+index)+". "+option;
      if(activeKrokAnswers[question.id]?.selected_index===index)b.classList.add("selected");
      if(activeKrokAnswers[question.id]&&activeKrokAnswers[question.id].feedback){
        b.disabled=true;
        const fb=activeKrokAnswers[question.id].feedback;
        if(index===fb.correct_index)b.classList.add("correct");
        else if(index===activeKrokAnswers[question.id].selected_index&&!fb.is_correct)b.classList.add("incorrect");
      }
      b.addEventListener("click",()=>selectKrokAnswer(question,index));
      options.append(b);
    });
    panel.append(options);
    const saved=activeKrokAnswers[question.id];
    if(saved&&saved.feedback){
      const feedback=make("div","ml-krok-feedback "+(saved.feedback.is_correct?"good":"bad"));
      feedback.append(make("strong","",saved.feedback.is_correct?"Правильно!":"Не зовсім правильно"));
      if(saved.feedback.explanation)feedback.append(make("p","",saved.feedback.explanation));
      panel.append(feedback);
    }
    const controls=make("div","ml-krok-controls");
    const prev=make("button","ml-chip","← Назад");prev.type="button";prev.disabled=activeKrokIndex===0;prev.addEventListener("click",()=>{activeKrokIndex--;renderKrokAttempt();});
    const next=make("button","ml-krok-primary",activeKrokIndex===attempt.total_count-1?"Завершити":"Далі →");next.type="button";
    next.addEventListener("click",()=>{if(activeKrokIndex===attempt.total_count-1)finishKrokAttempt();else{activeKrokIndex++;renderKrokAttempt();}});
    controls.append(prev,next);
    panel.append(controls);
    screen.append(top,progress,panel);
  };

  const selectKrokAnswer = async (question,index) => {
    const attempt=activeKrokAttempt;
    try{
      const data=await invokeKrok({action:"answer",attempt_id:attempt.attempt_id,question_id:question.id,selected_index:index});
      activeKrokAnswers[question.id]={selected_index:index,feedback:data.feedback||null};
      renderKrokAttempt();
    }catch(error){if(typeof showToast==="function")showToast(error.message);else alert(error.message);}
  };

  const finishKrokAttempt = async () => {
    if(!activeKrokAttempt)return;
    try{
      if(activeKrokTimer){clearInterval(activeKrokTimer);activeKrokTimer=null;}
      const data=await invokeKrok({action:"finish",attempt_id:activeKrokAttempt.attempt_id});
      renderKrokResult(data.result);
    }catch(error){if(typeof showToast==="function")showToast(error.message);else alert(error.message);}
  };

  const renderKrokResult = (result) => {
    let screen=$("screen-krok-result");
    if(!screen)screen=addScreen("screen-krok-result","");
    screen.innerHTML="";show("screen-krok-result");
    const hero=make("section","ml-hero");
    hero.append(make("span","ml-eyebrow","РЕЗУЛЬТАТ КРОК"),make("h1","",result.score+"%"),make("p","",result.correct_count+" правильних із "+result.total_count+" · "+(result.status==="expired"?"Час вийшов": "Спробу завершено")));
    const actions=make("div","ml-actions-grid");
    actions.append(makeAction("↻","Ще одна спроба","Повернутися до цього напряму",()=>openKrokDirection(activeKrokDirection)),makeAction("⌂","Усі напрями","Вибрати інший КРОК",()=>show("screen-krok")));
    const review=make("section","ml-panel");review.append(make("h2","ml-section-title","Розбір відповідей"));
    (result.review||[]).forEach((item,index)=>{
      const row=make("div","ml-krok-review "+(item.is_correct?"good":"bad"));
      row.append(make("strong","",(index+1)+". "+(item.is_correct?"Правильно":"Помилка")),make("p","",item.prompt));
      row.append(make("p","ml-note","Твоя відповідь: "+(item.selected_index===null?"Не відповів":String.fromCharCode(65+item.selected_index))+" · Правильна: "+String.fromCharCode(65+item.correct_index)));
      if(item.explanation)row.append(make("p","ml-note",item.explanation));
      review.append(row);
    });
    screen.append(hero,actions,review);
    activeKrokAttempt=null;activeKrokAnswers={};
  };
  const renderStatistics = async () => {
    const screen=$("screen-statistics"); if(!screen)return;
    const items=history(), bySubject=new Map();
    items.forEach(item=>{
      const key=escText(item.subject||item.subjectLabel||item.subjectId||"Інший предмет");
      if(!bySubject.has(key))bySubject.set(key,{sum:0,count:0,best:0});
      const row=bySubject.get(key);row.sum+=Number(item.score)||0;row.count++;row.best=Math.max(row.best,Number(item.score)||0);
    });
    screen.innerHTML="";
    const header=make("header","ml-page-header");const copy=make("div","");
    copy.append(make("h1","","Статистика"),make("p","","Аналітика звичайного навчання. Статистика КРОК буде вестися окремо."));
    header.append(copy,make("span","ml-chip","Оновлюється з історії тестів"));
    const metrics=make("div","ml-metrics");
    metrics.append(makeMetric(items.length,"Спроб"),makeMetric(items.length?avg(items)+"%":"—","Середній бал"),makeMetric(items.length?best(items)+"%":"—","Особистий рекорд"));
    const graph=make("section","ml-panel");graph.append(make("h2","ml-section-title","Останні результати"),buildChart(items,false));
    const subjectPanel=make("section","ml-panel");subjectPanel.append(make("h2","ml-section-title","Результати за предметами"));
    if(!bySubject.size) subjectPanel.append(make("div","ml-chart-empty","Щойно завершиш тести, тут з’явиться розподіл результатів за предметами."));
    else [...bySubject.entries()].sort((a,b)=>(b[1].sum/b[1].count)-(a[1].sum/a[1].count)).forEach(([name,row])=>{
      const line=make("div","ml-subject-row");line.append(make("strong","",name),make("span","",Math.round(row.sum/row.count)+"% · "+row.count+" тест(ів)"));subjectPanel.append(line);
    });
    const krokPanel=make("section","ml-panel");krokPanel.append(make("h2","ml-section-title","Статистика КРОК"));
    const client=getKrokClient();
    let krokAttempts=[];
    if(client){
      const {data,error}=await client.from("krok_attempts").select("id,direction_id,mode,score,correct_count,total_count,completed_at,status").in("status",["completed","expired"]).order("completed_at",{ascending:false}).limit(200);
      if(!error)krokAttempts=data||[];
    }
    const krokAvg=krokAttempts.length?Math.round(krokAttempts.reduce((s,x)=>s+Number(x.score||0),0)/krokAttempts.length):0;
    const krokMetrics=make("div","ml-metrics");
    krokMetrics.append(makeMetric(krokAttempts.length,"Спроб КРОК"),makeMetric(krokAttempts.length?krokAvg+"%":"—","Середній результат"),makeMetric(krokAttempts.length?Math.max(...krokAttempts.map(x=>Number(x.score)||0))+"%":"—","Найкращий результат"));
    krokPanel.append(krokMetrics);
    if(krokAttempts.length){
      krokPanel.append(make("h3","ml-section-title","Динаміка результатів КРОК"),buildChart(krokAttempts,false));
      const labels={krok1:"КРОК 1",krok2:"КРОК 2",krok_m:"КРОК М",krok_v:"КРОК В"};
      const directionStats=make("div","");
      Object.entries(labels).forEach(([id,label])=>{
        const rows=krokAttempts.filter(x=>x.direction_id===id);
        const line=make("div","ml-subject-row");
        const mean=rows.length?Math.round(rows.reduce((s,x)=>s+Number(x.score||0),0)/rows.length):0;
        line.append(make("strong","",label),make("span","",rows.length?rows.length+" спроб · "+mean+"% середній":"Ще немає спроб"));
        directionStats.append(line);
      });
      krokPanel.append(make("h3","ml-section-title","За напрямами"),directionStats);
      const attemptIds=krokAttempts.map(x=>x.id);
      if(attemptIds.length){
        const {data:wrong}=await client.from("krok_attempt_answers").select("question_id").in("attempt_id",attemptIds).eq("is_correct",false).limit(500);
        const questionIds=[...new Set((wrong||[]).map(x=>x.question_id))];
        if(questionIds.length){
          const {data:weakQuestions}=await client.from("krok_questions").select("id,topic").in("id",questionIds);
          const topicCounts=new Map();
          (weakQuestions||[]).forEach(q=>{const topic=q.topic||"Без теми";topicCounts.set(topic,(topicCounts.get(topic)||0)+1);});
          const weakPanel=make("div","");
          [...topicCounts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).forEach(([topic,n])=>weakPanel.append(make("div","ml-subject-row",topic+" · "+n+" помилок")));
          if(topicCounts.size)krokPanel.append(make("h3","ml-section-title","Теми для повторення"),weakPanel);
        }
      }
    }else{
      krokPanel.append(make("div","ml-chart-empty","Після першого завершеного тренування або іспиту тут з’являться окремі графіки КРОК та результати за кожним напрямом."));
    }
    screen.append(header,metrics,graph,subjectPanel,krokPanel);
  };
  const renderAdminDashboard = async () => {
    const screen=$("screen-admin");if(!screen)return;
    const auth=window.medicalAuthState||{},roles=Array.isArray(auth.roles)?auth.roles:[];
    if(auth.status!=="authenticated"&&!(auth.isAdmin||roles.includes("admin")||roles.includes("moderator")))return;
    const intro=screen.querySelector(".admin-panel-intro");
    if(intro&&!$("ml-admin-overview")){
      const overview=make("section","ml-admin-overview");overview.id="ml-admin-overview";
      overview.append(make("span","ml-eyebrow","ПАНЕЛЬ КЕРУВАННЯ"),make("h1","","Адміністрування"),make("p","","Керуйте користувачами, навчальними матеріалами, тестами та системою КРОК."));
      const metrics=make("div","ml-metrics");
      [["—","Користувачів","profiles"],["—","Звичайних тестів","custom_tests"],["—","Запитань КРОК","krok_questions"],["—","Документів","library_documents"]].forEach(([v,l,t])=>{
        const card=make("div","ml-metric");card.append(make("strong","",v),make("span","",l));card.dataset.table=t;metrics.append(card);
      });
      overview.append(metrics);
      const chartPanel=make("section","ml-admin-chart-panel");
      chartPanel.id="ml-admin-chart-panel";
      chartPanel.append(make("h2","ml-section-title","Стан платформи"),make("p","ml-admin-chart-caption","Огляд основних ресурсів системи"));
      const chart=make("div","ml-admin-bars");
      [["Користувачі","profiles"],["Звичайні тести","custom_tests"],["Запитання КРОК","krok_questions"],["Матеріали","library_documents"]].forEach(([label,key])=>{
        const item=make("div","ml-admin-bar-row");item.dataset.metric=key;
        const top=make("div","ml-admin-bar-top");top.append(make("span","",label),make("strong","","—"));
        const track=make("div","ml-admin-bar-track");const fill=make("span","ml-admin-bar-fill");fill.style.width="0%";track.append(fill);
        item.append(top,track);chart.append(item);
      });
      chartPanel.append(chart);overview.append(chartPanel);
      intro.insertAdjacentElement("afterend",overview);
    }
    const cards=screen.querySelectorAll(".admin-panel-card");
    if(!screen.querySelector("#btn-admin-krok")){
      const krok=make("button","admin-panel-card");krok.id="btn-admin-krok";krok.type="button";
      krok.innerHTML='<span class="admin-panel-card-icon">✚</span><span class="admin-panel-card-copy"><strong>Банки КРОК</strong><small>Чотири напрями, запитання, імпорт і публікація</small></span><span class="admin-panel-card-arrow">›</span>';
      const teachers=make("button","admin-panel-card");teachers.id="btn-admin-teachers";teachers.type="button";
      teachers.innerHTML='<span class="admin-panel-card-icon">🎓</span><span class="admin-panel-card-copy"><strong>Викладачі та заявки</strong><small>Перегляд викладацького кабінету й заявок</small></span><span class="admin-panel-card-arrow">›</span>';
      const stats=make("button","admin-panel-card");stats.id="btn-admin-stats";stats.type="button";
      stats.innerHTML='<span class="admin-panel-card-icon">▥</span><span class="admin-panel-card-copy"><strong>Аналітика платформи</strong><small>Результати навчання та статистика КРОК</small></span><span class="admin-panel-card-arrow">›</span>';
      const first=cards.length?cards[cards.length-1]:intro;
      first.insertAdjacentElement("afterend",krok);krok.insertAdjacentElement("afterend",teachers);teachers.insertAdjacentElement("afterend",stats);
    }
    const client=getKrokClient();
    if(client&&$("ml-admin-overview")){
      const metrics=$("ml-admin-overview").querySelectorAll(".ml-metric");
      const names=["profiles","custom_tests","krok_questions","library_documents"];
      for(let i=0;i<names.length;i++){
        try{
          const {count,error}=await client.from(names[i]).select("id",{count:"exact",head:true});
          if(!error&&metrics[i]){
            const value=Number(count||0);metrics[i].querySelector("strong").textContent=value.toLocaleString("uk-UA");
            const bar=$("ml-admin-chart-panel")?.querySelector('[data-metric="'+names[i]+'"]');
            if(bar){bar.querySelector("strong").textContent=value.toLocaleString("uk-UA");bar.querySelector(".ml-admin-bar-fill").style.width=(value?Math.max(4,Math.round(value/Math.max(1,...Array.from(metrics).map(x=>Number(x.querySelector("strong").textContent.replace(/\\s/g,""))||0))*100)):0)+"%";}
          }
        }catch(_){}
      }
      const values=Array.from(metrics).map(metric=>Number(metric.querySelector("strong").textContent.replace(/\\s/g,""))||0);
      const maxValue=Math.max(1,...values);
      $("ml-admin-chart-panel")?.querySelectorAll(".ml-admin-bar-row").forEach(bar=>{
        const index=names.indexOf(bar.dataset.metric),value=values[index]||0;
        bar.querySelector(".ml-admin-bar-fill").style.width=(value?Math.max(4,Math.round(value/maxValue*100)):0)+"%";
      });
    }
  };

  const setupNavigation = () => {
    const nav=document.querySelector(".home-bottom-nav"); if(!nav)return;
    document.body.classList.add("ml-redesign-active");
    const items=[
      ["btn-nav-home","Головна","⌂","screen-dashboard"],
      ["btn-nav-learning","Навчання","▤","screen-learning"],
      ["btn-nav-krok","КРОК","✚","screen-krok"],
      ["btn-nav-stats","Статистика","▥","screen-statistics"],
      ["btn-nav-profile","Профіль","◉","screen-profile"]
    ];
    // Build one canonical navigation; legacy buttons must not remain visible beside it.
    nav.replaceChildren();
    items.forEach(([id,label,icon,target])=>{
      const button=make("button","home-nav-item");button.id=id;button.type="button";
      button.innerHTML=`<span aria-hidden="true">${icon}</span><small>${label}</small>`;
      button.dataset.mlTarget=target;button.setAttribute("aria-label",label);
      button.addEventListener("click",event=>{
        event.preventDefault();event.stopPropagation();
        if(target==="screen-profile"&&typeof openProfile==="function")openProfile();
        else show(target);
      });
      nav.append(button);
    });
  };
  const setupThemes = () => {
    const themes=[
      ["luxury","Premium Medical — золото","✦","theme-luxury"],
      ["light","Світла — стандартна","☀","theme-light"],
      ["dark","Темна","☾","theme-dark"],
      ["auto","Як на пристрої","◐","theme-auto"],
      ["angel","Ангельська","✧","theme-angel"],
      ["moon","Червоний місяць","☽","theme-moon"],
      ["king","Темний король","♛","theme-king"],
      ["fire","Вогняна душа","🔥","theme-fire"],
      ["pair","Червона пара","♥","theme-pair"]
    ];
    const grid=$("theme-grid");
    if(grid){
      grid.innerHTML="";
      themes.forEach(([value,label,icon,themeClass])=>{
        const button=make("button","theme-choice "+themeClass);button.type="button";button.dataset.themeChoice=value;
        const swatch=make("span","theme-swatch");
        const copy=make("span","theme-choice-copy",label+" ");
        copy.append(make("span","theme-choice-check","✓"));
        button.append(swatch,copy);grid.append(button);
      });
    }
    const sync=()=>{
      const current=document.documentElement.dataset.appTheme||"light";
      grid?.querySelectorAll("[data-theme-choice]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.themeChoice===current)));
    };
    const applySystem=()=>{
      if(document.documentElement.dataset.appTheme==="auto"){
        const dark=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;
        document.documentElement.dataset.systemTheme=dark?"dark":"light";
      }
      sync();
    };
    const oldApply=window.applyAppTheme;
    if(typeof oldApply==="function"){
      window.applyAppTheme=function(theme,notify=false){oldApply(theme,notify);applySystem();};
      const current=(()=>{try{return localStorage.getItem("medical_tests_app_theme_v2")||"light";}catch(_){return"light";}})();
      window.applyAppTheme(current);
    }
    if(window.matchMedia){
      const media=window.matchMedia("(prefers-color-scheme: dark)");
      if(media.addEventListener)media.addEventListener("change",applySystem);else if(media.addListener)media.addListener(applySystem);
    }
    sync();
  };

  const enhanceTeacherWorkspace = () => {
    const screen=$("screen-teacher"), dashboard=$("teacher-dashboard"), host=dashboard?.querySelector(".teacher-screen")||dashboard;
    if(!screen||!dashboard||!host)return;
    let workspace=host.querySelector(".ml-teacher-workspace");
    const sections={
      import:$("teacher-import-word")?.closest(".teacher-section"),
      create:$("teacher-test-title")?.closest(".teacher-section"),
      bank:$("teacher-bank-section"),
      tests:$("teacher-tests-section"),
      results:$("teacher-results-page")
    };
    if(!workspace){
      workspace=make("div","ml-teacher-workspace");
      workspace.innerHTML=`
        <header class="ml-teacher-hero">
          <div class="ml-teacher-hero-copy"><span class="ml-teacher-eyebrow">MEDICAL LEARNING • TEACHER SPACE</span><h1>Кабінет викладача</h1><p>Усе для створення навчання, керування тестами та аналізу результатів — в одному робочому просторі.</p><div class="ml-teacher-hero-actions"><button type="button" data-teacher-view="create">＋ Створити тест</button><button type="button" data-teacher-view="tests">Мої тести <span>→</span></button></div></div>
          <div class="ml-teacher-hero-art" aria-hidden="true"><span>✚</span><i>🎓</i></div>
        </header>
        <div class="ml-teacher-layout">
          <aside class="ml-teacher-sidebar">
            <div class="ml-teacher-sidebar-label">РОБОЧИЙ ПРОСТІР</div>
            <button type="button" class="active" data-teacher-view="overview"><span>⌂</span> Огляд</button>
            <button type="button" data-teacher-view="tests"><span>▤</span> Мої тести</button>
            <button type="button" data-teacher-view="create"><span>＋</span> Створити тест</button>
            <button type="button" data-teacher-view="bank"><span>▦</span> Банк запитань</button>
            <button type="button" data-teacher-view="krok"><span>✚</span> Банк КРОК</button>
            <button type="button" data-teacher-view="import"><span>⇧</span> Імпорт запитань</button>
            <div class="ml-teacher-sidebar-label ml-teacher-sidebar-spacer">АНАЛІТИКА ТА МАТЕРІАЛИ</div>
            <button type="button" data-teacher-view="results"><span>◫</span> Результати студентів</button>
            <button type="button" data-teacher-view="library"><span>▧</span> Бібліотека</button>
            <button type="button" data-teacher-view="stats"><span>▥</span> Статистика</button>
            <div class="ml-teacher-sidebar-foot"><span>✦</span><div><b>Ваш простір навчання</b><small>Створюйте. Навчайте. Аналізуйте.</small></div></div>
          </aside>
          <main class="ml-teacher-main">
            <div class="ml-teacher-main-heading"><div><span class="ml-teacher-eyebrow">ПАНЕЛЬ КЕРУВАННЯ</span><h2 data-teacher-title>Огляд</h2><p data-teacher-subtitle>Вітаємо у вашому робочому просторі.</p></div><span class="ml-teacher-live"><i></i> Робочий простір</span></div>
            <section class="ml-teacher-overview" data-teacher-overview>
              <div class="ml-teacher-welcome"><div><h3>Плануйте навчання ефективніше</h3><p>Почніть зі створення тесту або відкрийте банк запитань, щоб зібрати власний навчальний матеріал.</p></div><span aria-hidden="true">📚</span></div>
              <div class="ml-teacher-metrics">
                <article><span class="ml-teacher-metric-icon">▤</span><div><small>Мої тести</small><strong data-teacher-count="tests">—</strong><em>У вашому кабінеті</em></div></article>
                <article><span class="ml-teacher-metric-icon">▦</span><div><small>Банк запитань</small><strong data-teacher-count="questions">—</strong><em>Ваші матеріали</em></div></article>
                <article><span class="ml-teacher-metric-icon">◫</span><div><small>Результати</small><strong>Доступні</strong><em>За кожним тестом</em></div></article>
              </div>
              <div class="ml-teacher-section-title"><div><h3>Швидкий доступ</h3><p>Найважливіші інструменти викладача</p></div></div>
              <div class="ml-teacher-grid">
                <button type="button" data-teacher-view="create"><span class="ml-teacher-tile-icon">＋</span><strong>Створити тест</strong><small>Конструктор тестів із власними запитаннями</small><b>Перейти до створення <span>→</span></b></button>
                <button type="button" data-teacher-view="tests"><span class="ml-teacher-tile-icon">▤</span><strong>Мої тести</strong><small>Редагування, публікація та керування</small><b>Відкрити тести <span>→</span></b></button>
                <button type="button" data-teacher-view="bank"><span class="ml-teacher-tile-icon">▦</span><strong>Банк запитань</strong><small>Зберігайте питання для повторного використання</small><b>Відкрити банк <span>→</span></b></button>
                <button type="button" data-teacher-view="import"><span class="ml-teacher-tile-icon">⇧</span><strong>Імпорт запитань</strong><small>Перенесення матеріалів із Word та Excel</small><b>Завантажити файл <span>→</span></b></button>
                <button type="button" data-teacher-view="krok"><span class="ml-teacher-tile-icon">✚</span><strong>Банк КРОК</strong><small>Екзаменаційні питання за напрямами</small><b>Керувати КРОК <span>→</span></b></button>
                <button type="button" data-teacher-view="results"><span class="ml-teacher-tile-icon">◫</span><strong>Результати студентів</strong><small>Перегляд відповідей та успішності</small><b>Переглянути <span>→</span></b></button>
                <button type="button" data-teacher-view="library"><span class="ml-teacher-tile-icon">▧</span><strong>Бібліотека</strong><small>Навчальні матеріали та документи</small><b>Відкрити <span>→</span></b></button>
                <button type="button" data-teacher-view="stats"><span class="ml-teacher-tile-icon">▥</span><strong>Статистика</strong><small>Прогрес і результати навчання</small><b>Переглянути <span>→</span></b></button>
              </div>
            </section>
            <div class="ml-teacher-active-panel" data-teacher-active hidden><div class="ml-teacher-panel-toolbar"><button type="button" data-teacher-view="overview">← До огляду</button><span data-teacher-panel-hint></span></div><div data-teacher-section-slot></div></div>
          </main>
        </div>`;
      host.prepend(workspace);
    }
    const overview=workspace.querySelector("[data-teacher-overview]");
    const active=workspace.querySelector("[data-teacher-active]");
    const slot=workspace.querySelector("[data-teacher-section-slot]");
    const title=workspace.querySelector("[data-teacher-title]");
    const subtitle=workspace.querySelector("[data-teacher-subtitle]");
    const labels={
      overview:["Огляд","Вітаємо у вашому робочому просторі."],
      tests:["Мої тести","Керуйте створеними тестами та їх публікацією."],
      create:["Створення тесту","Створіть тест вручну або сформуйте його з банку."],
      bank:["Банк запитань","Ваші запитання, теми та складність."],
      import:["Імпорт запитань","Завантажте навчальні матеріали та перевірте їх перед збереженням."],
      results:["Результати студентів","Оберіть тест у розділі «Мої тести», щоб переглянути результати."],
      krok:["Банк КРОК","Керування екзаменаційними питаннями."],
      library:["Бібліотека","Навчальні матеріали та документи."],
      stats:["Статистика","Показники та динаміка навчання."]
    };
    const showHome=()=>{
      Object.values(sections).forEach(el=>{if(el&&el.parentElement===slot)el.hidden=true;});
      slot.replaceChildren();active.hidden=true;overview.hidden=false;
      workspace.querySelectorAll("[data-teacher-view]").forEach(b=>b.classList.toggle("active",b.dataset.teacherView==="overview"));
      title.textContent=labels.overview[0];subtitle.textContent=labels.overview[1];
      const testRows=$("teacher-tests-list")?.querySelectorAll(".teacher-test-card").length;
      const bankRows=$("teacher-bank-list")?.querySelectorAll(".teacher-bank-item").length;
      const tc=workspace.querySelector('[data-teacher-count="tests"]'),qc=workspace.querySelector('[data-teacher-count="questions"]');
      if(tc&&Number.isFinite(testRows))tc.textContent=String(testRows);
      if(qc&&Number.isFinite(bankRows))qc.textContent=String(bankRows);
    };
    const open=(key)=>{
      if(key==="overview"){showHome();return;}
      if(key==="krok"){show("screen-krok");return;}
      if(key==="stats"){show("screen-statistics");return;}
      if(key==="library"){show("screen-learning");return;}
      if(key==="results"){
        key="tests";
        const hint=workspace.querySelector("[data-teacher-panel-hint]");
        if(hint)hint.textContent="Відкрийте «Результати» біля потрібного тесту.";
      }
      const el=sections[key];if(!el)return;
      if(el.parentElement!==slot)slot.append(el);
      Object.values(sections).forEach(item=>{if(item&&item!==el&&item.parentElement===slot)item.hidden=true;});
      el.hidden=false;overview.hidden=true;active.hidden=false;
      title.textContent=labels[key][0];subtitle.textContent=labels[key][1];
      workspace.querySelectorAll("[data-teacher-view]").forEach(b=>b.classList.toggle("active",b.dataset.teacherView===key));
      el.scrollIntoView({behavior:"smooth",block:"start"});
      if(key==="tests")el.querySelector("#teacher-tests-list")?.scrollIntoView({block:"nearest"});
      if(key==="bank")$("teacher-bank-load")?.click();
    };
    if(!workspace.dataset.bound){
      workspace.addEventListener("click",event=>{
        const button=event.target.closest("[data-teacher-view]");if(button){event.preventDefault();open(button.dataset.teacherView);}
      });
      workspace.dataset.bound="1";
    }
    showHome();
  };

  const init = () => {
    const shell=document.querySelector(".app-shell")||document.body;
    addScreen("screen-dashboard","");
    addScreen("screen-learning","");
    addScreen("screen-krok","");
    addScreen("screen-statistics","");
    setupNavigation();setupThemes();
    const attachTeacherEnhancer=()=>{
      const originalTeacherOpen=window.medicalOpenTeacherScreen;
      if(typeof originalTeacherOpen==="function"&&!originalTeacherOpen.__mlEnhanced){
        const wrapped=function(){const result=originalTeacherOpen.apply(this,arguments);[80,220,500].forEach(ms=>setTimeout(enhanceTeacherWorkspace,ms));return result;};
        wrapped.__mlEnhanced=true;window.medicalOpenTeacherScreen=wrapped;
      }
    };
    attachTeacherEnhancer();
    const teacherObserver=new MutationObserver(()=>{attachTeacherEnhancer();if(document.body.dataset.currentScreen==="screen-teacher"&&!document.querySelector("#teacher-dashboard .ml-teacher-workspace"))enhanceTeacherWorkspace();});
    teacherObserver.observe(document.body,{childList:true,subtree:true});
    document.addEventListener("click",event=>{
      const trigger=event.target.closest('button,a,[role="button"]');
      if(trigger&&/кабінет викладача|кабинет преподавателя|кабінет викладач|teacher/i.test((trigger.innerText||trigger.getAttribute("aria-label")||"").trim())){
        [100,300,650].forEach(ms=>setTimeout(enhanceTeacherWorkspace,ms));
      }
    });
    document.addEventListener("click",event=>{
      if(event.target.closest("#btn-open-admin-panel"))setTimeout(renderAdminDashboard,80);
      if(event.target.closest("#btn-admin-krok"))renderKrokManager();
      if(event.target.closest("#btn-admin-stats"))show("screen-statistics");
      if(event.target.closest("#btn-admin-teachers")&&typeof window.medicalOpenTeacherScreen==="function"){window.medicalOpenTeacherScreen();setTimeout(enhanceTeacherWorkspace,120);}
    });
    renderDashboard();renderLearning();renderKrok();renderStatistics();
    const current=document.body.dataset.currentScreen;
    const hasSharedTest=new URLSearchParams(location.search).has("test")||new URLSearchParams(location.search).has("share");
    try { if(current==="screen-home"&&!hasSharedTest&&localStorage.getItem("medical_registration_completed_v1")==="1")show("screen-dashboard"); } catch (_) {}
    window.addEventListener("medical-auth-ready",()=>{renderDashboard();renderStatistics();renderKrok();});
    window.addEventListener("medical-auth-state-updated",()=>{renderDashboard();renderStatistics();renderKrok();});
    const originalToast=window.showToast;
    if(typeof originalToast==="function")window.addEventListener("focus",()=>{renderDashboard();renderStatistics();});
    document.addEventListener("click",event=>{
      const button=event.target.closest("#btn-start-test,#btn-resume-test");
      if(button)setTimeout(()=>{renderDashboard();renderStatistics();},500);
    });
    window.addEventListener("storage",()=>{renderDashboard();renderStatistics();});
    const profileButton=$("btn-nav-profile");if(profileButton)profileButton.addEventListener("click",()=>profileButton.classList.add("active"));
    // The legacy test menu remains available through the Learning hub; all existing quiz flows stay intact.
  };
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
