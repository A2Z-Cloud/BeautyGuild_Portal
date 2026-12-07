import test from 'node:test';
import assert from 'node:assert/strict';
import { staffReturnView } from './staffPaymentReturn.js';

test('a paid staff link shows a neutral "Payment received" page with no portal or sign-in wording', () => {
  for (const search of ['?result=success&service=insurance', 'result=success', '', '?result=whatever']) {
    const v = staffReturnView(search);
    assert.equal(v.cancelled, false);
    assert.equal(v.title, 'Payment received');
    assert.doesNotMatch(JSON.stringify(v), /sign in|portal|record|account|member/i);
  }
});
test('backing out shows that nothing was charged and how to get a new link', () => {
  const v = staffReturnView('?result=cancelled&service=membership');
  assert.equal(v.cancelled, true);
  assert.equal(v.title, 'Payment cancelled');
  assert.match(v.message, /new payment link/);
  assert.doesNotMatch(JSON.stringify(v), /sign in|portal|record|account|member/i);
});
test('nothing from the address is echoed into the page', () => {
  const v = staffReturnView('?result=success&service=<script>alert(1)</script>&name=Alice');
  assert.doesNotMatch(JSON.stringify(v), /script|Alice/);
});
