const crypto = require('node:crypto');

function makeRef(prefix) {
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${Date.now().toString().slice(-6)}-${token}`;
}

class MockPaymentProvider {
  constructor() {
    this.supportedMethods = ['BKASH', 'NAGAD'];
  }

  _normalizeMethod(method) {
    const normalized = String(method || '').trim().toUpperCase();
    if (!this.supportedMethods.includes(normalized)) {
      throw new Error(`Unsupported payment method "${method}". Use BKASH or NAGAD.`);
    }
    return normalized;
  }

  _isValidBdPhone(phone) {
    const cleaned = String(phone || '').replace(/[\s-]/g, '');
    return /^01[3-9]\d{8}$/.test(cleaned);
  }

  /**
   * Simulates charging a buyer's bKash or Nagad wallet into escrow hold.
   */
  charge({ method, walletNumber, amountBdt, orderId, simulateOutcome = 'SUCCESS' }) {
    const provider = this._normalizeMethod(method);
    const amount = Number(Number(amountBdt).toFixed(2));

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        status: 'FAILED',
        provider,
        providerRef: makeRef(`${provider}-ERR`),
        message: 'Charge amount must be greater than 0 BDT.',
        failureReason: 'INVALID_AMOUNT',
      };
    }

    if (!this._isValidBdPhone(walletNumber)) {
      return {
        status: 'FAILED',
        provider,
        providerRef: makeRef(`${provider}-ERR`),
        message: `Invalid ${provider} wallet number (${walletNumber}). Expected 11-digit BD mobile (01XXXXXXXXX).`,
        failureReason: 'INVALID_WALLET_NUMBER',
      };
    }

    const forceFail =
      String(simulateOutcome || '').toUpperCase() === 'FAILED' ||
      String(walletNumber).trim().endsWith('0000');

    if (forceFail) {
      return {
        status: 'FAILED',
        provider,
        providerRef: makeRef(`${provider}-FAIL`),
        message: `Mock ${provider} payment failed for order ${orderId}: simulated insufficient balance / declined PIN.`,
        failureReason: 'INSUFFICIENT_BALANCE_SIMULATED',
      };
    }

    return {
      status: 'SUCCESS',
      provider,
      providerRef: makeRef(`${provider}-PAY`),
      message: `Mock ${provider} payment of ৳${amount.toFixed(2)} confirmed and placed in escrow hold.`,
      failureReason: null,
    };
  }

  /**
   * Simulates a full or partial refund back to the buyer's bKash/Nagad wallet.
   */
  refund({ method, amountBdt, orderId, originalProviderRef = '', reason = '' }) {
    const provider = this._normalizeMethod(method);
    const amount = Number(Number(amountBdt).toFixed(2));

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Refund amount must be greater than 0 BDT.');
    }

    return {
      status: 'SUCCESS',
      provider,
      providerRef: makeRef(`${provider}-RFD`),
      message: `Mock ${provider} refund of ৳${amount.toFixed(2)} issued for order ${orderId}${
        originalProviderRef ? ` (ref ${originalProviderRef})` : ''
      }.${reason ? ` Reason: ${reason}` : ''}`,
    };
  }

  /**
   * Simulates releasing final payout from escrow after pickup/delivery confirmation.
   */
  settle({ orderId, payoutAmountBdt, platformFeeBdt }) {
    const payout = Number(Number(payoutAmountBdt).toFixed(2));
    const fee = Number(Number(platformFeeBdt).toFixed(2));

    return {
      status: 'SUCCESS',
      provider: 'PLATFORM_ESCROW',
      providerRef: makeRef('ESC-SET'),
      message: `Settlement released for order ${orderId}: farmer payout ৳${payout.toFixed(2)} (platform fee ৳${fee.toFixed(2)}).`,
    };
  }
}

module.exports = { MockPaymentProvider };