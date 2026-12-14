import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=(name,ext='html')=>readFileSync('src/app/pages/'+name+'.page.'+ext,'utf8');
test('Home overview ring reports connectivity only, with real counts and direct actions',()=>{
 const html=page('dashboard');
 assert.match(html,/online\/devices\.length\*100/);
 assert.match(html,/partialAlertCount\?'Open alerts shown':'Open alerts'/);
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

test('network overview uses a shared indicator, count and label column for all three metrics',()=>{
 const html=page('dashboard'),css=page('dashboard','scss');
 assert.equal((html.match(/class="hero-metric"/g)||[]).length,3);
 assert.match(html,/<a class="hero-metric" routerLink="\/tabs\/alerts"><span class="hero-dot alert-dot"/);
 assert.match(css,/\.hero-metric\{grid-column:1\/-1;display:grid;grid-template-columns:8px 3\.5ch minmax\(0,1fr\)/);
 assert.match(css,/font-variant-numeric:tabular-nums/);
 assert.match(css,/grid-template-columns:subgrid/);
});

test('standard notification inbox, device cards and short-ID onboarding',()=>{
 const inbox=page('alerts'),devices=page('devices'),add=page('add-device'),home=page('dashboard');
 assert.doesNotMatch(inbox,/inbox-summary|Stay informed|Open incidents/);
 assert.match(inbox,/<ion-list/);assert.match(inbox,/<ion-item button/);assert.match(inbox,/unread-dot/);
 assert.match(devices,/class="panel buoy-card"/);assert.match(devices,/class="buoy-grid"/);
 const presentation='oilPresentation(d.latestClassification,d.latestMeasurementSchema,d.latestQualityFlags,d.latestOilSignal) as result';
 assert.ok(devices.includes(presentation)&&home.includes(presentation));
 assert.match(devices,/class="result-pill" \[attr.data-tone\]="result.tone"/);
 assert.match(add,/scan-illustration/);assert.match(add,/Enter buoy ID manually/);assert.match(add,/useManualCode\(\)/);
 assert.doesNotMatch(add,/Public QR payload|>Close<|<textarea id="public-qr"/);
 assert.equal((add.match(/aria-label="Close Add Device"/g)||[]).length,1);
});

test('requested blue headers, standalone filter and capability-aware buoy detail',()=>{
 for(const name of ['devices','alerts','add-device'])assert.match(page(name),/<ion-toolbar color="primary">/);
 assert.match(page('devices'),/class="classification-filter"/);
 assert.doesNotMatch(page('devices'),/class="panel classification-filter"/);
 const detail=page('device-detail');
 assert.doesNotMatch(detail,/telemetry-grid|batteryPercent|<h2>Device status<\/h2>/);
 assert.match(detail,/\*ngIf="d.signalStrengthDbm!=null"/);
 assert.match(detail,/connectivity\(d\)/);assert.match(detail,/d.lastSeenAt/);
});

test('app refresh and actual buoy contact have distinct labels; buoy selection is searchable Ionic UI',()=>{
 const home=page('dashboard'),history=page('history');
 assert.match(home,/Last buoy contact/);assert.match(home,/lastBuoyContact/);
 assert.match(home,/App data updated/);assert.doesNotMatch(home,/Not online|Update available|Synced/);
 assert.match(home,/<span class="metric-label">Offline/);
 assert.match(history,/<ion-modal class="buoy-picker-modal"/);
 assert.match(history,/Search buoy name or ID/);assert.match(history,/let d of matchingBuoys/);
 assert.match(history,/selectBuoy\(d.id\)/);assert.doesNotMatch(history,/<select\b/);
});
