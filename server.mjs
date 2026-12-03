import http from 'node:http';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const icon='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';
const manifest={name:'Gulf Watch',short_name:'Gulf Watch',start_url:'/',scope:'/',display:'standalone',background_color:'#123d50',theme_color:'#123d50',icons:[{src:'/icon.png',sizes:'192x192',type:'image/png'}]};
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
const cache=new Map(), pending=new Map();
async function provider(u){
 const key=u.href, hit=cache.get(key);
 if(hit&&Date.now()-hit.time<180000)return hit;
 if(pending.has(key))return pending.get(key);
 const task=(async()=>{const r=await fetch(key,{redirect:'error',signal:AbortSignal.timeout(25000),headers:{Accept:'application/json, text/plain, */*'}});const body=await r.text();const entry={status:r.status,body,time:Date.now(),type:'text/plain; charset=utf-8'};if(r.ok||r.status===404){if(cache.size>=24)cache.delete(cache.keys().next().value);cache.set(key,entry)}return entry;})();
 pending.set(key,task);try{return await task}finally{pending.delete(key)}
}
http.createServer(async(req,res)=>{
 const send=(body,type='text/plain; charset=utf-8',status=200)=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)};
 try{
 const u=new URL(req.url,'http://localhost');
 if(req.method!=='GET'&&req.method!=='HEAD')return send('Method not allowed',undefined,405);
 if(u.pathname==='/healthz')return send('ok');
 if(u.pathname==='/')return send(html,'text/html; charset=utf-8');
 if(u.pathname==='/manifest.webmanifest')return send(JSON.stringify(manifest),'application/manifest+json');
 if(u.pathname==='/icon.png')return send(Buffer.from(icon,'base64'),'image/png');
 if(u.pathname!=='/api')return send('Not found',undefined,404);
 let upstream;try{upstream=new URL(u.searchParams.get('url')||'')}catch{return send('Invalid URL',undefined,400)}
 if(!allowed(upstream))return send('Provider request not allowed',undefined,403);
 const r=await provider(upstream);return send(r.body,r.type,r.status);
 }catch(e){console.error(String(e));if(!res.headersSent)return send('Provider request failed: '+String(e),undefined,502);res.end()}
}).listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('Gulf Watch listening'));
