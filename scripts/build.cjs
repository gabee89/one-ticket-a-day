const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),source=path.join(root,'src'),output=path.join(root,'dist');
if(path.dirname(output)!==root||path.basename(output)!=='dist')throw Error('Unexpected build destination');
if(fs.existsSync(output))fs.rmSync(output,{recursive:true,force:true});
fs.cpSync(source,output,{recursive:true});
fs.writeFileSync(path.join(output,'.nojekyll'),'');
function walk(directory,prefix='.') {return fs.readdirSync(directory,{withFileTypes:true}).filter(entry=>!entry.name.startsWith('.')).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(entry=>{const relative=prefix+'/'+entry.name;return entry.isDirectory()?walk(path.join(directory,entry.name),relative):[relative];});}
const files=walk(output).filter(name=>name!=='./sw.js'),checksum=crypto.createHash('sha256');
for(const name of files)checksum.update(name).update(fs.readFileSync(path.join(output,name)));
const version=checksum.digest('hex').slice(0,16);
const sw=fs.readFileSync(path.join(__dirname,'sw.template.js'),'utf8').replace('__VERSION__',version).replace('__PRECACHE__',JSON.stringify(files));
new vm.Script(sw);fs.writeFileSync(path.join(output,'sw.js'),sw);
console.log('Built '+files.length+' files; offline version '+version);
