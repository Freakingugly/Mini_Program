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
    if (typeof switchScreen==="function") switchScreen(id);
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
      makeAction("📚","Бібліотека","Спільні й особисті навчальні матеріали",()=>{if(typeof openLibrary==="function")openLibrary();else show("screen-library");}),
      makeAction("☆","Обрані запитання","Збережені питання для повторення",()=>{if(typeof renderFavorites==="function")renderFavorites();show("screen-favorites");}),
      makeAction("⌕","Пошук запитань","Знайди питання за предметом і темою",()=>{show("screen-question-search");if(typeof renderQuestionSearch==="function")renderQuestionSearch();})
    );
    screen.append(header,grid);
  };
  const renderKrok = () => {
    const screen=$("screen-krok"); if(!screen)return;
    screen.innerHTML="";
    const header=make("section","ml-hero");
    header.append(make("span","ml-eyebrow","ОКРЕМИЙ ЕКЗАМЕНАЦІЙНИЙ МОДУЛЬ"),make("h1","","Підготовка до КРОК"),make("p","","Чотири окремі банки запитань. Усі напрями доступні для перегляду кожному користувачу."));
    const grid=make("div","ml-actions-grid ml-direction-grid");
    const directions=[
      ["Ⅰ","Крок 1","Підготовка майбутніх лікарів."],
      ["Ⅱ","Крок 2","Підготовка майбутніх лікарів."],
      ["М","Крок М","Медсестринство, фельдшерство та акушерство."],
      ["В","Крок В","Бакалаврські напрями: фізична терапія, реабілітація, лабораторна діагностика та інші."]
    ];
    directions.forEach(([symbol,title,description])=>{
      const card=make("article","ml-direction-card");
      const top=make("div","ml-direction-top");top.append(make("span","ml-direction-symbol",symbol),make("span","ml-status","Окремий банк"));
      card.append(top,make("strong","",title),make("p","",description),make("span","ml-note","Наповнення банку — наступний етап"));
      grid.append(card);
    });
    const note=make("p","ml-note","Банки КРОК ще не підключені до бази. Не показуємо вигадані тести або результати: спочатку створимо структуру, імпорт і перевірку запитань.");
    screen.append(header,grid,note);
  };
  const renderStatistics = () => {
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
    const krokPanel=make("section","ml-panel");krokPanel.append(make("h2","ml-section-title","Статистика КРОК"),make("p","ml-note","Буде окремою від звичайного навчання: спроби, відсоток правильних відповідей, складні теми та динаміка для кожного з чотирьох напрямів."));
    screen.append(header,metrics,graph,subjectPanel,krokPanel);
  };
  const setupNavigation = () => {
    const nav=document.querySelector(".home-bottom-nav"); if(!nav)return;
    const existing=[
      ["btn-nav-home","Головна","⌂","screen-dashboard"],
      ["btn-open-library","Навчання","▤","screen-learning"],
      ["btn-nav-krok","КРОК","✚","screen-krok"],
      ["btn-nav-stats","Статистика","▥","screen-statistics"],
      ["btn-nav-profile","Профіль","◉","screen-profile"]
    ];
    const favorites=$("btn-nav-favorites");if(favorites)favorites.hidden=true;
    const teacher=$("btn-nav-teacher");if(teacher)teacher.hidden=true;
    existing.forEach(([id,label,icon,target])=>{
      let button=$(id);
      if(!button){button=make("button","home-nav-item");button.id=id;button.type="button";nav.append(button);}
      button.innerHTML=`<span aria-hidden="true">${icon}</span><small>${label}</small>`;
      button.dataset.mlTarget=target;button.setAttribute("aria-label",label);
    });
    nav.addEventListener("click",event=>{
      const button=event.target.closest("button[data-ml-target]");if(!button)return;
      event.preventDefault();event.stopImmediatePropagation();
      const target=button.dataset.mlTarget;
      if(target==="screen-profile"){document.querySelectorAll(".home-nav-item").forEach(b=>b.classList.toggle("active",b.dataset.mlTarget===target));if(typeof openProfile==="function")openProfile();else show(target);}
      else show(target);
    },true);
  };
  const setupThemes = () => {
    try { if(Array.isArray(APP_THEMES)){if(!APP_THEMES.includes("dark"))APP_THEMES.push("dark");if(!APP_THEMES.includes("auto"))APP_THEMES.push("auto");} } catch(_){}
    const grid=$("theme-grid");if(grid){
      grid.innerHTML="";
      [["light","Світла","☀"],["dark","Темна","☾"],["auto","Як на пристрої","◐"]].forEach(([value,label,icon])=>{
        const button=make("button","theme-choice");button.type="button";button.dataset.themeChoice=value;button.setAttribute("aria-pressed","false");
        button.append(make("span","",icon),make("strong","",label));grid.append(button);
      });
    }
    const applySystem=()=>{
      const mode=document.documentElement.dataset.appTheme;
      if(mode==="auto"){
        const dark=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;
        document.documentElement.dataset.systemTheme=dark?"dark":"light";
      }
    };
    if(window.matchMedia){
      const media=window.matchMedia("(prefers-color-scheme: dark)");
      if(media.addEventListener)media.addEventListener("change",applySystem);else if(media.addListener)media.addListener(applySystem);
    }
    const oldApply=window.applyAppTheme;
    if(typeof oldApply==="function"){
      window.applyAppTheme=function(theme,notify=false){oldApply(theme,notify);applySystem();};
      const current=(()=>{try{return localStorage.getItem("medical_tests_app_theme_v2")||"light";}catch(_){return"light";}})();
      window.applyAppTheme(current);
    }
  };
  const init = () => {
    const shell=document.querySelector(".app-shell")||document.body;
    addScreen("screen-dashboard","");
    addScreen("screen-learning","");
    addScreen("screen-krok","");
    addScreen("screen-statistics","");
    setupNavigation();setupThemes();
    renderDashboard();renderLearning();renderKrok();renderStatistics();
    const current=document.body.dataset.currentScreen;
    const hasSharedTest=new URLSearchParams(location.search).has("test")||new URLSearchParams(location.search).has("share");
    try { if(current==="screen-home"&&!hasSharedTest&&localStorage.getItem("medical_registration_completed_v1")==="1")show("screen-dashboard"); } catch (_) {}
    window.addEventListener("medical-auth-ready",()=>{renderDashboard();renderStatistics();});
    window.addEventListener("medical-auth-state-updated",()=>{renderDashboard();renderStatistics();});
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
