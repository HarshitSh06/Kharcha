import { describe, expect, it } from 'vitest';
import { LOW_CONFIDENCE, parseUpi, parseUpiRegex, redactForLlm } from './upiParser';

const at = new Date('2026-12-10T09:05:00Z'); // 14:35 IST
const GPAY = 'com.google.android.apps.nbu.paisa.user';

describe('parseUpiRegex – bank SMS', () => {
  it('HDFC debit', () => {
    const p = parseUpiRegex('Sent Rs.500.00 From HDFC Bank A/C *1234 To SWIGGY On 10/12/26 Ref 634512345678 Not You? Call 18002586161');
    expect(p).toMatchObject({ amountPaise: 50000, direction: 'DEBIT', merchantOrCounterparty: 'Swiggy', upiRefId: '634512345678', upiApp: 'Bank SMS', bank: 'HDFC Bank', accountLast4: '1234' });
    expect(p.confidence).toBeGreaterThanOrEqual(0.9);
  });
  it('HDFC credit from VPA', () => {
    const p = parseUpiRegex('Credit Alert! Rs.1500.00 credited to HDFC Bank A/c XX1234 on 10-12-26 from VPA john.doe@okaxis (UPI Ref No 634512345679)');
    expect(p).toMatchObject({ amountPaise: 150000, direction: 'CREDIT', merchantOrCounterparty: 'john.doe@okaxis', upiRefId: '634512345679' });
  });
  it('SBI', () => {
    const p = parseUpiRegex('Dear UPI user A/C X1234 debited by 250.0 on date 10Dec26 trf to ZOMATO Refno 634512345680. If not u? call 1800111109');
    expect(p).toMatchObject({ amountPaise: 25000, direction: 'DEBIT', merchantOrCounterparty: 'Zomato', upiRefId: '634512345680' });
  });
  it('ICICI', () => {
    const p = parseUpiRegex('ICICI Bank Acct XX123 debited Rs. 300.00 on 10-Dec-26; SWIGGY credited. UPI:634512345681. Call 18002662 for dispute.');
    expect(p).toMatchObject({ amountPaise: 30000, direction: 'DEBIT', merchantOrCounterparty: 'Swiggy', upiRefId: '634512345681', bank: 'ICICI Bank' });
  });
  it('Axis with time', () => {
    const p = parseUpiRegex('INR 500.00 debited A/c no. XX1234 10-12-26, 14:32:10 UPI/P2M/634512345682/SWIGGY Not you? SMS BLOCK UPI to 7308080808');
    expect(p).toMatchObject({ amountPaise: 50000, merchantOrCounterparty: 'Swiggy', upiRefId: '634512345682', timeKnown: true });
    expect(p.timestamp.toISOString()).toBe('2026-12-10T09:02:10.000Z');
  });
  it('does not mistake the available balance for the amount', () => {
    expect(parseUpiRegex('Rs.500.00 debited A/c XX1234 on 10-12-26 to JIO. Avl Bal Rs 12,345.00').amountPaise).toBe(50000);
  });
  it('does not take a VPA handle for the bank', () => {
    expect(parseUpiRegex('Rs.250.00 debited from a/c **1234 on 10-12-26 to VPA zomato@icici (UPI Ref No 634512345678)').bank).toBeNull();
  });
  it('handles Indian digit grouping', () => {
    expect(parseUpiRegex('Sent Rs.1,25,400.00 From HDFC Bank A/C *1234 To LANDLORD On 01/12/26 Ref 634512345001').amountPaise).toBe(12540000);
  });
  it('flags ATM withdrawals', () => {
    const p = parseUpiRegex('Rs 2000.00 withdrawn from ATM on 10-12-26 using card ending 5678 A/c XX1234. Avl Bal Rs 45,000.00');
    expect(p).toMatchObject({ amountPaise: 200000, direction: 'DEBIT', isAtmWithdrawal: true });
  });
});

