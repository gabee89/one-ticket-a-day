
(function(root){
 "use strict";
 const validDate=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>="1900-01-01"&&Number.isFinite(Date.parse(value+"T12:00:00Z"))&&new Date(value+"T12:00:00Z").toISOString().slice(0,10)===value;
 const validEntry=e=>e&&Array.isArray(e.nums)&&e.nums.length===6&&e.nums.every((n,i)=>Number.isInteger(n)&&n>=1&&n<=45&&(i===0||n>e.nums[i-1]))&&(e.score===null||Number.isFinite(e.score)&&e.score>=1.3);
 const safeId=value=>typeof value==="string"&&value.length>0&&value.length<=200;
 function parseBackup(text){
  const payload=JSON.parse(text);
  if(!payload||payload.format!=="one-ticket-backup"||payload.version!==1||!payload.archive)throw Error("오늘도 한 장에서 만든 백업 파일을 선택해주세요.");
  const a=payload.archive;
  if(!Array.isArray(a.batches)||!Array.isArray(a.legacy)||!Array.isArray(a.stamps)||a.batches.length>10000||a.legacy.length>50||a.stamps.length>10000)throw Error("백업 기록 형식이나 개수가 올바르지 않아요.");
  const entry=e=>{if(!validEntry(e))throw Error("백업에 올바르지 않은 번호가 있어요.");return {nums:[...e.nums],score:e.score,starred:e.starred===true};};
  const batches=a.batches.map(b=>{
   if(!b||!safeId(b.id)||typeof b.at!=="string"||!Number.isFinite(Date.parse(b.at))||!Array.isArray(b.entries)||b.entries.length<1||b.entries.length>5)throw Error("백업 티켓 형식이 올바르지 않아요.");
   return {id:b.id,at:b.at,entries:b.entries.map(entry),mode:["selected","weighted","random"].includes(b.mode)?b.mode:b.entries[0].score===null?"random":"weighted"};
  });
  const stamps=a.stamps.map(s=>{
   if(!s||!safeId(s.id)||!validDate(s.date)||(s.batchId!==null&&!safeId(s.batchId)))throw Error("백업 구매일 형식이 올바르지 않아요.");
   return {id:s.id,date:s.date,batchId:s.batchId};
  });
  return {batches,legacy:a.legacy.map(entry),stamps};
 }
 function mergeArchives(current,incoming){
  const batches=new Map(current.batches.map(b=>[b.id,b]));
  for(const b of incoming.batches){if(!batches.has(b.id))batches.set(b.id,b);else{const local=batches.get(b.id);batches.set(b.id,{...local,entries:local.entries.map((e,i)=>({...e,starred:e.starred===true||b.entries[i]?.nums.join(",")===e.nums.join(",")&&b.entries[i]?.starred===true}))});}}
  const legacy=new Map([...current.legacy,...incoming.legacy].map(e=>[e.nums.join(","),e]));
  const stamps=new Map();
  for(const s of [...current.stamps,...incoming.stamps]){const key=s.batchId?"batch:"+s.batchId:"date:"+s.date;if(!stamps.has(key))stamps.set(key,s);}
  return {batches:[...batches.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)),legacy:[...legacy.values()].slice(0,50),stamps:[...stamps.values()]};
 }
 root.OneTicketData=Object.freeze({parseBackup,mergeArchives});
})(globalThis);

