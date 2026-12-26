import test from 'node:test';
import assert from 'node:assert/strict';
import {validZone,localClock,firstDate,isDue,nextDate} from '../src/reminders.js';
test('daily reminder calendar honors IANA zone and starts tomorrow when enabled after time',()=>{
 assert.equal(validZone('Europe/Madrid'),true);assert.equal(validZone('UTC'),true);assert.equal(validZone('fake/zone'),false);assert.equal(validZone('+04:00'),false);
 const t=Date.parse('2026-12-26T07:59:00Z');assert.deepEqual(localClock(t,'Europe/Madrid'),{date:'2026-12-26',time:'08:59'});
 assert.equal(firstDate(t,'UTC','08:00'),'2026-12-26');
 assert.equal(firstDate(t,'Europe/Madrid','08:00'),'2026-12-27');
 assert.equal(isDue(t,'UTC','2026-12-26','08:00'),null);
 assert.equal(isDue(t+60000,'UTC','2026-12-26','08:00'),'2026-12-26');
 assert.equal(nextDate('2026-12-31'),'2027-01-01');
});
test('DST repeated minute maps to the same local date; skipped minute becomes due after gap',()=>{
 const first=Date.parse('2026-11-01T05:30:00Z'),second=Date.parse('2026-11-01T06:30:00Z');
 assert.equal(isDue(first,'America/Toronto','2026-11-01','01:30'),'2026-11-01');assert.equal(isDue(second,'America/Toronto','2026-11-01','01:30'),'2026-11-01');
 const spring=Date.parse('2026-03-08T07:00:00Z');assert.equal(isDue(spring,'America/Toronto','2026-03-08','02:30'),'2026-03-08');
});
