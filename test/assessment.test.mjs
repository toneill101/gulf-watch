import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,central,instant,daylight,parseCaptain,parseSurfForecast,parseObservation,surfForecastUrl,createAssessmentProvider,HOUR} from '../assessment.mjs';

const date='2026-12-06',now=instant(date+'T01:00');
function area(id='Freeport',{shift=12,surf=2.9,period=6,wind=13,flat=false}={}) {
 const rows=Array.from({length:24},(_,h)=>({t:date+'T'+String(h).padStart(2,'0')+':00',wind,windDir:h<shift?210:h===shift?300:330,gust:18,wave:flat?.8:4.3-Math.max(0,h-10)*.15,waveDir:155,period,surf:flat?.7:surf-Math.max(0,h-12)*.04,surfLabel:'2-3 ft',summary:''}));
 return {id,weather:rows.map(x=>({...x})),captain:{rows:rows.map(x=>({...x}))},surfForecast:{rows:rows.map(x=>({...x}))},marine:rows,tides:[{t:date+' 07:04',type:'L',v:'-0.276'},{t:date+' 15:47',type:'H',v:'1.862'}]};
}
const input=(areas=[area(),area('Galveston',{surf:2.5})])=>({areas,discussion:{issuedAt:new Date(now-HOUR).toISOString(),text:'Front reaches the coast late morning to early afternoon.'},sources:[],observations:[]});
const run=(x=input(),clock=now,profile='balanced')=>assess(x,{date,profile,now:clock});

