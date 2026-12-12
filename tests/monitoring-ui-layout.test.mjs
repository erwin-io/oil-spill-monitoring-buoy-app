import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=(name,ext='html')=>readFileSync('src/app/pages/'+name+'.page.'+ext,'utf8');
test('Home overview ring reports connectivity only, with real counts and direct actions',()=>{
 const html=page('dashboard');
 assert.match(html,/online\/devices\.length\*100/);
 assert.match(html,/Open alerts \(loaded\)/);
 assert.match(html,/routerLink="\/tabs\/readings"/);
 assert.match(html,/Experimental oil checks do not confirm a spill or clean water/);
 assert.doesNotMatch(html,/water quality score/i);
});
test('reading logs put compact filters above results and disclose technical data on demand',()=>{
 const html=page('history');
 assert.match(html,/<details class="filters">/);
 assert.match(html,/<details class="reading-details">/);
 assert.match(html,/trackBy: trackReading/);
 assert.match(html,/Filters apply to loaded readings/);
 assert.match(html,/m\.receivedAt/);
 assert.match(html,/m\.qualityFlags/);
 assert.match(page('history','scss'),/repeat\(4,minmax\(0,1fr\)\)/);
});
test('buoy details preserve truthful missing telemetry, management and all existing navigation',()=>{
 const html=page('device-detail');
 for(const name of ['history','trends','health','config'])assert.ok(html.includes("id,'"+name+"'"));
 assert.match(html,/Not reported/);
 assert.match(html,/latest\?\.schemaVersion\?\?d\.latestMeasurementSchema/);
 assert.match(html,/\(click\)="removeBuoy\(\)"/);
 assert.match(html,/\(click\)="requestTransfer\(\)"/);
 assert.match(html,/\(click\)="invite\(\)"/);
});

test('native Ionic calendar, refresh gesture and profile shortcut are wired',()=>{
 const history=page('history'),home=page('dashboard');
 assert.match(history,/<ion-datetime presentation="date"/);
 assert.doesNotMatch(history,/<input type="date"/);
 assert.match(history,/\(ionRefresh\)="refresh\(\$event\)"/);
 assert.match(history,/qualityFlag\(flag\)/);
 assert.match(home,/routerLink="\/tabs\/profile" class="profile-shortcut"/);
 assert.match(page('alerts'),/notificationTone\(a.severity\)/);
 assert.match(page('alert-detail'),/alertAction\(a.type\)/);
 assert.match(page('trends'),/selected.label/);
});