describe('parseUpiRegex – app notifications', () => {
  it('GPay paid', () => {
    expect(parseUpiRegex('You paid ₹180 to Blinkit', { packageName: GPAY, receivedAt: at })).toMatchObject({ amountPaise: 18000, direction: 'DEBIT', merchantOrCounterparty: 'Blinkit', upiApp: 'GPay' });
  });
  it('GPay received ("X paid you")', () => {
    expect(parseUpiRegex('Rahul Sharma paid you ₹1,000', { packageName: GPAY, receivedAt: at })).toMatchObject({ amountPaise: 100000, direction: 'CREDIT', merchantOrCounterparty: 'Rahul Sharma' });
  });
  it('PhonePe', () => {
    expect(parseUpiRegex('Sent ₹75 to Metro Tea Stall', { packageName: 'com.phonepe.app', receivedAt: at })).toMatchObject({ amountPaise: 7500, direction: 'DEBIT', upiApp: 'PhonePe', merchantOrCounterparty: 'Metro Tea Stall' });
    expect(parseUpiRegex('Received ₹2,500 from Priya Nair', { packageName: 'com.phonepe.app', receivedAt: at })).toMatchObject({ direction: 'CREDIT', merchantOrCounterparty: 'Priya Nair' });
  });
  it('Paytm and BHIM', () => {
    expect(parseUpiRegex('Paid ₹349 to Netflix Successfully', { packageName: 'net.one97.paytm', receivedAt: at })).toMatchObject({ amountPaise: 34900, merchantOrCounterparty: 'Netflix', upiApp: 'Paytm' });
    expect(parseUpiRegex('Rs 40 paid to bmtc@sbi. UPI Ref 634512345684', { packageName: 'in.org.npci.upiapp', receivedAt: at })).toMatchObject({ upiApp: 'BHIM', upiRefId: '634512345684' });
  });
  it('uses receivedAt when the message has no timestamp', () => {
    expect(parseUpiRegex('Paid ₹500 to Swiggy', { receivedAt: at }).timestamp).toEqual(at);
  });
});

describe('parseUpiRegex – things that are not payments', () => {
  it.each([
    '123456 is your OTP for payment of Rs 500. Do not share.',
    'Your UPI payment of Rs 200 to Swiggy failed. Amount will be reverted.',
    'Rahul has requested ₹500 from you on Google Pay',
    'Hey are we still meeting at 5?',
  ])('ignores %s', (msg) => {
    expect(parseUpiRegex(msg).isTransaction).toBe(false);
  });
});

describe('parseUpi – LLM fallback', () => {
  it('is skipped when regex is confident', async () => {
    let called = false;
    const p = await parseUpi('You paid ₹180 to Blinkit', { packageName: GPAY, receivedAt: at }, { llm: async () => { called = true; return null; } });
    expect(called).toBe(false);
    expect(p.method).toBe('REGEX');
  });
  it('fills gaps when confidence is low', async () => {
    const vague = parseUpiRegex('Paid ₹50', { receivedAt: at });
    expect(vague.confidence).toBeLessThan(LOW_CONFIDENCE);
    const p = await parseUpi('Paid ₹50', { receivedAt: at }, {
      llm: async () => ({ isTransaction: true, amount: 50, direction: 'DEBIT', counterparty: 'Chai Point', upiRefId: null, upiApp: null, timestamp: null, isAtmWithdrawal: false, confidence: 0.9 }),
    });
    expect(p).toMatchObject({ amountPaise: 5000, merchantOrCounterparty: 'Chai Point', method: 'REGEX+LLM' });
  });
  it('never calls the LLM for OTPs', async () => {
    let called = false;
    await parseUpi('Your OTP is 123456', {}, { llm: async () => { called = true; return null; } });
    expect(called).toBe(false);
  });
});

describe('redactForLlm', () => {
  it('masks phone numbers and card numbers but keeps the 12-digit UTR', () => {
    const out = redactForLlm('Call 9876543210 card 4111111111111111 UTR 634512345678');
    expect(out).toContain('[PHONE]');
    expect(out).toContain('[CARD]');
    expect(out).toContain('634512345678');
  });
});
