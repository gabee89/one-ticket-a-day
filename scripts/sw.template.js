"use strict";
const CACHE_PREFIX="one-ticket-pwa-"+encodeURIComponent(new URL(self.registration.scope).pathname)+"-";
const CACHE_NAME=CACHE_PREFIX+"__VERSION__";
const FILES=__PRECACHE__;
const URLS=FILES.map(file=>new URL(file,self.registration.scope).href);
const ALLOWED=new Set(URLS);
const ROOT=new URL("./",self.registration.scope).href;
const INDEX=new URL("./index.html",self.registration.scope).href;
self.addEventListener("install",event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE_NAME);
  try{
   // Cache only this app's known files. Redirects may be sign-in pages, so never cache them as app files.
   for(let start=0;start<URLS.length;start+=4)await Promise.all(URLS.slice(start,start+4).map(async url=>{
    const response=await fetch(new Request(url,{cache:"reload",credentials:"same-origin",redirect:"error"}));
    if(!response.ok)throw Error("App file unavailable");
    await cache.put(url,response);
   }));
  }catch(error){await caches.delete(CACHE_NAME);throw error;}
 })());
});
self.addEventListener("activate",event=>{
 event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(CACHE_PREFIX)&&key!==CACHE_NAME)await caches.delete(key);
  await self.clients.claim();
 })());
});
self.addEventListener("message",event=>{if(event.data?.type==="SKIP_WAITING")self.skipWaiting();});
self.addEventListener("fetch",event=>{
 if(event.request.method!=="GET")return;
 const url=new URL(event.request.url);
 if(url.origin!==new URL(self.registration.scope).origin)return;
 url.search="";url.hash="";
 const key=url.href===ROOT?INDEX:url.href;
 if(!ALLOWED.has(key))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE_NAME),cached=await cache.match(key);
  if(cached)return cached;
  return fetch(event.request);
 })());
});
