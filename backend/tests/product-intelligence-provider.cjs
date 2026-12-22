'use strict';
const assert=require('node:assert/strict');
const ProductIntelligence=require('../product-intelligence-provider');

const proposal=ProductIntelligence.validateCommandResult({summary:'Quiet notifications',action:'snooze_notifications',minutes:30,thresholdMinutes:0,enforcement:'none',rationale:'You asked for a short quiet period.'});
assert.equal(proposal.requiresConfirmation,true);
assert.equal(proposal.minutes,30);
assert.throws(()=>ProductIntelligence.validateCommandResult({summary:'Disable safety',action:'disable_adult_protection',minutes:0,thresholdMinutes:0,enforcement:'none',rationale:'unsafe'}));
assert.throws(()=>ProductIntelligence.validateCommandResult({summary:'Long snooze',action:'snooze_notifications',minutes:999,thresholdMinutes:0,enforcement:'none',rationale:'bad'}));
const diag=ProductIntelligence.sanitizeDiagnosticSnapshot({extensionVersion:'1.0.0',backendStatus:'online',databaseStatus:'healthy',syncStatus:'failed',lastSyncAgeMinutes:9999999,pendingSync:true,aiStatus:'ready',lastErrorCode:'database',secret:'do-not-send',rawLog:'private'});
assert.deepEqual(diag,{extensionVersion:'1.0.0',backendStatus:'online',databaseStatus:'healthy',syncStatus:'failed',lastSyncAgeMinutes:525600,pendingSync:true,aiStatus:'ready',lastErrorCode:'database'});
const cleaned=ProductIntelligence.validateDiagnosticResult({summary:'Database is healthy but latest sync failed.',severity:'warning',likelyCause:'sync_retry_pending',nextChecks:['Check the network','Check sync status','No secrets']});
assert.equal(cleaned.nextChecks.length,3);
assert.equal(ProductIntelligence.commandMessages('  Snooze reminders for 30 minutes  ')[1].content.includes('Snooze reminders for 30 minutes'),true);
console.log('PASS  AURÉVA Product Intelligence validation: fixed action allowlist, settings bounds, redacted diagnostics and bounded explanations');
