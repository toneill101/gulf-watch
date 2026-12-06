const TZ='America/Chicago', HOUR=3600000;
const AREAS={Galveston:[29.275,-94.81],Freeport:[28.94,-95.29]};
const compass=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function localHour(date){const p=Object.fromEntries(formatter.formatToParts(date).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;}
function durationMs(value){const m=/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value);return m?((+m[1]||0)*86400+(+m[2]||0)*3600+(+m[3]||0)*60+(+m[4]||0))*1000:0;}
function intervals(series){return (series?.values||[]).flatMap(v=>{const [start,duration]=String(v.validTime||'').split('/'),a=Date.parse(start),length=durationMs(duration||'');return finite(a)&&length>0?[{a,b:a+length,value:v.value}]:[];});}
function valueAt(values,time){return values.find(v=>v.a<=time&&time<v.b)?.value??null;}
function speed(value,unit){if(!finite(value))return null;if(/km_h-1$/.test(unit))return value*.6213711922;if(/m_s-1$/.test(unit))return value*2.2369362921;if(/kn$/.test(unit))return value*1.150779448;if(/mi_h-1$/.test(unit))return value;return null;}
function temperature(value,unit){if(!finite(value))return null;return /degC$|^C$/.test(unit)?value*1.8+32:/degF$|^F$/.test(unit)?value:null;}
function hourlySpeed(value){if(value&&typeof value==='object')return speed(value.value,value.unitCode||'');const text=String(value??'').trim();if(!/^\d+(?:\.\d+)?(?:\s+to\s+\d+(?:\.\d+)?)?\s+(?:mph|km\/h|kt|knots)$/i.test(text))return null;const numbers=text.match(/\d+(?:\.\d+)?/g).map(Number),n=Math.max(...numbers);return speed(n,/mph$/i.test(text)?'wmoUnit:mi_h-1':/km\/h$/i.test(text)?'wmoUnit:km_h-1':'wmoUnit:kn');}
function hourlyDirection(value){if(value&&typeof value==='object')return finite(value.value)?value.value:null;const i=compass.indexOf(String(value).toUpperCase());return i<0?null:i*22.5;}

export function normalizeNwsWeather(hourly,grid=null,now=Date.now()){
 const p=hourly?.properties, g=grid?.properties||{},periods=p?.periods;
 if(!Array.isArray(periods)||!periods.length)throw Error('NWS hourly forecast has no periods');
 const issuedAt=p.updateTime||p.generatedAt,issued=Date.parse(issuedAt);
 if(!finite(issued)||issued>now+HOUR||now-issued>36*HOUR)throw Error('NWS forecast issue time is missing or stale');
 if(!periods.some(v=>Date.parse(v.endTime)>now))throw Error('NWS forecast has expired');
 const gustIssue=Date.parse(g.updateTime),gridUsable=finite(gustIssue)&&gustIssue<=now+HOUR&&now-gustIssue<=36*HOUR;
 const series=Object.fromEntries(['windSpeed','windDirection','windGust','temperature'].map(k=>[k,gridUsable?intervals(g[k]):[]]));
 const h={time:[],wind_speed_10m:[],wind_direction_10m:[],wind_gusts_10m:[],temperature_2m:[],is_day:[],weather_summary:[],precipitation_probability:[]};
 for(const period of periods){
  const start=Date.parse(period.startTime),end=Date.parse(period.endTime);
  if(!finite(start)||!finite(end)||end<=start||end-start>HOUR)continue;
  const gridSpeed=speed(valueAt(series.windSpeed,start),g.windSpeed?.uom||'');
  const gridDirection=valueAt(series.windDirection,start);
  const gridTemp=temperature(valueAt(series.temperature,start),g.temperature?.uom||'');
  const air=period.temperature&&typeof period.temperature==='object'?temperature(period.temperature.value,period.temperature.unitCode||''):temperature(period.temperature,period.temperatureUnit||'');
  h.time.push(localHour(new Date(start)));
  h.wind_speed_10m.push(gridSpeed??hourlySpeed(period.windSpeed));
  h.wind_direction_10m.push(finite(gridDirection)&&gridDirection>=0&&gridDirection<=360?gridDirection:hourlyDirection(period.windDirection));
  h.wind_gusts_10m.push(speed(valueAt(series.windGust,start),g.windGust?.uom||''));
  h.temperature_2m.push(gridTemp??air);
  h.is_day.push(typeof period.isDaytime==='boolean'?(period.isDaytime?1:0):null);
  h.weather_summary.push(typeof period.shortForecast==='string'?period.shortForecast:'');
  h.precipitation_probability.push(finite(period.probabilityOfPrecipitation?.value)?period.probabilityOfPrecipitation.value:null);
 }
 if(!h.time.some((t,i)=>finite(h.wind_speed_10m[i])&&finite(h.wind_direction_10m[i])&&finite(h.is_day[i])))throw Error('NWS forecast has no complete wind and daylight values');
 return {source:'NWS',issuedAt,timezone:TZ,hourly_units:{time:'iso8601',wind_speed_10m:'mph',wind_direction_10m:'°',wind_gusts_10m:'mph',temperature_2m:'°F',is_day:''},hourly:h};
}

export function createNwsWeatherProvider(fetchImpl=fetch,clock=Date.now){
 const cache=new Map(),pending=new Map();
 async function request(url,ttl){
  const hit=cache.get(url);if(hit&&clock()-hit.at<ttl)return hit.data;
  if(pending.has(url))return pending.get(url);
  const task=(async()=>{
   const response=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/geo+json','User-Agent':'GulfWatch/1.8 (https://gulf-watch-glhq.onrender.com)'}});
   if(!response.ok)throw Error('NWS HTTP '+response.status);
   const data=await response.json();cache.set(url,{at:clock(),data});return data;
  })();pending.set(url,task);try{return await task}finally{pending.delete(url)}
 }
 function gridUrl(value,hourly=false){const u=new URL(value);if(u.origin!=='https://api.weather.gov'||u.username||u.password||u.search||u.hash||!new RegExp('^/gridpoints/HGX/\\d+,\\d+'+(hourly?'/forecast/hourly':'')+'$').test(u.pathname))throw Error('Unexpected NWS forecast endpoint');return u.href;}
 return async function nwsWeather(area){
  const coordinates=AREAS[area];if(!coordinates)throw Error('Unknown forecast area');
  const point=await request(`https://api.weather.gov/points/${coordinates.join(',')}`,24*HOUR);
  const hourlyUrl=gridUrl(point.properties?.forecastHourly,true),gridDataUrl=gridUrl(point.properties?.forecastGridData);
  const [hourly,grid]=await Promise.all([request(hourlyUrl,15*60000),request(gridDataUrl,15*60000).catch(()=>null)]);
  return {...normalizeNwsWeather(hourly,grid,clock()),forecastUrl:hourlyUrl,latitude:coordinates[0],longitude:coordinates[1]};
 };
}
