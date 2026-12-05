import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeNwsWeather,createNwsWeatherProvider} from '../nws-weather.mjs';
const now=Date.parse('2026-12-05T14:30:00Z');
function fixture(){return {properties:{updateTime:'2026-12-05T12:20:00Z',periods:[{startTime:'2026-12-05T08:00:00-06:00',endTime:'2026-12-05T09:00:00-06:00',isDaytime:true,windSpeed:'15 mph',windDirection:'SE',temperature:70,temperatureUnit:'F'},{startTime:'2026-12-05T18:00:00-06:00',endTime:'2026-12-05T19:00:00-06:00',isDaytime:false,windSpeed:'5 to 10 mph',windDirection:'NNW',temperature:20,temperatureUnit:'C'}]}};}
function grid(){const field=(value,uom)=>({uom,values:[{validTime:'2026-12-05T08:00:00-06:00/PT12H',value}]});return {properties:{updateTime:'2026-12-05T12:20:00Z',windSpeed:field(20,'wmoUnit:km_h-1'),windDirection:field(140,'wmoUnit:degree_(angle)'),windGust:field(30,'wmoUnit:km_h-1'),temperature:field(20,'wmoUnit:degC')}};}
test('NWS grid winds and gusts convert to mph and match local forecast hours',()=>{
 const r=normalizeNwsWeather(fixture(),grid(),now);
 assert.deepEqual(r.hourly.time,['2026-12-05T08:00','2026-12-05T18:00']);
 assert.ok(Math.abs(r.hourly.wind_speed_10m[0]-12.4274)<.001);
 assert.ok(Math.abs(r.hourly.wind_gusts_10m[0]-18.6411)<.001);
 assert.equal(r.hourly.wind_direction_10m[0],140);
 assert.equal(r.hourly.temperature_2m[0],68);
 assert.deepEqual(r.hourly.is_day,[1,0]);
});
test('an unavailable gust feed keeps gusts null while hourly winds remain usable',()=>{
 const r=normalizeNwsWeather(fixture(),null,now);
 assert.deepEqual(r.hourly.wind_gusts_10m,[null,null]);
 assert.deepEqual(r.hourly.wind_speed_10m,[15,10]);
 assert.deepEqual(r.hourly.wind_direction_10m,[135,337.5]);
 assert.deepEqual(r.hourly.temperature_2m,[70,68]);
});
test('old grid values cannot overwrite a current hourly forecast',()=>{
 const g=grid();g.properties.updateTime='2026-12-01T12:00:00Z';
 const r=normalizeNwsWeather(fixture(),g,now);
 assert.equal(r.hourly.wind_speed_10m[0],15);
 assert.equal(r.hourly.wind_gusts_10m[0],null);
});
test('expired or stale forecasts cannot be presented as current fallback data',()=>{
 assert.throws(()=>normalizeNwsWeather(fixture(),grid(),now+48*3600000),/stale/);
 const expired=fixture();expired.properties.periods=expired.properties.periods.slice(0,1);
 assert.throws(()=>normalizeNwsWeather(expired,null,Date.parse('2026-12-05T17:00:00Z')),/expired/);
});
test('unknown speed and direction values remain missing',()=>{
 const f=fixture();f.properties.periods[0].windSpeed='unknown';f.properties.periods[0].windDirection='VRB';
 const r=normalizeNwsWeather(f,null,now);
 assert.equal(r.hourly.wind_speed_10m[0],null);assert.equal(r.hourly.wind_direction_10m[0],null);
});
test('repeated clients share cached official requests and refresh forecasts after 15 minutes',async()=>{
 let count=0,time=now;
 const provider=createNwsWeatherProvider(async url=>{count++;await Promise.resolve();return {ok:true,json:async()=>url.includes('/points/')?{properties:{forecastHourly:'https://api.weather.gov/gridpoints/HGX/66,59/forecast/hourly',forecastGridData:'https://api.weather.gov/gridpoints/HGX/66,59'}}:url.endsWith('/hourly')?fixture():grid()};},()=>time);
 const [a,b]=await Promise.all([provider('Freeport'),provider('Freeport')]);
 assert.equal(count,3);assert.deepEqual(a,b);assert.equal(a.source,'NWS');
 await provider('Freeport');assert.equal(count,3);
 time+=16*60000;await provider('Freeport');assert.equal(count,5);
});
test('hourly-only recovery succeeds if the gust-grid endpoint fails',async()=>{
 const provider=createNwsWeatherProvider(async url=>{if(!url.includes('/points/')&&!url.endsWith('/hourly'))throw Error('Grid unavailable');return {ok:true,json:async()=>url.includes('/points/')?{properties:{forecastHourly:'https://api.weather.gov/gridpoints/HGX/66,59/forecast/hourly',forecastGridData:'https://api.weather.gov/gridpoints/HGX/66,59'}}:fixture()};},()=>now);
 const r=await provider('Freeport');assert.equal(r.hourly.wind_speed_10m[0],15);assert.equal(r.hourly.wind_gusts_10m[0],null);
});
test('a returned URL outside the official HGX forecast API is rejected',async()=>{
 let count=0;const provider=createNwsWeatherProvider(async()=>{count++;return {ok:true,json:async()=>({properties:{forecastHourly:'https://example.com/private',forecastGridData:'https://api.weather.gov/gridpoints/HGX/66,59'}})};},()=>now);
 await assert.rejects(provider('Freeport'),/Unexpected/);assert.equal(count,1);
 await assert.rejects(provider('Unknown'),/Unknown forecast area/);
});
