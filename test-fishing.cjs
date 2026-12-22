const assert=require('node:assert/strict');
const f=require('./fishing-edition.js'),sun=require('./suncalc.js');
const rec={id:'catch-123456',date:'2026-12-22',time:'09:45',species:'Spigola',technique:'Spinning',spot:'Capitana',lure:'Minnow',weather:'mare calmo',notes:'',trip:'',weight:2.5,length:45,depth:3,lat:39.194,lon:9.32,photo:'',outcome:'Rilasciato'};
assert(f.validate([rec]));assert(!f.validate([rec,rec]));assert(!f.validate([{...rec,lat:null}]));assert(!f.validate([{...rec,photo:'data:image/svg+xml;base64,abc'}]));assert(!f.validate([{...rec,date:'2026-02-31'}]));
assert.equal(f.summarize([rec]).weight,2.5);assert.equal(f.summarize([rec]).hours[0][0],'09:00–12:00');assert.equal(f.season('2026-12-22'),'Inverno');
for(const [date,hours] of [['2026-12-22',24],['2027-03-28',23],['2027-10-31',25]]){const c=f.lunarCalendar(sun,date,39.194,9.32);assert.equal((c.end-c.start)/3600000,hours);assert(c.events.length>=3);assert(c.events.every(e=>e.end>c.start&&e.start<c.end));assert(c.events.every(e=>e.end-e.start===(['upper','lower'].includes(e.kind)?7200000:3600000)));assert(c.illum>=0&&c.illum<=1);}
console.log('PASS: archive validation, stats, solunar, DST');

const winter=f.solarTimes(sun,'2026-12-22',39.203,9.304),summer=f.solarTimes(sun,'2027-06-22',39.203,9.304),west=f.solarTimes(sun,'2026-12-22',40.559,8.316);
assert.notEqual(winter.alba,summer.alba);
assert.notEqual(winter.tramonto,summer.tramonto);
assert.notEqual(winter.alba,west.alba);
assert.equal(f.forecastDate('2026-12-31','1'),'2027-01-01');
assert.equal(f.forecastDate('2026-12-22','6'),'2026-12-28');
console.log('PASS: day/zone changes, solar hours, year rollover',winter.alba,winter.tramonto,summer.alba,summer.tramonto,west.alba,west.tramonto);
