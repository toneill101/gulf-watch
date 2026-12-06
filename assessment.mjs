// Evidence-based session advice. Provider forecasts and observations stay separate.
// No date, beach preference, or session time is hard-coded into the recommendation.
export const TZ='America/Chicago', HOUR=3600000, FT=3.28084, MPH=2.2369362921;
const compass=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const angle=(a,b)=>Math.abs(((a-b+540)%360)-180);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const cleanText=s=>String(s).replace(/<[^>]*>/g,' ').replace(/&(?:thinsp|nbsp);/g,' ').replace(/&deg;/g,'°').replace(/&#39;/g,"'").replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const attr=(s,k)=>new RegExp('\\b'+k+'=["\u0027]([^"\u0027]*)').exec(s)?.[1];
export function central(date=new Date()) {
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(x=>[x.type,x.value]));
 return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function instant(local) {
 // Resolve a Central wall time through Intl; works in both CST and CDT.
 const target=Date.parse(local+'Z');let t=target+6*HOUR;
 for(let i=0;i<3;i++)t+=target-Date.parse(central(new Date(t))+'Z');
 return t;
}
export const dir=x=>finite(x)?compass[Math.round(x/22.5)%16]:'unavailable';
const bearing=s=>{const i=compass.indexOf(String(s).toUpperCase());return i<0?null:i*22.5;};
const fresh=(at,now,maxHours)=>finite(Date.parse(at))&&Date.parse(at)<=now+HOUR/4&&now-Date.parse(at)<=maxHours*HOUR;
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function issueTime(s) {
 const m=cleanText(s).match(/(?:(\d{1,2})(?::(\d\d))?\s*(am|pm)\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})|([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})\s*@\s*(\d{1,2})(?::(\d\d))?\s*(am|pm))/i);
 if(!m)return null;
 const [h,min,ap,day,month,year]=m[1]?[m[1],m[2],m[3],m[4],m[5],m[6]]:[m[10],m[11],m[12],m[8],m[7],m[9]];
 const mo=MONTHS.findIndex(x=>x.toLowerCase()===month.toLowerCase());if(mo<0)return null;
 return new Date(instant(`${year}-${String(mo+1).padStart(2,'0')}-${day.padStart(2,'0')}T${String(+h%12+(ap.toLowerCase()==='pm'?12:0)).padStart(2,'0')}:${min||'00'}`)).toISOString();
}
export function surfForecastUrl(slug,date,now=Date.now()) {
 return `https://www.surf-forecast.com/breaks/${slug}/forecasts/latest${instant(date+'T12:00')>now+72*HOUR?'/six_day':''}`;
}
export function parseSurfForecast(html,now=Date.now()) {
 const tables=Object.fromEntries([...html.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)].filter(m=>attr(m[1],'data-row')).map(m=>[attr(m[1],'data-row'),[...m[2].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/g)].map(x=>({attrs:x[1],html:x[2],text:cleanText(x[2])}))]));
 const dates=(tables.days||[]).flatMap(c=>Array(Number(attr(c.attrs,'colspan')||1)).fill(attr(c.attrs,'data-date')));
 const issuedAt=issueTime(html.match(/Issued:\s*<b>(.*?)<\/b>/s)?.[1]||'');
 if(!fresh(issuedAt,now,36))throw Error('Surf-forecast issue time missing, future, or older than 36 hours');
 const rows=(tables.time||[]).map((c,i)=>{
  const h=Number(attr(c.attrs,'data-hour')),date=dates[i],s=tables.swell?.[i],w=tables.wind?.[i];
  if(!/^\d{4}-\d\d-\d\d$/.test(date||'')||!finite(h)||!s||!w)return null;
  const period=Number(s.html.match(/class="forecast-table__swell-period"[^>]*>(\d+(?:\.\d+)?)/)?.[1]);
  const wd=w.html.match(/class="wind-icon__letters"[^>]*>([A-Z]+)/)?.[1];
  const sd=s.html.match(/<div>([A-Z]{1,3})<\/div>/)?.[1];
  return {t:`${date}T${String(h).padStart(2,'0')}:00`,wave:Number(attr(s.html,'data-height'))*FT,period,waveDir:bearing(sd),wind:Number(attr(w.html,'data-speed'))*.6213711922,windDir:bearing(wd),rating:Number(tables.rating?.[i]?.html.match(/star-rating__rating--\d+[^>]*>(\d+)/)?.[1]),energy:Number(tables['wave-energy']?.[i]?.text),kind:'nearshore open-water swell'};
 }).filter(r=>r&&[r.wave,r.period,r.waveDir,r.wind,r.windDir].every(finite)&&r.wave>=0&&r.period>0);
 if(!rows.length)throw Error('Surf-forecast public forecast table was not readable');
 return {issuedAt,rows};
}
function decodeNuxt(values,index,memo=new Map()) {
 if(index<0)return null;if(memo.has(index))return memo.get(index);
 const v=values[index];if(!v||typeof v!=='object')return v;
 if(Array.isArray(v)) {
  if(typeof v[0]==='string') {
   if(!['Reactive','ShallowReactive','Ref','ShallowRef'].includes(v[0]))throw Error('Unsupported public forecast encoding');
   return decodeNuxt(values,v[1],memo);
  }
  const out=[];memo.set(index,out);for(const j of v)out.push(decodeNuxt(values,j,memo));return out;
 }
 const out={};memo.set(index,out);for(const [k,j] of Object.entries(v))out[k]=decodeNuxt(values,j,memo);return out;
}
export function parseCaptain(html,now=Date.now()) {
 const raw=html.match(/<script\b[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
 if(!raw)throw Error('Surf Captain public forecast data was not readable');
 const values=JSON.parse(raw),entry=values.flatMap(v=>v&&!Array.isArray(v)&&typeof v==='object'?Object.entries(v):[]).find(([k])=>k.startsWith('forecast-'));
 if(!entry)throw Error('Surf Captain forecast missing');
 const f=decodeNuxt(values,entry[1]);
 if(f.error||f.user_blocked_until)throw Error('Surf Captain public forecast access unavailable');
 const issuedAt=issueTime(f.updated);if(!fresh(issuedAt,now,36))throw Error('Surf Captain issue time missing, future, or older than 36 hours');
 const t=f.timeline,start=Number(t?.timestamp)*1000;
 if(!finite(start))throw Error('Surf Captain hourly forecast start missing');
 const issueYear=Number(central(new Date(issuedAt)).slice(0,4)),issueMonth=Number(central(new Date(issuedAt)).slice(5,7));
 const rows=(t.time||[]).map((label,i)=>{
  // The provider's timestamp is a wall-clock epoch, not a UTC instant. Use its
  // explicit date/time arrays to prevent a six-hour CST / five-hour CDT shift.
  const md=/^(\d{1,2})\/(\d{1,2})$/.exec(t.date?.[i]||''),hm=/^(\d{1,2})(?::(\d\d))?(am|pm)$/i.exec(label||'');
  if(!md||!hm)return null;
  const year=issueYear+(issueMonth===12&&+md[1]===1?1:issueMonth===1&&+md[1]===12?-1:0);
  const local=`${year}-${md[1].padStart(2,'0')}-${md[2].padStart(2,'0')}T${String(+hm[1]%12+(hm[3].toLowerCase()==='pm'?12:0)).padStart(2,'0')}:${hm[2]||'00'}`;
  const wind=/([A-Z]+)\s+([\d.]+)\s+mph/i.exec(t.wind?.[i]||'');
  const swell=/([\d.]+)\s*ft\s*@\s*(\d+)sec\s*-\s*([A-Z]+)\s*([\d.]+)/i.exec(t.swell?.swell1?.[i]||'');
  return {t:local,surf:finite(t.wvhtVals?.[i])?t.wvhtVals[i]:null,surfLabel:t.wvhtText?.[i]||null,condition:t.condDesc?.[i]||null,wind:wind?Number(wind[2]):null,windDir:wind?bearing(wind[1]):null,wave:swell?Number(swell[1]):null,period:swell?Number(swell[2]):null,waveDir:swell?Number(swell[4]):null,kind:'provider breaking-surf forecast'};
 }).filter(r=>r&&[r.surf,r.wind,r.windDir].every(finite));
 if(!rows.length)throw Error('Surf Captain hourly values missing');
 return {issuedAt,rows};
}
export function parseObservation(text,now=Date.now()) {
 const lines=text.trim().split(/\r?\n/),keys=lines[0].replace(/^#/,'').trim().split(/\s+/);
 if(!keys.includes('WSPD')||!keys.includes('WVHT'))throw Error('NOAA station format not recognized');
 const rows=lines.slice(2).filter(x=>!x.startsWith('#')).map(line=>{
  const v=line.trim().split(/\s+/);const time=Date.UTC(+v[0],+v[1]-1,+v[2],+v[3],+v[4]);
  const val=k=>/^\d+(?:\.\d+)?$/.test(v[keys.indexOf(k)]||'')?Number(v[keys.indexOf(k)]):null;
  return {time,wind:val('WSPD')===null?null:val('WSPD')*MPH,gust:val('GST')===null?null:val('GST')*MPH,windDir:val('WDIR'),wave:val('WVHT')===null?null:val('WVHT')*FT,period:val('DPD'),waveDir:val('MWD'),water:val('WTMP')===null?null:val('WTMP')*1.8+32};
 }).filter(r=>finite(r.time)&&r.time<=now+15*60000).sort((a,b)=>b.time-a.time);
 if(!rows.length)throw Error('NOAA station has no valid observations');
 const fields={};for(const key of ['wind','gust','windDir','wave','period','waveDir','water']) {
  const row=rows.find(r=>finite(r[key]));fields[key]=row?{value:row[key],at:new Date(row.time).toISOString(),fresh:now-row.time<3*HOUR}:null;
 }
 const latest=rows.find(r=>finite(r.wave));
 const older=latest?rows.find(r=>finite(r.wave)&&r.time<=latest.time-6*HOUR&&r.time>=latest.time-8*HOUR):null;
 const change=older&&older.wave>0?(latest.wave/older.wave-1):null;
 return {fields,trend:change===null?null:{change,from:new Date(older.time).toISOString(),to:new Date(latest.time).toISOString(),label:change<-.2?'falling':change>.2?'building':'roughly steady'}};
}
// NOAA's standard sunrise equation, zenith 90.833 degrees. Local times are
// calculated from the date and coordinates, never from a rounded hourly flag.
export function daylight(date,lat,lon) {
 const base=Date.parse(date+'T00:00:00Z'),n=Math.floor((base-Date.parse(date.slice(0,4)+'-01-01T00:00:00Z'))/86400000)+1,rad=Math.PI/180;
 function event(rise) {
  const t=n+((rise?6:18)-lon/15)/24,M=.9856*t-3.289;
  const L=((M+1.916*Math.sin(M*rad)+.020*Math.sin(2*M*rad)+282.634)%360+360)%360;
  let RA=Math.atan(.91764*Math.tan(L*rad))/rad;RA+=(Math.floor(L/90)*90-Math.floor(RA/90)*90);RA/=15;
  const sinDec=.39782*Math.sin(L*rad),cosDec=Math.cos(Math.asin(sinDec));
  const cosH=(Math.cos(90.833*rad)-sinDec*Math.sin(lat*rad))/(cosDec*Math.cos(lat*rad));
  if(Math.abs(cosH)>1)return null;
  const h=(rise?360-Math.acos(cosH)/rad:Math.acos(cosH)/rad)/15;
  const utc=((h+RA-.06571*t-6.622-lon/15)%24+24)%24;
  let value=base+utc*HOUR;
  if(central(new Date(value)).slice(0,10)<date)value+=86400000;
  return value;
 }
 return {sunrise:event(true),sunset:event(false)};
}
const AREAS={
 Freeport:{name:'Surfside',lat:28.94,lon:-95.29,marinePoint:[28.84,-95.20],normal:140,tide:'8772447',captainSlug:'surfside-beach-texas',slugs:['Surfside','Surfside-Jetty_1','Quintana-Jetty']},
 Galveston:{name:'Galveston',lat:29.275,lon:-94.81,marinePoint:[29.17,-94.72],normal:145,tide:'8771450',captainSlug:'galveston-texas',slugs:['Galveston-Flagship','Galveston_Sixtyfirst-Street']}
};
function near(rows,t,max=1.6) {
 const target=Date.parse(t+'Z');let best=null,distance=Infinity;
 for(const r of rows||[]) {const d=Math.abs(Date.parse(r.t+'Z')-target);if(d<distance&&d<=max*HOUR){best=r;distance=d;}}
 return best;
}
const at=(rows,t)=>(rows||[]).find(r=>r.t===t);
function marineRows(m) {
 const h=m?.hourly;if(!h?.time)return [];
 return h.time.map((t,i)=>({t,wave:finite(h.wave_height?.[i])?h.wave_height[i]*FT:null,period:h.wave_period?.[i],waveDir:h.wave_direction?.[i]}));
}
function weatherRows(w) {
 const h=w?.hourly;if(!h?.time)return [];
 return h.time.map((t,i)=>({t,wind:h.wind_speed_10m?.[i],windDir:h.wind_direction_10m?.[i],gust:h.wind_gusts_10m?.[i],summary:h.weather_summary?.[i]||'',rainChance:h.precipitation_probability?.[i]}));
}
function offshore(w,normal) {return w&&finite(w.wind)&&finite(w.windDir)&&(w.wind<=5||angle(w.windDir,normal)>=150);}
function hourEvidence(area,t,profile) {
 const config=AREAS[area.id],wx=at(area.weather,t),cap=at(area.captain?.rows,t),sf=near(area.surfForecast?.rows,t),marine=at(area.marine,t);
 if(!wx||![wx.wind,wx.windDir].every(finite)||(!cap&&!sf&&!marine))return null;
 const wave=cap?.wave??sf?.wave??marine?.wave,period=cap?.period??sf?.period??marine?.period;
 if(![wave,period].every(finite))return null;
 const winds=[wx,cap,sf].filter(x=>x&&[x.wind,x.windDir].every(finite));
 const ready=winds.every(w=>offshore(w,config.normal));
 const surf=cap?.surf??null;
 const limits={balanced:{min:1.5,max:4.5},small:{min:1,max:3.5},strong:{min:2,max:6}}[profile];
 const direction=cap?.waveDir??sf?.waveDir??marine?.waveDir;
 const swellFacing=finite(direction)&&angle(direction,config.normal)<75;
 const storm=/thunder|t-storm/i.test(wx.summary);
 const sizeOk=surf!==null?surf>=limits.min&&surf<=limits.max:wave>=2&&wave<=6;
 const maxWind=Math.max(...winds.map(w=>w.wind)),maxGust=finite(wx.gust)?wx.gust:null;
 const windOk=maxWind<=18&&(!finite(maxGust)||maxGust<=28);
 // Reward real surf / retained swell energy; do not prefer a dying swell merely
 // because its offshore height approaches a 3-foot target.
 const sizeUtility=surf===null?clamp(wave/4,0,1)*20:clamp((surf-limits.min+1)/2.5,0,1)*25;
 const energy=wave*wave*period;
 const score=sizeUtility+clamp(period-3,0,6)*3+(ready?30:offshore(wx,config.normal)?18:wx.wind<=7?15:0)+clamp(18-maxWind,0,14)+clamp(energy/12,0,14)-(finite(maxGust)?Math.max(0,maxGust-20):4)-(storm?60:0);
 return {t,wx,cap,sf,marine,wave,period,surf,ready,maxWind,maxGust,energy,storm,usable:sizeOk&&windOk&&swellFacing&&!storm&&(ready||maxWind<=7),score};
}
function sessionFor(area,date,profile,now) {
 const cfg=AREAS[area.id],sun=daylight(date,cfg.lat,cfg.lon);
 const hours=Array.from({length:24},(_,h)=>hourEvidence(area,`${date}T${String(h).padStart(2,'0')}:00`,profile));
 const transitions=hours.filter((r,h)=>r?.ready&&h>0&&!hours[h-1]?.ready&&hours.slice(Math.max(0,h-6),h).some(x=>x&&!x.ready&&x.maxWind>7)).map(r=>instant(r.t));
 const windows=[];
 for(const length of [3,2]) {
 for(let h=0;h<24;h++) {
  const rows=hours.slice(h,h+length);if(rows.length!==length||rows.some(r=>!r?.usable))continue;
  const start=instant(rows[0].t),end=start+length*HOUR;
  if(start<now||start<sun.sunrise||end>sun.sunset-15*60000)continue;
  // Allow one hour after model consensus turns offshore for frontal showers,
  // direction uncertainty and leftover wind chop to clear. No fixed clock time.
  if(transitions.some(t=>start>=t&&start<t+HOUR))continue;
  windows.push({area:area.id,start,end,rows,utility:avg(rows.map(r=>r.score)),surf:avg(rows.map(r=>r.surf).filter(finite)),energy:avg(rows.map(r=>r.energy)),wind:avg(rows.map(r=>r.wx.wind)),gust:Math.max(...rows.map(r=>r.maxGust).filter(finite)),period:avg(rows.map(r=>r.period)),frontTransition:transitions.some(t=>t<=start&&start-t<6*HOUR),sunset:sun.sunset});
 }
 if(windows.length)break;
 }
 // Close results favor the earlier usable swell, rather than a later calm spell.
 const best=windows.length?Math.max(...windows.map(w=>w.utility)):null;
 return {area:area.id,sun,transitions,hours,window:windows.filter(w=>w.utility>=best-2).sort((a,b)=>a.start-b.start)[0]||null};
}
export function assess(input,{date,profile='balanced',now=Date.now()}={}) {
 const days=input.areas.map(a=>sessionFor(a,date,profile,now));
 const ranked=days.filter(x=>x.window).sort((a,b)=>b.window.utility-a.window.utility);
 const result={version:'1.9',date,profile,generatedAt:new Date(now).toISOString(),timezone:TZ,sources:input.sources,observations:input.observations,discussion:input.discussion||null,comparisons:days.map(d=>({area:d.area,window:d.window?{start:d.window.start,end:d.window.end,wind:d.window.wind,period:d.window.period,surf:d.window.surf,energy:d.window.energy}:null})),decision:'UNAVAILABLE',confidence:'Low',reasons:[],watch:[],plan:null};
 if(!ranked.length) {
  const complete=days.some(d=>d.hours.filter(Boolean).length>=4);
  result.decision=complete?'NO GO':'UNAVAILABLE';
  result.confidence=complete&&input.areas.some(a=>a.captain?.rows?.length&&a.surfForecast?.rows?.length)?'Moderate':'Low';
  result.summary=complete?'No two-hour daylight session meets the selected board profile, wind and wave requirements.':'Not enough fresh forecast data to recommend a drive.';
  const minimum={balanced:1.5,small:1,strong:2}[profile];
  for(const day of days) {
   const name=AREAS[day.area].name;
   const rows=day.hours.filter(r=>r&&instant(r.t)>=now&&instant(r.t)>=day.sun.sunrise&&instant(r.t)+2*HOUR<=day.sun.sunset-15*60000);
   if(!rows.length) {
    result.reasons.push(now+2*HOUR>day.sun.sunset-15*60000?`${name}: fewer than two full daylight hours remain.`:`${name}: no complete wave and coastal-wind forecast covers a daylight session.`);continue;
   }
   const faces=rows.map(r=>r.surf).filter(finite),winds=rows.map(r=>r.maxWind),gusts=rows.map(r=>r.maxGust).filter(finite);
   if(faces.length&&Math.max(...faces)<minimum)result.reasons.push(`${name}: predicted breaking surf stays below ${minimum} ft during the remaining daylight candidate hours, below this session profile's minimum.`);
   else if(faces.length)result.reasons.push(`${name}: regional breaking-surf estimates range about ${Math.min(...faces).toFixed(1)}–${Math.max(...faces).toFixed(1)} ft, but suitable size does not overlap manageable clean wind for two hours.`);
   if(Math.max(...winds)>18||gusts.some(g=>g>28))result.reasons.push(`${name}: forecast wind reaches ${Math.round(Math.max(...winds))} mph${gusts.length?', gust '+Math.round(Math.max(...gusts))+' mph':''}; strong-wind hours exceed the assessment's 18 mph sustained / 28 mph gust preference.`);
   if(rows.some(r=>r.storm))result.reasons.push(`${name}: thunderstorms appear in the candidate-hour forecast and interrupt the useful window.`);
   if(rows.every(r=>!r.ready&&r.maxWind>7))result.reasons.push(`${name}: the available forecasts do not agree on clean offshore wind during a usable daylight window.`);
   if(day.transitions.some(t=>t+3*HOUR>day.sun.sunset))result.reasons.push(`${name}: the modeled offshore change arrives too late to allow settling time and a full daylight session.`);
  }
  if(!complete)result.reasons.push('Unavailable forecasts remain missing; they are not interpreted as flat surf. Open the source checks for the failed feeds.');
  result.watch.push('Reconsider if newer forecasts and a beach camera show enough breaking surf together with manageable wind and sufficient daylight.');
  return result;
 }
 const best=ranked[0],w=best.window,cfg=AREAS[best.area],other=ranked[1]?.window;
 const area=input.areas.find(a=>a.id===best.area);
 const rating=slug=>avg(w.rows.map(r=>near(area.spots?.[slug]?.rows,r.t)?.rating).filter(finite));
 let location=best.area==='Freeport'?'Surfside · just northeast of Texas Street':'Galveston · compare Flagship and 61st Street';
 let locationReason=best.area==='Freeport'?'With established offshore wind, start on the open beach northeast of Texas Street. This is a beach-check starting point; the forecast cannot resolve that sandbar. Compare the jetty beach if the open beach is weak or poorly shaped.':'Flagship and 61st share coarse regional inputs. Compare their actual sandbars and webcams before choosing; list order does not establish the better break.';
 if(best.area==='Freeport') {
  const open=rating('Surfside'),jet=rating('Surfside-Jetty_1');
  if(jet!==null&&open!==null&&jet>=open+1) {
   location='Surfside · jetty beach';locationReason='Surf-forecast gives the jetty a higher rating than the open beach during this window. Start with a visual jetty-beach check, then compare Texas Street. The rating cannot establish local sandbar shape or current strength.';
  } else if(!w.rows.every(r=>r.ready)) {
   location='Surfside · compare Texas Street and the jetty beach';locationReason='The wind is light but not consistently offshore across the forecasts. Compare the open beach at Texas Street with the jetty beach before choosing; no modeled shelter or sandbar advantage is assumed.';
  }
 } else {
  const flag=rating('Galveston-Flagship'),street=rating('Galveston_Sixtyfirst-Street');
  if(flag!==null&&street!==null&&Math.abs(flag-street)>=1) {
   location=flag>street?'Galveston · Flagship Pier':'Galveston · 61st Street Pier';
   locationReason='Surf-forecast favors this pier over the other Galveston spot during the target window. Confirm the actual sandbar on a camera or beach check; offshore models cannot resolve the pier.';
  }
 }
 const tied=Boolean(other&&Math.abs(w.utility-other.utility)<3&&Math.abs((w.surf||0)-(other.surf||0))<.25&&Math.abs(w.energy/other.energy-1)<.15);
 result.decision='GO';result.confidence=area.captain&&area.surfForecast?'Moderate':'Low';
 result.summary=tied?'Both regions offer similar sessions; the evidence does not establish a clear regional winner.':`${cfg.name} has the better overlap of clean wind and remaining swell for this session.`;
 result.plan={area:best.area,location,start:w.start,end:w.end,arrival:w.start-30*60000,tied,alternativeArea:tied?other.area:null,sunset:w.sunset,wind:Math.round(w.wind),windDirection:[...new Set(w.rows.map(r=>dir(r.wx.windDir)))].join(' → '),gust:finite(w.gust)?Math.round(w.gust):null,period:Math.round(w.period),breakingSurf:area.captain?[...new Set(w.rows.map(r=>r.cap?.surfLabel).filter(Boolean))].join(' → '):null};
 if(w.frontTransition)result.reasons.push('The target starts after the forecasts agree on offshore wind, with an hour for the change to settle. Earlier hours retain cross/onshore wind or disagreement; later hours lose swell.');
 else result.reasons.push(`This is the earliest near-best ${w.rows.length}-hour window with manageable wind and enough incoming wave energy.`);
 if(other&&!tied)result.reasons.push(w.surf!==null&&other.surf!==null?`Surf Captain's regional breaking-surf estimate averages about ${w.surf.toFixed(1)} ft here versus ${other.surf.toFixed(1)} ft in ${AREAS[other.area].name}'s best candidate. Coastal wind and remaining swell energy also inform the choice.`:'The selected region has a better combined wind and swell window. Breaking-surf size is unverified where its provider is unavailable.');
 result.reasons.push(locationReason);
 if(w.period<=7)result.reasons.push(`${Math.round(w.period)}-second primary swell is short-period: expect modest push and variable shape. Offshore/nearshore wave heights are not breaking-wave faces.`);
 const tides=area.tides?.filter(t=>t.t.startsWith(date))||[];
 result.tides={station:cfg.tide,events:tides};
 result.watch.push(w.frontTransition?'If the coastal wind has not shifted offshore or thunderstorms remain near the beach, delay entry and recheck.':'Recheck observed coastal wind and nearby thunderstorms before leaving. The session window describes a forecast, not observed future conditions.');
 result.watch.push('NW/N wind above about 20 mph, especially with strong gusts, downgrades the session: harder takeoffs and a faster-fading local windswell.');
 result.watch.push('A falling buoy trend near departure is a reason to check the camera; the offshore Galveston buoy cannot by itself establish Surfside breaking-wave size.');
 result.reasons.push('A rising tide is context for the sandbar, not evidence of weaker rip or jetty currents. Quintana shares the Freeport model grid and remains a visual backup, not an independently confirmed advantage.');
 const coast=input.observations?.find(o=>o.id===(best.area==='Freeport'?'FPST2':'LUIT2'));
 const observed=coast?.fields?.wind,observedGust=coast?.fields?.gust;
 if(w.start-now<=2*HOUR&&observed?.fresh&&now-Date.parse(observed.at)<HOUR&&observed.value>20) {
  result.decision=observed.value>25||observedGust?.fresh&&observedGust.value>32?'NO GO':'CONDITIONAL';
  result.confidence='Low';result.summary='Fresh coastal observations are stronger than the planned wind window. Reassess before driving.';
 }
 if(w.start-now<=2*HOUR&&(!observed?.fresh||now-Date.parse(observed.at)>HOUR)) {
  if(result.decision==='GO')result.decision='CONDITIONAL';result.confidence='Low';
  result.reasons.push('A recent coastal wind observation could not be verified near the target start. Confirm the wind locally before driving.');
 }
 const buoy=input.observations?.find(o=>o.id==='42035');
 if(w.start-now<=2*HOUR&&buoy?.fields?.wave?.fresh&&buoy.trend?.change<-.35) {
  if(result.decision==='GO')result.decision='CONDITIONAL';result.confidence='Low';
  result.reasons.push('Buoy 42035 shows a sharp recent decline in offshore wave height. This is regional evidence, not a Surfside surf measurement; confirm breaking surf before committing to the drive.');
 }
 if(!area.captain) {if(result.decision==='GO')result.decision='CONDITIONAL';result.reasons.push('No fresh breaking-surf forecast was retrieved. Open-water wave heights alone cannot confirm rideable surf.');}
 const afdFresh=input.discussion&&fresh(input.discussion.issuedAt,now,18);
 if(w.frontTransition&&afdFresh&&input.discussion.frontTiming&&w.start-now<36*HOUR)result.reasons.push('Latest NWS front guidance: '+input.discussion.frontTiming);
 if(w.frontTransition&&!afdFresh) {result.decision=result.decision==='GO'?'CONDITIONAL':result.decision;result.confidence='Low';result.reasons.push('The current NWS discussion could not be verified; front timing is less certain.');}
 if(w.frontTransition)result.watch.push('Front timing can shift the useful window by an hour or two; the target is a forecast, not an observed clearing time.');
 return result;
}
export function createAssessmentProvider({fetchImpl=fetch,nwsWeather,marineWeather,clock=Date.now}={}) {
 const cache=new Map(),pending=new Map();
 async function request(url,json=false,ttl=20*60000) {
  const hit=cache.get(url);if(hit&&clock()-hit.at<ttl)return hit.body;
  if(pending.has(url))return pending.get(url);
  const task=(async()=>{
   const r=await fetchImpl(url,{redirect:'follow',signal:AbortSignal.timeout(14000),headers:{'User-Agent':'GulfWatch/1.9 (+https://gulf-watch-glhq.onrender.com)','Accept':json?'application/json, application/geo+json':'text/html, text/plain'}});
   if(!r.ok)throw Error('HTTP '+r.status);
   const text=await r.text();if(text.length>2500000)throw Error('Provider response too large');
   const body=json?JSON.parse(text):text;cache.set(url,{body,at:clock()});return body;
  })();pending.set(url,task);try{return await task}finally{pending.delete(url)}
 }
 return async function assessment(date,profile='balanced') {
  const now=clock(),today=central(new Date(now)).slice(0,10);
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||date<today||instant(date+'T12:00')>now+7*24*HOUR||new Date(date+'T12:00Z').toISOString().slice(0,10)!==date)throw Error('Choose a forecast date within the next seven days');
  if(!['balanced','small','strong'].includes(profile))throw Error('Unknown session profile');
  const sources=[],areas=Object.entries(AREAS).map(([id,cfg])=>({id,...cfg,weather:[],marine:[],spots:{}})),observations=[];
  async function source(label,url,kind,load,apply) {
   const s={label,url,kind,status:'Unavailable',retrievedAt:null,issuedAt:null,note:''};sources.push(s);
   try {
    const v=await load();s.status='Used';s.retrievedAt=new Date(clock()).toISOString();s.issuedAt=v?.issuedAt||null;
    apply(v,s);
   } catch(e){s.status='Unavailable';s.note=String(e.message||e).slice(0,180);}
  }
  let discussion=null;
  const tasks=areas.flatMap(a=>[
   source('NWS coastal wind · '+a.name,`https://api.weather.gov/points/${a.lat},${a.lon}`,'forecast',()=>nwsWeather(a.id),(v,s)=>{a.weather=weatherRows(v);s.issuedAt=v.issuedAt;s.note='Coastal forecast; gusts remain missing if not reported.';}),
   source('Open-Meteo Marine · '+a.name,`https://marine-api.open-meteo.com/v1/marine?latitude=${a.marinePoint[0]}&longitude=${a.marinePoint[1]}&hourly=wave_height,wave_period,wave_direction&timezone=America%2FChicago&forecast_days=7`,'forecast',()=>marineWeather(a.id),(v,s)=>{a.marine=marineRows(v);s.note='Offshore significant wave height and mean period; model issue time not supplied.';}),
   source('Surf Captain · '+a.name,`https://surfcaptain.com/forecast/${a.captainSlug}`,'forecast',async()=>parseCaptain(await request(`https://surfcaptain.com/forecast/${a.captainSlug}`),now),v=>{a.captain=v;}),
   ...a.slugs.map((slug,i)=>{
    const url=surfForecastUrl(slug,date,now);
    return source('Surf-forecast · '+slug,url,'forecast',async()=>parseSurfForecast(await request(url),now),(v,s)=>{a.spots[slug]=v;if(i===0)a.surfForecast=v;s.note='Nearshore open-water swell; all Surf-forecast spots are one forecast provider, not independent model votes.';});
   }),
   source('NOAA tides · '+a.name,`https://tidesandcurrents.noaa.gov/noaatidepredictions.html?id=${a.tide}`,'prediction',async()=>{
    const q=new URLSearchParams({begin_date:date.replaceAll('-',''),end_date:date.replaceAll('-',''),station:a.tide,product:'predictions',datum:'MLLW',time_zone:'lst_ldt',units:'english',interval:'hilo',format:'json',application:'GulfWatch'});
    const v=await request('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?'+q,true,6*HOUR);
    if(!Array.isArray(v.predictions)||!v.predictions.length)throw Error('No tide predictions returned');return v.predictions;
   },v=>{a.tides=v;})
  ]);
  for(const id of ['42035','FPST2','LUIT2','42019'])tasks.push(source('NOAA '+id,`https://www.ndbc.noaa.gov/data/realtime2/${id}.txt`,'observation',async()=>parseObservation(await request(`https://www.ndbc.noaa.gov/data/realtime2/${id}.txt`,false,2*60000),now),(v,s)=>{
   observations.push({id,...v});const relevant=id.startsWith('42')?v.fields.wave:v.fields.wind;
   s.status=relevant?.fresh?'Used':'Stale';s.observedAt=relevant?.at||null;s.note=id.startsWith('42')?'Offshore measurements, not breaking surf.':'Actual coastal wind; evaluated separately from the forecast.';
  }));
  tasks.push(source('NWS Houston/Galveston discussion','https://forecast.weather.gov/product.php?site=HGX&issuedby=HGX&product=AFD&format=CI&version=1&glossary=0','forecast',async()=>{
   const list=await request('https://api.weather.gov/products/types/AFD/locations/HGX',true,10*60000);
   const latest=list['@graph']?.sort((a,b)=>Date.parse(b.issuanceTime)-Date.parse(a.issuanceTime))[0];
   if(!latest?.id||!/^https:\/\/api\.weather\.gov\/products\/[\w-]+$/.test(latest['@id']||''))throw Error('NWS discussion index unavailable');
   const doc=await request(latest['@id'],true,10*60000);
   if(!fresh(doc.issuanceTime,now,18))throw Error('NWS discussion missing or older than 18 hours');
   const paragraphs=String(doc.productText||'').split(/\n\s*\n/).map(x=>x.replace(/\s+/g,' ').trim());
   const relevant=paragraphs.filter(x=>!x.startsWith('-')&&/front|marine|thunder|coast/i.test(x)&&x.length>80).slice(0,4);
   const frontTiming=relevant.flatMap(x=>x.match(/[^.!?]+[.!?]/g)||[x]).find(x=>/coast/i.test(x)&&/morning|afternoon|evening|overnight/i.test(x)&&/front|moving|boundary/i.test(x));
   return {issuedAt:doc.issuanceTime,text:relevant.join('\n\n'),frontTiming:frontTiming?.trim()||null};
  },v=>{discussion=v;}));
  await Promise.all(tasks);
  for(const [label,url] of [['Surfline','https://www.surfline.com/surf-reports-forecasts-cams/united-states/texas/4736286'],['Windy','https://www.windy.com/28.937/-95.293'],['Windguru','https://www.windguru.cz/885268'],['AccuWeather','https://www.accuweather.com/en/us/surfside-beach/77541/hourly-weather-forecast/2144393']])sources.push({label,url,status:'Manual cross-check',kind:'forecast',note:'Not automatically ingested; not counted toward confidence.'});
  return assess({areas,observations,discussion,sources},{date,profile,now:clock()});
 };
}
