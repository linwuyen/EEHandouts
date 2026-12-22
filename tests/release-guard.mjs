import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, delimiter } from 'node:path';
import { spawnSync } from 'node:child_process';

const verify=readFileSync('.github/workflows/verify.yml','utf8');
const publish=readFileSync('.github/workflows/publish-verified.yml','utf8');
const smoke=readFileSync('tests/smoke.mjs','utf8');
assert.ok(readFileSync('package.json','utf8').includes('tests/content-contracts.mjs'),'Course content count must be regression checked');
assert.ok(readFileSync('package.json','utf8').includes('tests/accessibility-smoke.mjs'),'Accessibility keyboard/labels smoke must run in CI');
const pkg=JSON.parse(readFileSync('package.json','utf8'));
const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
const upperHtml=readFileSync('index.html','utf8');
const middleHtml=readFileSync('middle.html','utf8');
const advancedHtml=readFileSync('advanced.html','utf8');
assert.ok(upperHtml.includes('href="./advanced.html"')&&middleHtml.includes('href="./advanced.html"'),
  'Advanced lab link must exist on both original volumes');
assert.ok(advancedHtml.includes('./advanced-models.js')&&advancedHtml.includes('./advanced-app.js'),
  'Advanced page must load model and viewer code');
assert.ok(pkg.scripts['test:ci'].includes('tests/advanced-engineering.mjs'),
  'Advanced engineering model regression must be required');
assert.ok(pkg.scripts['test:browser'].includes('tests/advanced-smoke.mjs'),
  'Advanced Chromium UI regression must be required');
assert.ok(readFileSync('tests/cross-browser.mjs','utf8').includes("['pfc','llc','psfb','loop','timing','nonideal','zvs']"),
  'Keep all seven advanced models in WebKit/Firefox regression');
const sourceViewer=readFileSync('source-viewer.js','utf8');
const pdfBuildScript=readFileSync('scripts/prepare-pdfjs.sh','utf8');
assert.ok(sourceViewer.includes("'./vendor/pdfjs/'"),'PDF.js browser runtime must use local assets');
assert.ok(!sourceViewer.includes('cdnjs.cloudflare.com'),'PDF.js must not run downloaded CDN code');
assert.ok(pdfBuildScript.includes('openssl dgst -sha512 -binary'),'PDF.js release must have SHA-512 integrity verification');
assert.ok(pdfBuildScript.includes('4.10.38'),'PDF.js version must remain pinned');
assert.ok(verify.includes('run: bash scripts/prepare-pdfjs.sh'),'CI must prepare the same PDF.js artifacts that the deploy uses');
assert.ok(publish.includes('run: bash scripts/prepare-pdfjs.sh'),'Pages must bundle verified PDF.js assets');

assert.ok(pkg.scripts['test:browser'].includes('tests/middle-engineering.mjs'), 'Keep the newer middle-volume DCM engineering regression in the suite');
assert.equal(pkg.scripts['test:cross-browser'],'node tests/cross-browser.mjs && node tests/review-fixes-smoke.mjs --cross-browser && node tests/review-round2-smoke.mjs --cross-browser && node tests/buck-workbench-smoke.mjs --cross-browser && node tests/topology-workbench-smoke.mjs --cross-browser && node tests/applications-workbench-smoke.mjs --cross-browser && node tests/adc-workbench-smoke.mjs --cross-browser && node tests/adc-lessons-smoke.mjs --cross-browser && node tests/opamp-workbench-smoke.mjs --cross-browser && node tests/opamp-course-smoke.mjs --cross-browser && node tests/opamp-diagnosis-smoke.mjs --cross-browser && node tests/opamp-dc-trainer-smoke.mjs --cross-browser && node tests/opamp-assessment-smoke.mjs --cross-browser && node tests/adc-formal-smoke.mjs --cross-browser && node tests/spi-formal-smoke.mjs --cross-browser && node tests/buck-formal-smoke.mjs --cross-browser && node tests/topology-formal-smoke.mjs --cross-browser && node tests/power-firmware-formal-smoke.mjs --cross-browser && node tests/v8-formal-smoke.mjs --cross-browser','Historical cross-browser scripts remain available locally');
for(const file of ['llc-accuracy.mjs','pfc-event-time.mjs','advanced-control-defaults.mjs'])
  assert.ok(pkg.scripts['test:ci'].includes('tests/'+file),'Round2 numerical/event/control regression required: '+file);
