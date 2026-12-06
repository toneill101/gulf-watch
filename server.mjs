import http from 'node:http';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { createNwsWeatherProvider } from './nws-weather.mjs';
import { createAssessmentProvider, central } from './assessment.mjs';
const nwsWeather=createNwsWeatherProvider();
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8').replace('href="/manifest.webmanifest"','href="/manifest.webmanifest?v=2"').replace('rel="apple-touch-icon" href="/icon.png"','rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-v2.png"').replace('</head>','<link rel="icon" type="image/png" href="/icon-192-v2.png"></head>');
// Generate complete, standards-compliant opaque RGB PNG icons at startup.
function pngIcon(size) {
 const crc32=b=>{let c=0xffffffff;for(const v of b){c^=v;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0};
 const chunk=(name,data)=>{const type=Buffer.from(name),len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([len,type,data,crc])};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size,0);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=2;
 const raw=Buffer.alloc(size*(1+3*size));
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const X=x/size,Y=y/size;let rgb=[16,56,64];
  if((X-.75)**2+(Y-.27)**2<.075**2)rgb=[255,190,100];
  const crest=.57-.17*Math.sin((X-.12)*Math.PI*2);
  if(Y>crest)rgb=[25,149,151];
  if(Y>crest+.13)rgb=[10,102,116];
  if(Math.abs(Y-crest)<.018&&X>.09&&X<.91)rgb=[242,250,245];
  if(Y>.80+.045*Math.sin(X*Math.PI*4))rgb=[9,73,89];
  const p=y*(1+3*size)+1+x*3;raw[p]=rgb[0];raw[p+1]=rgb[1];raw[p+2]=rgb[2];
 }
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const icons={180:pngIcon(180),192:pngIcon(192),512:pngIcon(512)};
const manifest={id:'/',name:'Gulf Watch',short_name:'Gulf Watch',start_url:'/',scope:'/',display:'standalone',background_color:'#103840',theme_color:'#103840',icons:[{src:'/icon-192-v2.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:'/icon-512-v2.png',sizes:'512x512',type:'image/png',purpose:'any'}]};
function dateRange(a,b){const parse=x=>Date.parse(x.slice(0,4)+'-'+x.slice(4,6)+'-'+x.slice(6,8)+'T00:00:00Z');const start=parse(a),end=parse(b);return Number.isFinite(start)&&Number.isFinite(end)&&end>=start&&end-start<=7*86400000&&Math.abs(Date.now()-start)<2*86400000;}
function allowed(u){
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return false;
 const p=u.searchParams,keys=[...p.keys()]; if(new Set(keys).size!==keys.length)return false;
 if(u.hostname==='www.ndbc.noaa.gov')return /^\/data\/realtime2\/(FPST2|LUIT2|42035|42019)\.txt$/.test(u.pathname)&&!u.search;
 if(u.hostname==='api.tidesandcurrents.noaa.gov'){
  return u.pathname==='/api/prod/datagetter'&&keys.every(k=>['begin_date','end_date','station','product','datum','time_zone','units','interval','format','application'].includes(k))&&['8771450','8772447'].includes(p.get('station'))&&p.get('product')==='predictions'&&p.get('datum')==='MLLW'&&p.get('time_zone')==='lst_ldt'&&p.get('units')==='english'&&p.get('interval')==='h'&&p.get('format')==='json'&&p.get('application')==='GulfWatch'&&/^\d{8}$/.test(p.get('begin_date')||'')&&/^\d{8}$/.test(p.get('end_date')||'')&&dateRange(p.get('begin_date'),p.get('end_date'));
 }
 const marine=u.hostname==='marine-api.open-meteo.com'&&u.pathname==='/v1/marine',weather=u.hostname==='api.open-meteo.com'&&u.pathname==='/v1/forecast';
 if(!marine&&!weather)return false;
 const lat=Number(p.get('latitude')),lon=Number(p.get('longitude'));
 if(!p.has('latitude')||!p.has('longitude')||lat<28.5||lat>29.5||lon< -95.6||lon> -94.4||!Number.isFinite(lat)||!Number.isFinite(lon))return false;
 const fields=marine?['wave_height','wave_period','wave_direction','swell_wave_height','swell_wave_period','swell_wave_direction','wind_wave_height']:['wind_speed_10m','wind_direction_10m','wind_gusts_10m','temperature_2m','is_day'];
 return keys.every(k=>['latitude','longitude','hourly','timezone','forecast_days','models','wind_speed_unit','temperature_unit'].includes(k))&&(p.get('hourly')||'').split(',').every(k=>fields.includes(k))&&['1','7'].includes(p.get('forecast_days'))&&(!p.has('timezone')||p.get('timezone')==='America/Chicago')&&(!p.has('models')||p.get('models')==='ncep_gfswave025')&&(!p.has('wind_speed_unit')||p.get('wind_speed_unit')==='mph')&&(!p.has('temperature_unit')||p.get('temperature_unit')==='fahrenheit');
}
const cache=new Map(), pending=new Map(), rateLimited=new Map();
async function provider(u){
 const key=u.href, hit=cache.get(key);
 const ttl=['api.open-meteo.com','marine-api.open-meteo.com'].includes(u.hostname)?1800000:180000;
 if(hit&&Date.now()-hit.time<ttl)return hit;
 const limited=rateLimited.get(u.hostname);if(limited&&Date.now()<limited.until)return limited.entry;
 if(pending.has(key))return pending.get(key);
 const task=(async()=>{const r=await fetch(key,{redirect:'error',signal:AbortSignal.timeout(25000),headers:{Accept:'application/json, text/plain, */*'}});const body=await r.text();const entry={status:r.status,body,time:Date.now(),type:'text/plain; charset=utf-8'};if(r.status===429)rateLimited.set(u.hostname,{until:Date.now()+1800000,entry});if(r.ok||r.status===404){if(cache.size>=24)cache.delete(cache.keys().next().value);cache.set(key,entry)}return entry;})();
 pending.set(key,task);try{return await task}finally{pending.delete(key)}
}

const assessSession=createAssessmentProvider({nwsWeather,marineWeather:async area=>{
 const point=area==='Freeport'?[28.84,-95.20]:[29.17,-94.72];
 const q=new URLSearchParams({latitude:point[0],longitude:point[1],hourly:'wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction,wind_wave_height',timezone:'America/Chicago',forecast_days:7});
 const r=await provider(new URL('https://marine-api.open-meteo.com/v1/marine?'+q));
 if(r.status!==200)throw Error('Marine HTTP '+r.status);return JSON.parse(r.body);
}});
const assessmentCache=new Map(),assessmentPending=new Map();
async function sessionAdvice(date,profile){
 const key=date+':'+profile,hit=assessmentCache.get(key);
 if(hit&&Date.now()-hit.at<2*60000)return hit.data;
 if(assessmentPending.has(key))return assessmentPending.get(key);
 const task=assessSession(date,profile);assessmentPending.set(key,task);
 try{const data=await task;if(assessmentCache.size>24)assessmentCache.clear();assessmentCache.set(key,{at:Date.now(),data});return data;}
 finally{assessmentPending.delete(key)}
}

// Texas GLO official public map data. Fixed URL; no caller-controlled upstream.
const beachURL=new URL('https://gisweb.glo.texas.gov/arcgis/rest/services/BW/BW2025_Summary/MapServer/0/query');
beachURL.search=new URLSearchParams({where:'1=1',outFields:'*',returnGeometry:'false',f:'json'}).toString();
let beachCache=null,beachPending=null;
async function beachData(){
 if(beachCache&&Date.now()-beachCache.time<900000)return beachCache.data;
 if(beachPending)return beachPending;
 beachPending=(async()=>{
  const r=await fetch(beachURL,{signal:AbortSignal.timeout(18000),headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('GLO HTTP '+r.status);
  const d=await r.json();
  if(d.error||!Array.isArray(d.features)||!d.features.length||d.exceededTransferLimit)throw Error('GLO response unavailable or incomplete');
  const data={retrievedAt:new Date().toISOString(),fields:d.fields||[],features:d.features.map(f=>({attributes:f.attributes}))};
  console.log('Texas Beach Watch: '+data.features.length+' rows; fields '+JSON.stringify(data.fields.map(f=>[f.name,f.alias,f.type])));
  console.log('Texas Beach Watch regional station schema check: '+JSON.stringify(data.features.map(f=>f.attributes).filter(a=>/^(galveston|brazoria)( county)?$/i.test(String(a.chrCountyName||'').trim())&&/surfside|quintana|25|61/i.test(String(a.Name||'')+' '+String(a.stationname||''))).map(a=>({id:a.Station_ID,name:a.Name,station:a.stationname,county:a.chrCountyName,advisory:a.Advisory,count:a.cfu,measurement:a.Measurement,date:a.Date}))));
  beachCache={time:Date.now(),data};return data;
 })();
 try{return await beachPending}finally{beachPending=null}
}

http.createServer(async(req,res)=>{
 const send=(body,type='text/plain; charset=utf-8',status=200)=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)};
 try{
 const u=new URL(req.url,'http://localhost');
 if(req.method!=='GET'&&req.method!=='HEAD')return send('Method not allowed',undefined,405);
 if(u.pathname==='/assessment-ui.js')return send(readFileSync(new URL('./assessment-ui.js',import.meta.url),'utf8'),'text/javascript; charset=utf-8');
 if(u.pathname==='/api/assessment'){
  const date=u.searchParams.get('date')||central().slice(0,10),profile=u.searchParams.get('profile')||'balanced';
  try{return send(JSON.stringify(await sessionAdvice(date,profile)),'application/json; charset=utf-8')}
  catch(e){return send(JSON.stringify({error:String(e.message||e)}),'application/json; charset=utf-8',400)}
 }
 if(u.pathname==='/api/beach-watch'){
  try{return send(JSON.stringify(await beachData()),'application/json; charset=utf-8')}
  catch(e){console.warn('Texas Beach Watch: '+String(e));return send(JSON.stringify({error:'Official water quality feed unavailable; check TexasBeachWatch.com directly.'}),'application/json; charset=utf-8',503)}
 }
 if(u.pathname==='/healthz')return send('ok');
 if(u.pathname==='/')return send(html,'text/html; charset=utf-8');
 if(u.pathname==='/manifest.webmanifest')return send(JSON.stringify(manifest),'application/manifest+json');
 if(['/icon.png','/apple-touch-icon.png','/apple-touch-icon-precomposed.png','/apple-touch-icon-v2.png','/favicon.ico','/icon-192-v2.png','/icon-512-v2.png'].includes(u.pathname)){
 const size=u.pathname.includes('512')?512:u.pathname.includes('192')?192:180;
 res.writeHead(200,{'Content-Type':'image/png','Content-Length':icons[size].length,'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'});return res.end(req.method==='HEAD'?undefined:icons[size]);
 }
 if(u.pathname!=='/api')return send('Not found',undefined,404);
 let upstream;try{upstream=new URL(u.searchParams.get('url')||'')}catch{return send('Invalid URL',undefined,400)}
 if(!allowed(upstream))return send('Provider request not allowed',undefined,403);
 const weather=upstream.hostname==='api.open-meteo.com';
 let r;try{r=await provider(upstream)}catch(e){if(!weather)throw e;r={status:502,body:'',type:'text/plain; charset=utf-8'}}
 if(weather){
  let valid=false;try{const d=JSON.parse(r.body),h=d.hourly;valid=r.status===200&&h?.time?.some((t,i)=>[h.wind_speed_10m?.[i],h.wind_direction_10m?.[i],h.is_day?.[i]].every(x=>typeof x==='number'&&Number.isFinite(x)))}catch{}
  if(!valid){const area=Number(upstream.searchParams.get('latitude'))>29?'Galveston':'Freeport';const fallback=await nwsWeather(area);return send(JSON.stringify({...fallback,fallbackReason:'Open-Meteo weather HTTP '+r.status}),'application/json; charset=utf-8')}
 }
 return send(r.body,r.type,r.status);
 }catch(e){console.error(String(e));if(!res.headersSent)return send('Provider request failed: '+String(e),undefined,502);res.end()}
}).listen(Number(process.env.PORT||10000),'0.0.0.0',()=>{console.log('Gulf Watch listening');beachData().catch(e=>console.warn('Texas Beach Watch initial check: '+String(e)))});