(function(){
 "use strict";
 const get=id=>document.getElementById(id),dialog=get("app-tools-dialog"),status=get("app-storage-status"),install=get("app-install"),update=get("app-update");
 let promptEvent=null,registration=null;
 const standalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
 function syncInstall(){
  install.hidden=!promptEvent||standalone();
  get("app-install-help").textContent=standalone()?"앱으로 실행 중이에요. 바탕화면·홈 화면 아이콘으로 다시 열 수 있어요.":/iphone|ipad|ipod/i.test(navigator.userAgent)?"Safari에서 공유 버튼을 누른 다음 ‘홈 화면에 추가’를 선택하세요. 다른 브라우저라면 먼저 Safari에서 이 주소를 열어주세요.":"앱 설치 버튼이 보이면 눌러주세요. 보이지 않으면 Chrome·Edge의 메뉴에서 ‘앱 설치’ 또는 ‘홈 화면에 추가’를 찾아주세요.";
  if(location.protocol==="file:")get("app-install-help").textContent="이 파일은 기록 백업용으로 사용할 수 있어요. 앱 설치는 배포된 HTTPS 주소를 Chrome·Edge·Safari에서 열어 진행해주세요.";
 }
 get("open-app-tools").addEventListener("click",()=>{syncInstall();dialog.showModal();});
 get("close-app-tools").addEventListener("click",()=>dialog.close());
 window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();promptEvent=event;syncInstall();get("open-app-tools").textContent="앱 설치·관리";});
 window.addEventListener("appinstalled",()=>{promptEvent=null;syncInstall();});
 install.addEventListener("click",async()=>{if(!promptEvent)return;const pending=promptEvent;promptEvent=null;install.hidden=true;await pending.prompt();await pending.userChoice;syncInstall();});
 function showUpdate(){if(registration?.waiting){update.hidden=false;status.textContent="새 버전이 준비됐어요. 업데이트를 눌러 적용할 수 있어요. 저장한 기록은 유지돼요.";}}
 let refreshing=false,requestedUpdate=false;
 update.addEventListener("click",()=>{if(!registration?.waiting)return;requestedUpdate=true;update.disabled=true;registration.waiting.postMessage({type:"SKIP_WAITING"});});
 if("serviceWorker" in navigator){
  navigator.serviceWorker.addEventListener("controllerchange",()=>{if(requestedUpdate&&!refreshing){refreshing=true;location.reload();}});
 }
 async function initOffline(){
  if(location.protocol==="file:"){status.textContent="기록은 이 브라우저에 저장됩니다. 아래에서 기존 기록을 백업해 새 앱으로 옮길 수 있어요.";return;}
  if(!("serviceWorker" in navigator)||!window.isSecureContext){status.textContent="이 환경에서는 오프라인 설치를 지원하지 않아요. HTTPS 주소에서 지원 브라우저로 열어주세요.";return;}
  status.textContent="처음 실행에 필요한 이미지·효과음을 저장하는 중이에요.";
  try{
   registration=await navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"});
   showUpdate();
   registration.addEventListener("updatefound",()=>{
    const worker=registration.installing;
    worker?.addEventListener("statechange",()=>{
     if(worker.state==="installed"){if(navigator.serviceWorker.controller)showUpdate();else status.textContent="오프라인 준비가 완료됐어요. 인터넷 없이도 앱을 실행할 수 있어요.";}
     if(worker.state==="redundant"&&!navigator.serviceWorker.controller)status.textContent="오프라인 저장을 마치지 못했어요. 인터넷 연결을 확인한 뒤 앱을 다시 열어주세요.";
    });
   });
   if(registration.active&&!registration.waiting)status.textContent="오프라인 준비가 완료됐어요. 구매일과 번호는 이 기기에 저장됩니다.";
   navigator.serviceWorker.ready.then(()=>{if(!registration.waiting)status.textContent="오프라인 준비가 완료됐어요. 구매일과 번호는 이 기기에 저장됩니다.";}).catch(()=>{});
  }catch{status.textContent="오프라인 준비를 마치지 못했어요. 인터넷 연결을 확인한 뒤 앱을 다시 열어주세요. 기록은 이 기기에 저장돼요.";}
 }
 get("backup-export").addEventListener("click",()=>{
  try{
   const data={format:"one-ticket-backup",version:1,createdAt:new Date().toISOString(),archive:readArchive()};
   const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
   a.href=url;a.download="오늘도한장-기록-"+new Date().toISOString().slice(0,10)+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   get("backup-status").textContent="기록 백업 파일을 내려받았어요. 다른 기기의 ‘기록 가져오기’에서 선택하면 돼요.";
  }catch{get("backup-status").textContent="백업 파일을 만들지 못했어요. 브라우저의 파일 다운로드 설정을 확인해주세요.";}
 });
 get("backup-import").addEventListener("click",()=>get("backup-file").click());
 get("backup-file").addEventListener("change",async event=>{
  const file=event.target.files?.[0];if(!file)return;
  const button=get("backup-import");button.disabled=true;
  try{
   if(file.size>5*1024*1024)throw Error("5MB 이하의 기록 백업 파일을 선택해주세요.");
   const incoming=OneTicketData.parseBackup(await file.text());
   await changeArchive(state=>{const merged=OneTicketData.mergeArchives(state,incoming);state.batches=merged.batches;state.legacy=merged.legacy;state.stamps=merged.stamps;});
   syncArchive();
   get("backup-status").textContent=storageMessage?"기록을 가져왔지만 이 창에서만 유지돼요. 브라우저 저장 공간 설정을 확인해주세요.":"기존 기록과 합쳐 가져왔어요. 같은 티켓과 구매일은 중복으로 넣지 않아요.";
  }catch(error){get("backup-status").textContent=error instanceof SyntaxError?"올바른 JSON 백업 파일이 아니에요.":error.message||"기록을 가져오지 못했어요.";}
  finally{button.disabled=false;event.target.value="";}
 });
 syncInstall();initOffline();
})();