test('a late-morning front produces a Texas Street afternoon plan from changing conditions',()=>{
 const r=run();assert.equal(r.decision,'GO');assert.equal(r.plan.area,'Freeport');
 assert.equal(central(new Date(r.plan.start)),date+'T13:00');assert.equal(central(new Date(r.plan.end)),date+'T16:00');
 assert.match(r.plan.location,/Texas Street/);assert.equal(r.confidence,'Moderate');
 assert.match(r.reasons.join(' '),/hour for the change to settle/);
});
test('delaying the front moves the recommendation instead of preserving 1–4 PM',()=>{
 const r=run(input([area('Freeport',{shift:14})]));
 assert.equal(central(new Date(r.plan.start)),date+'T15:00');
 assert.equal(central(new Date(r.plan.end)),date+'T17:00');
 assert.ok(r.plan.end<daylight(date,28.94,-95.29).sunset);
});
test('a dawn offshore session remains possible on a different wind pattern',()=>{
 const r=run(input([area('Freeport',{shift:0})]));assert.equal(r.decision,'GO');
 assert.equal(central(new Date(r.plan.start)),date+'T08:00');
});
test('manageable due-north wind is clean offshore at these southeast-facing beaches',()=>{
 const a=area('Freeport',{shift:0,wind:12});
 for(const rows of [a.weather,a.captain.rows,a.surfForecast.rows])rows.forEach(r=>r.windDir=0);
 const r=run(input([a]));assert.equal(r.decision,'GO');assert.equal(r.plan.windDirection,'N');
});
test('better Galveston surf can win; there is no permanent Surfside preference',()=>{
 const r=run(input([area('Freeport',{surf:1.7}),area('Galveston',{surf:3.3,period:8})]));
 assert.equal(r.plan.area,'Galveston');assert.match(r.plan.location,/Flagship/);
});
test('a jetty-specific forecast advantage can change the starting beach',()=>{
 const a=area();a.spots={'Surfside':{rows:a.surfForecast.rows.map(r=>({...r,rating:0}))},'Surfside-Jetty_1':{rows:a.surfForecast.rows.map(r=>({...r,rating:2}))}};
 const r=run(input([a]));assert.equal(r.plan.location,'Surfside · jetty beach');assert.match(r.reasons.join(' '),/higher rating/);
});
test('equal evidence is a regional tie regardless of area order',()=>{
 const a=area(),b=area('Galveston');
 const r=run(input([a,b])),reverse=run(input([b,a]));
 assert.equal(r.plan.tied,true);assert.equal(reverse.plan.tied,true);
 assert.match(r.summary,/no.*clear regional winner/);
});
test('flat surf and strong forecast wind both produce NO GO',()=>{
 const flat=run(input([area('Freeport',{flat:true})])),wind=run(input([area('Freeport',{wind:25})]));
 assert.equal(flat.decision,'NO GO');assert.match(flat.reasons.join(' '),/breaking surf stays below 1.5 ft/);
 assert.equal(wind.decision,'NO GO');assert.match(wind.reasons.join(' '),/wind reaches 25 mph/);
});
test('missing weather or all missing forecasts remain unavailable',()=>{
 const a=area();a.weather=[];
 assert.equal(run(input([a])).decision,'UNAVAILABLE');
 assert.equal(run(input([])).decision,'UNAVAILABLE');
});
test('a missing breaking-surf source cannot become an unconditional GO',()=>{
 const a=area();a.captain=null;const r=run(input([a]));
 assert.equal(r.decision,'CONDITIONAL');assert.equal(r.plan.breakingSurf,null);assert.equal(r.confidence,'Low');
});
test('unverified front guidance reduces confidence and makes the trip conditional',()=>{
 const x=input();x.discussion=null;const r=run(x);
 assert.equal(r.decision,'CONDITIONAL');assert.equal(r.confidence,'Low');
});
test('strong observed Freeport wind downgrades a near-term plan but cannot veto an afternoon from midnight',()=>{
 const x=input([area()]);const stamp=instant(date+'T12:00');
 x.observations=[{id:'FPST2',fields:{wind:{value:22,at:new Date(stamp).toISOString(),fresh:true},gust:{value:28,at:new Date(stamp).toISOString(),fresh:true}}}];
 assert.equal(run(x,stamp).decision,'CONDITIONAL');
 x.observations[0].fields.gust.value=35;assert.equal(run(x,stamp).decision,'NO GO');
 x.observations[0].fields.wind.at=new Date(now).toISOString();
 assert.equal(run(x,now).decision,'GO');
});
test('a stale wind observation near launch cannot establish a confirmed clean window',()=>{
 const x=input([area()]);x.observations=[{id:'FPST2',fields:{wind:{value:10,at:new Date(now-5*HOUR).toISOString(),fresh:false}}}];
 assert.equal(run(x,instant(date+'T12:00')).decision,'CONDITIONAL');
});
test('a fresh sharply fading buoy near launch downgrades the drive without equating offshore height to breakers',()=>{
 const clock=instant(date+'T12:00'),at=new Date(clock).toISOString(),x=input([area()]);
 x.observations=[{id:'FPST2',fields:{wind:{value:12,at,fresh:true}}},{id:'42035',fields:{wave:{value:1.5,at,fresh:true}},trend:{change:-.5}}];
 const r=run(x,clock);assert.equal(r.decision,'CONDITIONAL');assert.match(r.reasons.join(' '),/not a Surfside surf measurement/);
});
test('thunderstorms during the whole useful daylight period prevent a GO',()=>{
 const a=area();a.weather.forEach(r=>r.summary='Showers And Thunderstorms');
 assert.equal(run(input([a])).decision,'NO GO');
});
test('all session ends precede sunset and a late-day request cannot reuse the afternoon',()=>{
 const r=run();assert.ok(r.plan.end<r.plan.sunset-14*60000);
 const late=run(input(),instant(date+'T16:00'));assert.equal(late.decision,'NO GO');
});
test('Central conversion and sunset work in CST and CDT',()=>{
 assert.equal(new Date(instant('2026-12-06T13:00')).toISOString(),'2026-12-06T19:00:00.000Z');
 assert.equal(new Date(instant('2026-07-06T13:00')).toISOString(),'2026-07-06T18:00:00.000Z');
 assert.equal(central(new Date(daylight(date,28.94,-95.29).sunset)),date+'T17:23');
});
test('72-hour links switch by selected date and include the correct supplied break slug',()=>{
 assert.equal(surfForecastUrl('Surfside-Jetty_1',date,now),'https://www.surf-forecast.com/breaks/Surfside-Jetty_1/forecasts/latest');
 assert.match(surfForecastUrl('Galveston_Sixtyfirst-Street','2026-12-10',now),/latest\/six_day$/);
});

