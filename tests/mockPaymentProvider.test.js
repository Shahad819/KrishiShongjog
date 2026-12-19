const test = require('node:test');
const assert = require('node:assert/strict');
const { MockPaymentProvider } = require('../services/mockPaymentProvider');

const provider = new MockPaymentProvider();

test('MockPaymentProvider simulates SUCCESS and FAILED bKash/Nagad charges', () => {
  const ok = provider.charge({
    method: 'BKASH',
    walletNumber: '01711223344',
    amountBdt: 1200,
    orderId: 'RORD-00001',
    simulateOutcome: 'SUCCESS',
  });
  assert.equal(ok.status, 'SUCCESS');
  assert.equal(ok.provider, 'BKASH');
  assert.match(ok.providerRef, /^BKASH-PAY-/);

  const fail = provider.charge({
    method: 'NAGAD',
    walletNumber: '01811223344',
    amountBdt: 1200,
    orderId: 'RORD-00002',
    simulateOutcome: 'FAILED',
  });
  assert.equal(fail.status, 'FAILED');
  assert.equal(fail.failureReason, 'INSUFFICIENT_BALANCE_SIMULATED');

  const badPhone = provider.charge({
    method: 'BKASH',
    walletNumber: '12345',
    amountBdt: 500,
    orderId: 'RORD-00003',
  });
  assert.equal(badPhone.status, 'FAILED');
  assert.equal(badPhone.failureReason, 'INVALID_WALLET_NUMBER');
});

test('MockPaymentProvider issues refunds and settlement references cleanly', () => {
  const refund = provider.refund({
    method: 'BKASH',
    amountBdt: 300,
    orderId: 'RORD-00001',
    originalProviderRef: 'BKASH-PAY-123',
    reason: 'Partial damage',
  });
  assert.equal(refund.status, 'SUCCESS');
  assert.match(refund.providerRef, /^BKASH-RFD-/);

  const settled = provider.settle({
    orderId: 'RORD-00001',
    payoutAmountBdt: 882,
    platformFeeBdt: 18,
  });
  assert.equal(settled.status, 'SUCCESS');
  assert.equal(settled.provider, 'PLATFORM_ESCROW');
  assert.match(settled.providerRef, /^ESC-SET-/);
});