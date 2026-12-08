const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname,'..'),dist=path.join(root,'dist');
const PREFIX='one-ticket-pwa-'+encodeURIComponent('/one-ticket-a-day/')+'-',OLD=PREFIX+'previous';
const text=name=>fs.readFileSync(path.join(dist,name),'utf8');
async function check(){
 const manifest=JSON.parse(text('app.webmanifest'));
 assert.equal(manifest.name,'오늘도 한 장');assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'./');
 for(const icon of manifest.icons){const png=fs.readFileSync(path.join(dist,icon.src));assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes);}
 assert(manifest.icons.some(icon=>icon.purpose==='maskable'));
 const html=text('index.html');assert(html.includes('rel="manifest"'));assert(html.includes('viewport-fit=cover'));assert(html.includes('id="open-app-tools"'));assert(html.includes('id="backup-import"'));
 for(const match of html.matchAll(/(?:src|href)="(\.\/[^"#]+)"/g))assert(fs.existsSync(path.join(dist,match[1])),'Missing reference '+match[1]);
 for(const match of text('styles.css').matchAll(/url\(["']?(\.\/[^"')]+)["']?\)/g))assert(fs.existsSync(path.join(dist,match[1])),'Missing CSS asset '+match[1]);
 for(const name of ['app.js','pwa.js','sw.js'])new vm.Script(text(name),{filename:name});
 const pwa=text('pwa.js'),end=pwa.indexOf('})(globalThis);');assert(end>0);
 const helperContext=vm.createContext({});vm.runInContext(pwa.slice(0,end+'})(globalThis);'.length),helperContext);
 const helper=helperContext.OneTicketData;
 const batch={id:'b1',at:'2026-12-08T11:00:00Z',mode:'selected',entries:[{nums:[1,2,3,4,5,6],score:null,starred:true}]};
 const archive={batches:[batch],legacy:[],stamps:[{id:'s1',date:'2026-12-08',batchId:'b1'}]};
 const backup=JSON.stringify({format:'one-ticket-backup',version:1,archive});
 const parsed=helper.parseBackup(backup),existing={batches:[{...batch,entries:[{...batch.entries[0],starred:false}]}],legacy:[],stamps:[]};
 const merged=helper.mergeArchives(existing,parsed);assert.equal(merged.batches.length,1);assert.equal(merged.batches[0].entries[0].starred,true);assert.equal(existing.batches[0].entries[0].starred,false);assert.equal(merged.stamps.length,1);
 assert.equal(helper.mergeArchives(merged,parsed).stamps.length,1,'Restore is idempotent');
 for(const broken of [null,{...archive,batches:[{...batch,entries:[{nums:[1,1,2,3,4,5],score:null}]}]},{...archive,stamps:[{id:'bad',date:'2026-02-30',batchId:null}]}])assert.throws(()=>helper.parseBackup(JSON.stringify({format:'one-ticket-backup',version:1,archive:broken})));
 assert.throws(()=>helper.parseBackup('{not json}'));
 function worker({fail=false}={}){
  const listeners={},stores=new Map([[OLD,new Map()],['another-app-cache',new Map()],['one-ticket-pwa-'+encodeURIComponent('/another-project/')+'-cache',new Map()]]),network={offline:false,fail};let skipped=0,claimed=0;
  const caches={async open(name){if(!stores.has(name))stores.set(name,new Map());const store=stores.get(name);return {async put(key,response){store.set(String(key),response.clone());},async match(key){return store.get(String(key))?.clone();}};},async keys(){return [...stores.keys()];},async delete(name){return stores.delete(name);}};
  const self={registration:{scope:'https://test.example/one-ticket-a-day/'},clients:{async claim(){claimed++;}},addEventListener(type,listener){listeners[type]=listener;},skipWaiting(){skipped++;}};
  const context=vm.createContext({self,caches,URL,Request,fetch:async request=>{if(network.offline)throw Error('offline');const name=new URL(request.url).pathname.slice('/one-ticket-a-day/'.length)||'index.html';if(network.fail&&name==='app.js')throw Error('download failed');return new Response(fs.readFileSync(path.join(dist,name)),{status:200});}});
  vm.runInContext(text('sw.js'),context);
  const lifecycle=async type=>{let pending;listeners[type]({waitUntil(promise){pending=promise;}});await pending;};
  const request=async(url,method='GET')=>{let pending;listeners.fetch({request:new Request(url,{method}),respondWith(promise){pending=promise;}});return pending?await pending:undefined;};
  return {listeners,stores,network,lifecycle,request,get skipped(){return skipped;},get claimed(){return claimed;}};
 }
 const sw=worker();await sw.lifecycle('install');assert.equal(sw.skipped,0,'Updates must wait for user approval');assert(sw.stores.has(OLD),'Previous cache remains until activation');
 await sw.lifecycle('activate');assert(!sw.stores.has(OLD));assert(sw.stores.has('another-app-cache'));assert.equal(sw.claimed,1);assert(sw.stores.has('one-ticket-pwa-'+encodeURIComponent('/another-project/')+'-cache'),'Other project caches are retained');
 sw.network.offline=true;
 assert((await (await sw.request('https://test.example/one-ticket-a-day/')).text()).includes('app-tools-dialog'),'Cold-start navigation works offline');
 assert.equal((await sw.request('https://test.example/one-ticket-a-day/app.js')).status,200);assert.equal((await sw.request('https://test.example/one-ticket-a-day/assets/icon-192.png')).status,200);
 assert.equal(await (await sw.request('https://test.example/one-ticket-a-day/?source=installed')).text(),html,'Installed launch URL query parameters still return the cached app shell');
 assert.equal(await sw.request('https://test.example/one-ticket-a-day/sign-in'),undefined,'Authentication routes are never cached or intercepted');
 assert.equal(await sw.request('https://other.example/app.js'),undefined);assert.equal(await sw.request('https://test.example/another-project/app.js'),undefined,'Other GitHub Pages projects are not intercepted');assert.equal(await sw.request('https://test.example/one-ticket-a-day/app.js','POST'),undefined);
 sw.listeners.message({data:{type:'SKIP_WAITING'}});assert.equal(sw.skipped,1);
 const failed=worker({fail:true});await assert.rejects(failed.lifecycle('install'));assert.equal([...failed.stores.keys()].filter(name=>name.startsWith(PREFIX)&&name!==OLD).length,0,'Partial failed install is discarded');assert(failed.stores.has(OLD));
 console.log('PASS: manifest and real icon sizes, all local references, JS syntax, backup validation/merge/idempotence, offline cold start and assets, atomic cache install, safe cache cleanup, explicit update activation, auth/external/POST exclusions.');
}
check().catch(error=>{console.error(error);process.exitCode=1;});
