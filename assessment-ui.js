(() => {
 'use strict';
 const el=id=>document.getElementById(id),TZ='America/Chicago';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=(x,d=1)=>typeof x==='number'&&Number.isFinite(x)?x.toFixed(d):'unavailable';
 const clock=t=>new Date(t).toLocaleTimeString('en-US',{timeZone:TZ,hour:'numeric',minute:'2-digit'});
 const stamp=t=>t?new Date(t).toLocaleString('en-US',{timeZone:TZ,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' CT':'unavailable';
 const dateNow=()=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const compass=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
 const bearing=v=>Number.isFinite(v)?compass[Math.round(v/22.5)%16]:'unavailable';
 let generation=0,controller=null,last=null;
 function options() {
  const today=dateNow(),selected=el('adviceDate').value;
  el('adviceDate').innerHTML=Array.from({length:7},(_,i)=>{
   const d=new Date(today+'T12:00Z');d.setUTCDate(d.getUTCDate()+i);const v=d.toISOString().slice(0,10);
   return `<option value="${v}">${d.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'})}</option>`;
  }).join('');
  if([...el('adviceDate').options].some(o=>o.value===selected))el('adviceDate').value=selected;
 }
 function render(a) {
  last=a;el('adviceStatus').textContent=`Updated ${stamp(a.generatedAt)} · ${a.confidence} confidence · ${el('profile').selectedOptions[0].textContent}`;
  const p=a.plan;
  const active=p&&['GO','CONDITIONAL'].includes(a.decision);
  const verdict=a.decision==='GO'?'GO':a.decision==='CONDITIONAL'?'CHECK BEFORE DRIVING':a.decision==='NO GO'?'NO GO':'ASSESSMENT UNAVAILABLE';
  const plan=p?`<div class="advice-plan"><div><div class="eyebrow muted">${active?'Where to start':'Forecast candidate — current evidence overrides this plan'}</div><h3>${esc(p.location)}</h3>${p.tied?'<p class="muted">Similar regional options; no clear winner.</p>':''}</div><div><div class="eyebrow muted">${active?'Target session':'Candidate hours'}</div><p class="advice-time">${clock(p.start)}–${clock(p.end)} CT</p><p>${active?'Arrive around '+clock(p.arrival)+' CT · ':''}Sunset ${clock(p.sunset)} CT</p></div></div><p class="advice-metrics">${p.breakingSurf?'Surf Captain breaking-surf forecast: <b>'+esc(p.breakingSurf)+'</b>':'Breaking-surf size unverified'} · primary swell ${p.period}s · coastal wind about ${p.wind} mph ${esc(p.windDirection)}${p.gust!==null?', gust '+p.gust+' mph':'; gusts unavailable'}</p>`:'';
  const comparisons=a.comparisons?.map(c=>`<tr><td>${esc(c.area==='Freeport'?'Surfside / Freeport':'Galveston')}</td><td>${c.window?clock(c.window.start)+'–'+clock(c.window.end)+' CT':'No qualifying session'}</td><td>${c.window&&c.window.surf!==null?number(c.window.surf)+' ft':'Unavailable'}</td><td>${c.window?number(c.window.wind,0)+' mph · '+number(c.window.period,0)+'s':'—'}</td></tr>`).join('');
  const sourceRows=(a.sources||[]).map(s=>`<tr><td><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a><br><small>${esc(s.kind)}</small></td><td>${esc(s.status)}</td><td>${s.observedAt?'Observed '+stamp(s.observedAt):s.issuedAt?'Issued '+stamp(s.issuedAt):s.retrievedAt?'Retrieved '+stamp(s.retrievedAt):'Not ingested'}<br><small>${esc(s.note)}</small></td></tr>`).join('');
  const observationRows=(a.observations||[]).filter(o=>o.id!=='42019').map(o=>{
   const f=o.fields,metric=(key,suffix,d=1)=>f[key]?`${number(f[key].value,d)}${suffix} <small>(${stamp(f[key].at)}${f[key].fresh?'':' · STALE'})</small>`:'unavailable';
   return `<li><b>${esc(o.id)}</b>: ${o.id==='42035'?`${metric('wave',' ft offshore')}; dominant period ${metric('period','s',0)}; wave direction ${f.waveDir?bearing(f.waveDir.value)+' <small>('+stamp(f.waveDir.at)+(f.waveDir.fresh?'':' · STALE')+')</small>':'unavailable'}. ${o.trend?'Six-hour trend: '+esc(o.trend.label)+' ('+Math.round(o.trend.change*100)+'%; '+stamp(o.trend.from)+' → '+stamp(o.trend.to)+').':''}`:`wind ${f.windDir?bearing(f.windDir.value):'direction unavailable'} ${metric('wind',' mph',0)}, gust ${metric('gust',' mph',0)}.`}</li>`;
  }).join('');
  el('adviceBody').innerHTML=`<div class="row"><p class="advice-verdict ${a.decision==='GO'?'good':a.decision==='NO GO'?'poor':'fair'}">${esc(verdict)}</p><span class="pill">${esc(a.confidence)} confidence</span></div><p>${esc(a.summary)}</p>${plan}<details class="advice-explanation" style="margin:12px 0"><summary>Why this plan &amp; what could change it</summary><div class="advice-columns"><div><h3>Why this plan</h3><ul>${a.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')}</ul></div><div><h3>What could change the call</h3><ul>${a.watch.map(x=>'<li>'+esc(x)+'</li>').join('')}</ul>${a.tides?`<p><b>NOAA ${esc(a.tides.station)} tides:</b> ${a.tides.events.length?a.tides.events.map(t=>`${t.type==='L'?'Low':'High'} ${esc(t.t.slice(11))} CT (${number(Number(t.v))} ft MLLW)`).join(' · '):'Unavailable for this date'}. Regional predictions; local bars can differ.</p>`:''}</div></div></details><details><summary>Observed conditions, regional comparison &amp; source checks</summary><p class="tiny muted">Observations describe their own timestamps, not the planned session. Future conditions below are forecasts. All timestamps in this assessment are Central Time.</p><ul>${observationRows||'<li>No usable observations retrieved.</li>'}</ul><div class="tablewrap"><table><thead><tr><th>Region</th><th>Best target</th><th>Mean predicted breaking surf</th><th>Wind / primary period</th></tr></thead><tbody>${comparisons}</tbody></table></div>${a.discussion?`<p><b>NWS discussion issued ${stamp(a.discussion.issuedAt)}</b></p><p class="discussion-text">${esc(a.discussion.text)}</p>`:''}<div class="tablewrap" style="margin-top:12px"><table class="advice-sources"><thead><tr><th>Source</th><th>Status</th><th>Timestamp / limitation</th></tr></thead><tbody>${sourceRows}</tbody></table></div><p class="tiny muted">Assessment combines available public Surf Captain and Surf-forecast data, NWS coastal forecasts/discussion, NOAA observations and tides, and Open-Meteo offshore forecasts. Surfline, Windy, Windguru and AccuWeather remain manual cross-checks. Different spots from one provider are not independent model votes. Location advice uses regional conditions and local starting-point rules, not a forecast of individual sandbars.</p></details>${active?'<button id="inspectAdvice" class="primary" style="margin-top:12px">Inspect target hours</button>':''}`;
  if(active)el('inspectAdvice').onclick=()=>{
   const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(p.start)).map(x=>[x.type,x.value]));
   choose(p.area==='Freeport'?'surf':'flag',`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`);el('detailTitle').scrollIntoView({behavior:'smooth'});
  };
 }
 async function refreshAdvice() {
  const id=++generation;controller?.abort();options();
  if(typeof mode!=='undefined'&&mode==='demo') {el('adviceStatus').textContent='DEMO MODE · Live assessment paused';el('adviceBody').textContent='Return to live forecasts for a real session recommendation.';return;}
  const date=el('adviceDate').value,profile=el('profile').value;controller=new AbortController();
  el('adviceStatus').textContent='Checking surf forecasts, coastal wind, observations, front guidance and tides…';
  el('adviceRefresh').disabled=true;el('adviceBody').setAttribute('aria-busy','true');
  // A previous day's recommendation must not remain visible during date changes.
  el('adviceBody').textContent='Building the session assessment…';
  try {
   const r=await fetch('/api/assessment?'+new URLSearchParams({date,profile}),{cache:'no-store',signal:controller.signal});
   const a=await r.json();if(!r.ok||a.error)throw Error(a.error||'Assessment request failed');
   if(id===generation)render(a);
  } catch(e) {
   if(id===generation&&e.name!=='AbortError') {el('adviceStatus').textContent='Assessment unavailable';el('adviceBody').textContent='Could not build a fresh recommendation: '+e.message+'. The raw model scores below do not replace a verified assessment.';}
  } finally {if(id===generation){el('adviceRefresh').disabled=false;el('adviceBody').setAttribute('aria-busy','false');}}
 }
 window.refreshAssessment=refreshAdvice;
 el('adviceDate').addEventListener('change',refreshAdvice);el('adviceRefresh').addEventListener('click',refreshAdvice);
 el('profile').addEventListener('change',refreshAdvice);el('demo').addEventListener('click',refreshAdvice);
 options();refreshAdvice();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(!last||Date.now()-Date.parse(last.generatedAt)>10*60000))refreshAdvice();});
})();