// A small public Nuxt fixture preserves the provider's actual indirection and
// local-clock timestamp convention, which must not shift six hours in winter.
function captainFixture() {
 const values=[];function ref(v){const i=values.length;values.push(null);values[i]=Array.isArray(v)?v.map(ref):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,ref(x)])):v;return i;}
 ref({'forecast-surfside-beach-texas':{updated:'Dec 5, 2026 @ 7:10pm',error:false,user_blocked_until:false,timeline:{timestamp:'1796450400',time:['12pm','1pm'],date:['12/6','12/6'],wvhtVals:[2.91,2.88],wvhtText:['2-3+ ft','2-3+ ft'],condDesc:['clean','clean'],wind:['WNW 11 mph','NW 11 mph'],swell:{swell1:['4.1 ft @ 6sec - SSE 161&deg;','4 ft @ 6sec - SSE 161&deg;']}}}});
 return '<script id="__NUXT_DATA__" type="application/json">'+JSON.stringify(values)+'</script>';
}
test('Surf Captain parsing preserves local hours and separates breaking surf from swell',()=>{
 const r=parseCaptain(captainFixture(),now);
 assert.equal(r.rows[0].t,date+'T12:00');assert.equal(r.rows[1].t,date+'T13:00');
 assert.equal(r.rows[0].surf,2.91);assert.equal(r.rows[0].wave,4.1);assert.equal(r.rows[0].period,6);
 assert.equal(r.issuedAt,'2026-12-06T01:10:00.000Z');
 assert.throws(()=>parseCaptain(captainFixture(),now+48*HOUR),/older than/);
});
test('Surf-forecast parser uses date colspans and converts the metric source attributes',()=>{
 const html='<p>Issued: <b>5&thinsp;pm 05 Dec 2026</b></p><table>'+[
  '<tr data-row="days"><td data-date="2026-12-06" colspan="1"></td></tr>',
  '<tr data-row="time"><td data-hour="15">3 PM</td></tr>',
  '<tr data-row="swell"><td><div data-height="1.0"></div><div>SE</div><div class="forecast-table__swell-period">6</div></td></tr>',
  '<tr data-row="wind"><td><div data-speed="18.0"></div><div class="wind-icon__letters">NNW</div></td></tr>'
 ].join('')+'</table>';
 const r=parseSurfForecast(html,now);assert.equal(r.rows[0].t,date+'T15:00');
 assert.ok(Math.abs(r.rows[0].wave-3.28084)<.001);assert.ok(Math.abs(r.rows[0].wind-11.18468)<.001);
 assert.equal(r.rows[0].kind,'nearshore open-water swell');
 assert.throws(()=>parseSurfForecast('<html>Access denied</html>',now),/issue time/);
});
test('buoy periods use their own timestamp; missing current periods and six-hour trends stay explicit',()=>{
 const raw='#YY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD PRES ATMP WTMP\n# units\n2026 12 06 05 40 160 5 6 0.8 MM 4.1 156 1010 21 19\n2026 12 06 05 20 160 6 7 0.8 6 4.1 144 1010 21 19\n2026 12 05 23 40 150 4 5 1.4 7 4.1 150 1010 21 19';
 const r=parseObservation(raw,now);
 assert.equal(r.fields.period.value,6);assert.match(r.fields.period.at,/05:20/);assert.match(r.fields.wave.at,/05:40/);
 assert.equal(r.trend.label,'falling');assert.equal(r.fields.wave.fresh,true);
 assert.equal(parseObservation(raw,now+8*HOUR).fields.wave.fresh,false);
});
test('invalid dates and profiles are rejected before any network operation',async()=>{
 let requests=0;const p=createAssessmentProvider({clock:()=>now,fetchImpl:()=>{requests++;throw Error('unexpected');}});
 await assert.rejects(p('https://example.com'),/forecast date/);await assert.rejects(p(date,'anything'),/profile/);
 assert.equal(requests,0);
});
test('individual provider failures are disclosed and cannot count as retrieved breaking-surf evidence',async()=>{
 const a=area(),weather={issuedAt:new Date(now-HOUR).toISOString(),hourly:{time:a.weather.map(r=>r.t),wind_speed_10m:a.weather.map(r=>r.wind),wind_direction_10m:a.weather.map(r=>r.windDir),wind_gusts_10m:a.weather.map(r=>r.gust)}};
 const marine={hourly:{time:a.marine.map(r=>r.t),wave_height:a.marine.map(r=>r.wave/3.28084),wave_period:a.marine.map(r=>r.period),wave_direction:a.marine.map(r=>r.waveDir)}};
 const p=createAssessmentProvider({clock:()=>now,nwsWeather:async()=>weather,marineWeather:async()=>marine,fetchImpl:async()=>new Response('Not available',{status:403})});
 const r=await p(date);assert.equal(r.decision,'CONDITIONAL');assert.equal(r.confidence,'Low');assert.equal(r.plan.breakingSurf,null);
 assert.ok(r.sources.filter(s=>s.label.startsWith('Surf Captain')).every(s=>s.status==='Unavailable'));
 assert.ok(r.sources.filter(s=>s.label.startsWith('Open-Meteo')).every(s=>!s.url.includes('undefined')));
 assert.equal(r.sources.find(s=>s.label==='Windy').status,'Manual cross-check');
});
