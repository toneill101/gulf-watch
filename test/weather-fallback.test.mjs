import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

test('hosted forecast requests recover from a provider 429 and stop repeating rate-limited requests',async()=>{
 const realFetch=globalThis.fetch,createServer=http.createServer,oldPort=process.env.PORT;
 const now=new Date(),start=new Date(Math.floor(+now/3600000)*3600000),end=new Date(+start+3600000);
 const hourly={properties:{updateTime:now.toISOString(),periods:[{startTime:start.toISOString(),endTime:end.toISOString(),isDaytime:true,windSpeed:'10 mph',windDirection:'NW',temperature:70,temperatureUnit:'F'}]}};
 let primaryRequests=0,server;
 globalThis.fetch=async url=>{
  const u=new URL(url);
  if(u.hostname==='api.open-meteo.com'){primaryRequests++;return new Response('Daily API request limit exceeded',{status:429});}
  if(u.hostname==='api.weather.gov'){
   const payload=u.pathname.startsWith('/points/')?{properties:{forecastHourly:'https://api.weather.gov/gridpoints/HGX/66,59/forecast/hourly',forecastGridData:'https://api.weather.gov/gridpoints/HGX/66,59'}}:u.pathname.endsWith('/hourly')?hourly:{properties:{updateTime:now.toISOString()}};
   return Response.json(payload);
  }
  if(u.hostname==='gisweb.glo.texas.gov')return Response.json({features:[{attributes:{}}]});
  throw Error('Unexpected upstream request: '+u.hostname);
 };
 http.createServer=(...args)=>(server=createServer(...args));process.env.PORT='0';
 try{
  await import('../server.mjs');
  if(!server.listening)await new Promise(resolve=>server.once('listening',resolve));
  http.createServer=createServer;
  const origin='http://127.0.0.1:'+server.address().port;
  const weatherUrl=area=>'https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:area==='Freeport'?'28.94':'29.275',longitude:area==='Freeport'?'-95.29':'-94.81',hourly:'wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,is_day',timezone:'America/Chicago',forecast_days:'7',wind_speed_unit:'mph',temperature_unit:'fahrenheit'});
  for(const area of ['Freeport','Galveston','Freeport']){
   const response=await realFetch(origin+'/api?url='+encodeURIComponent(weatherUrl(area)));
   assert.equal(response.status,200);const data=await response.json();
   assert.equal(data.source,'NWS');assert.equal(data.fallbackReason,'Open-Meteo weather HTTP 429');
   assert.equal(data.hourly.wind_speed_10m[0],10);assert.equal(data.hourly.wind_direction_10m[0],315);
   assert.equal(data.hourly.wind_gusts_10m[0],null);
  }
  assert.equal(primaryRequests,1,'the same blocked weather host must not be hit on every refresh');
  const rejected=await realFetch(origin+'/api?url='+encodeURIComponent('https://example.com/private'));
  assert.equal(rejected.status,403);
 }finally{
  http.createServer=createServer;globalThis.fetch=realFetch;
  if(oldPort===undefined)delete process.env.PORT;else process.env.PORT=oldPort;
  if(server)await new Promise(resolve=>server.close(resolve));
 }
});