assert.ok(pkg.scripts['test:browser'].includes('tests/review-round2-smoke.mjs'),'Round2 Chromium DOM regression required');
assert.ok(verify.includes('npx playwright install --with-deps chromium'));
assert.ok(verify.includes('run: bash scripts/build-site.sh')&&verify.includes('--directory _site'),'Browser tests must run against the published package');
assert.ok(publish.includes("path: '_site'"),'Publish only the built website package');
assert.ok(publish.indexOf('> release-sha.txt')<publish.indexOf('run: bash scripts/build-site.sh')&&publish.indexOf('run: bash scripts/build-site.sh')<publish.indexOf('upload-pages-artifact'),'Stamp the SHA, then build, then upload');
assert.ok(verify.includes('run: npm test'), 'Run all Node contracts and Chromium regressions');
assert.doesNotMatch(verify, /playwright install[^\n]*(?:firefox|webkit)|run: npm run test:cross-browser/,
  'Chromium is the release browser');

const count=(hay,needle)=>hay.split(needle).length-1;
assert.equal(count(smoke,"await run('磁路與 ADC 超出物理模型時拒絕數值'"),1,'Duplicated regression block');
assert.match(verify,/runs-on: ubuntu-24\.04/);
assert.match(publish,/runs-on: ubuntu-24\.04/);
for(const action of ['actions/checkout@v7','actions/setup-node@v7','actions/upload-artifact@v7']) {
  assert.ok(verify.includes(action),'Node24 runtime action missing: '+action);
}
for(const action of ['actions/checkout@v7','actions/configure-pages@v6','actions/upload-pages-artifact@v5','actions/deploy-pages@v5']){
  assert.ok(publish.includes(action),'Node24 runtime publish action missing: '+action);
}
assert.ok(verify.includes('npm ci --ignore-scripts'),'CI must install from committed lockfile');
assert.ok(!verify.includes('npm install --package-lock-only'),'CI must not regenerate lockfile');
assert.ok(publish.includes("workflow_run.conclusion == 'success'"),'Publish must require successful CI');
assert.match(publish,/^\s*queue:\s*max\s*$/m,'Keep all out-of-order verified deployment events pending');
assert.match(publish,/^\s*cancel-in-progress:\s*false\s*$/m,'Older CI completions must not cancel newer deployment');
assert.ok(publish.includes("head_repository.full_name == github.repository"),'Reject foreign workflow runs');
assert.ok(publish.includes("head_branch == 'main'"),'Publish only main');
assert.ok(publish.includes('run: echo "$VERIFIED_SHA" > release-sha.txt'),'Exact SHA stamp must use a real newline, not a literal escaped \\n');
assert.ok(publish.includes("bash scripts/check-published-head.sh"),'Verify public website exact SHA after deploy');
assert.ok(publish.includes("steps.deployment.outcome == 'success'"),'Only verify hosted SHA after an actual successful deployment');
assert.ok(publish.includes("if: steps.final_freshness.outputs.current == 'true'"),'Deploy missing freshness guard');
assert.equal(count(publish,'run: bash scripts/check-verified-head.sh'),2,'Freshness guard must run twice');
assert.equal(lock.lockfileVersion,3);
for (const [name,version] of Object.entries(pkg.devDependencies)){
  assert.equal(lock.packages['node_modules/'+name]?.version,version,'Lockfile drift: '+name);
}
const directory=mkdtempSync(join(tmpdir(),'eehandouts-ci-guard-'));
try{
  const gh=join(directory,'gh');
  writeFileSync(gh,`#!/usr/bin/env bash
set -euo pipefail
if [[ "$1" != "api" || "$2" != "repos/linwuyen/EEHandouts/git/ref/heads/main" ]]; then
  echo "Unexpected mock gh call" >&2; exit 14
fi
if [[ "\${MOCK_GH_FAIL:-0}" == "1" ]]; then exit 42; fi
printf '%s\\n' "$MOCK_REMOTE_SHA"
`);
  chmodSync(gh,0o755);
  const verified='a'.repeat(40);
  function check(remote,shouldFail=false){
    const output=join(directory,'result-'+(remote||'error')+'.txt');
    const result=spawnSync('bash',['scripts/check-verified-head.sh'],{
      encoding:'utf8',env:{...process.env,
        PATH:directory+delimiter+process.env.PATH,
        GITHUB_REPOSITORY:'linwuyen/EEHandouts',
        GITHUB_OUTPUT:output,
        VERIFIED_SHA:verified,
        MOCK_REMOTE_SHA:remote,
        MOCK_GH_FAIL:shouldFail?'1':'0'}
    });
    let txt='';
    try{txt=readFileSync(output,'utf8')}catch(e){}
    return {result,txt};
  }
  let matched=check(verified);
  assert.equal(matched.result.status,0,'Matching main SHA should succeed');
  assert.match(matched.txt,/current=true/);
  let outdated=check('b'.repeat(40));
  assert.equal(outdated.result.status,0,'Stale CI is not a script error; it must skip publishing');
  assert.match(outdated.txt,/current=false/);
  assert.doesNotMatch(outdated.txt,/current=true/);
  let unavailable=check('c'.repeat(40),true);
  assert.notEqual(unavailable.result.status,0,'API failure must prevent deployment');
  assert.doesNotMatch(unavailable.txt,/current=true/);
}finally{rmSync(directory,{recursive:true,force:true})}
// Post-deploy verifier must reject stale/nonexistent public SHA.
const publicationScript=readFileSync('scripts/check-published-head.sh','utf8');
for(const asset of ['workbench/adc-course.html','workbench/ee-adc-course.css'])assert.ok(publicationScript.includes(asset),'ADC lesson published asset required: '+asset);
assert.ok(pkg.scripts['test:ci'].includes('tests/adc-lessons-contracts.mjs'),'ADC source contract required');
assert.ok(pkg.scripts['test:browser'].includes('tests/adc-lessons-smoke.mjs'),'ADC Chromium lesson regression required');
for(const asset of ['workbench/v8-assessment.html','workbench/ee-v8-assessment.js','workbench/assets/learning/assessment-v8.js','workbench/power-firmware-assessment.html','workbench/ee-power-firmware-assessment.js','workbench/assets/learning/power-firmware-assessment.js','workbench/topology-assessment.html','workbench/ee-topology-assessment.js','workbench/buck-assessment.html','workbench/ee-buck-assessment.js','workbench/spi-assessment.html','workbench/ee-spi-assessment.js','workbench/adc-assessment.html','workbench/ee-adc-assessment.js','workbench/ee-opamp-assessment.css'])assert.ok(publicationScript.includes(asset),'ADC assessment asset required: '+asset);
assert.ok(pkg.scripts['test:ci'].includes('tests/adc-formal-contracts.mjs'));
assert.ok(pkg.scripts['test:browser'].includes('tests/adc-formal-smoke.mjs'));
assert.ok(pkg.scripts['test:ci'].includes('tests/spi-formal-contracts.mjs'));
assert.ok(pkg.scripts['test:ci'].includes('tests/buck-formal-contracts.mjs'));
assert.ok(pkg.scripts['test:ci'].includes('tests/topology-formal-contracts.mjs'));
assert.ok(pkg.scripts['test:ci'].includes('tests/power-firmware-formal-contracts.mjs'));
assert.ok(pkg.scripts['test:ci'].includes('tests/v8-formal-contracts.mjs'),'V8 original-source regression is required');
assert.ok(pkg.scripts['test:browser'].includes('tests/v8-formal-smoke.mjs'),'V8 Chromium regression is required');
assert.ok(pkg.scripts['test:cross-browser'].includes('tests/v8-formal-smoke.mjs --cross-browser'),'Historical V8 cross-browser script remains callable');
assert.ok(pkg.scripts['test:browser'].includes('tests/power-firmware-formal-smoke.mjs'));
assert.ok(pkg.scripts['test:cross-browser'].includes('tests/power-firmware-formal-smoke.mjs --cross-browser'));
assert.ok(pkg.scripts['test:browser'].includes('tests/topology-formal-smoke.mjs'));
assert.ok(pkg.scripts['test:cross-browser'].includes('tests/topology-formal-smoke.mjs --cross-browser'));
assert.ok(pkg.scripts['test:browser'].includes('tests/buck-formal-smoke.mjs'));
assert.ok(pkg.scripts['test:browser'].includes('tests/spi-formal-smoke.mjs'));
for(const asset of ['workbench/opamp-assessment.html','workbench/ee-opamp-assessment.js','workbench/ee-opamp-assessment.css','workbench/assets/learning/opamp-assessment.js'])assert.ok(publicationScript.includes(asset),'Missing formal assessment asset '+asset);
assert.ok(pkg.scripts['test:ci'].includes('tests/opamp-assessment-contracts.mjs'),'Formal assessment Node test must run');
assert.ok(pkg.scripts['test:browser'].includes('tests/opamp-assessment-smoke.mjs'),'Formal assessment Chromium smoke must run');
assert.ok(publicationScript.includes('workbench/ee-opamp-dc.css'),'Hosted trainer CSS override must be verified');
assert.ok(publicationScript.includes('release-sha.txt'),'Public artifact SHA marker required');
for(const asset of ['workbench/adc-course.html','workbench/ee-adc-course.css','workbench/opamp-step.html', 'workbench/opamp-sine.html', 'workbench/ee-opamp.js', 'workbench/ee-opamp.css', 'workbench/12_opamp_slew_rate/assets/opamp.js', 'workbench/12_opamp_slew_rate/assets/opamp.css','workbench/adc.html','workbench/ee-adc.js','workbench/index.html','workbench/topology.html','workbench/ee-host.js','workbench/ee-topology-entry.js','workbench/assets/learning/workspace-topology-ui.js','workbench/assets/learning/model-contracts-v1.json','workbench/applications.html','workbench/ee-applications-entry.js','workbench/ee-applications-contract.js','workbench/ee-applications.css','workbench/assets/learning/topology-application-ui.js','workbench/17_power_topology_control/app.js','workbench/17_power_topology_control/style.css'])assert.ok(publicationScript.includes(asset),'Public workbench asset required: '+asset);
const publicationTemp=mkdtempSync(join(tmpdir(),'eehandouts-publication-guard-'));
try{
  const mockCurl=join(publicationTemp,'curl');
  writeFileSync(mockCurl,`#!/usr/bin/env bash
set -euo pipefail
for arg in "$@"; do
  if [[ -n "\${MOCK_MISSING_ASSET:-}" && "$arg" == *"\${MOCK_MISSING_ASSET}"* ]]; then exit 22; fi
  if [[ "$arg" == *"release-sha.txt"* ]]; then printf '%s\\n' "\${MOCK_PUBLISHED_SHA}"; exit 0; fi
done
exit 0
`);
  chmodSync(mockCurl,0o755);
  const verified='c'.repeat(40);
  function checkPublic(returned,missingAsset=''){
    return spawnSync('bash',['scripts/check-published-head.sh'],{encoding:'utf8',env:{
      ...process.env,PATH:publicationTemp+delimiter+process.env.PATH,
      PAGES_URL:'https://example.invalid/handouts/',VERIFIED_SHA:verified,
      MOCK_PUBLISHED_SHA:returned,MOCK_MISSING_ASSET:missingAsset,VERIFY_ATTEMPTS:'1',VERIFY_DELAY_SECONDS:'0'
    }});
  }
  assert.equal(checkPublic(verified).status,0,'Correct hosted exact SHA must pass');
  for(const asset of ['workbench/opamp-step.html', 'workbench/opamp-sine.html', 'workbench/ee-opamp.js', 'workbench/ee-opamp.css', 'workbench/12_opamp_slew_rate/assets/opamp.js', 'workbench/12_opamp_slew_rate/assets/opamp.css','workbench/adc.html','workbench/ee-adc.js','workbench/topology.html','workbench/assets/learning/model-contracts-v1.json','workbench/applications.html','workbench/ee-applications-entry.js','workbench/ee-applications-contract.js','workbench/assets/learning/topology-application-ui.js','workbench/17_power_topology_control/app.js','workbench/17_power_topology_control/style.css'])assert.notEqual(checkPublic(verified,asset).status,0,'Missing published workbench asset must fail: '+asset);
  assert.notEqual(checkPublic('d'.repeat(40)).status,0,'Stale hosted SHA must fail');
  assert.notEqual(checkPublic('').status,0,'Empty hosted SHA must fail');
}finally{rmSync(publicationTemp,{recursive:true,force:true})}
console.log('PASS release safety regression: current / stale / API unavailable; action versions, lockfile, duplicate tests');
