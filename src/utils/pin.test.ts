import { describe, expect, it } from 'vitest';
import { makePin, PIN_PATTERN, sha256Hex, verifyPin } from './pin';

describe('sha256Hex', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ])('matches the NIST vector for %j', (input, expected) => {
    expect(sha256Hex(input)).toBe(expected);
  });

  // Reference values from Node's crypto.createHash('sha256'), around the block boundaries.
  it.each([
    ['x'.repeat(55), 'd5e285683cd4efc02d021a5c62014694958901005d6f71e89e0989fac77e4072'],
    ['y'.repeat(56), '4877e564e5e36e367c7c8d59670774becd3350610b6df4c399c9fa9b66da5813'],
    ['z'.repeat(64), '72996563049cc84daa2c3f31fd5c3d10770e69d6ebbb8da5b6d76db303dbae43'],
    ['é'.repeat(100) + '🔒', 'f8379df1796c3f52d8846d7388282a3b280c4de544cfef57a1772e2c319f7faa'],
  ])('handles multi-block and non-ASCII input (%#)', (input, expected) => {
    expect(sha256Hex(input)).toBe(expected);
  });
});

describe('PIN', () => {
  it('accepts the right PIN and rejects others', () => {
    const pin = makePin('2468');
    expect(pin.hash).not.toContain('2468');
    expect(verifyPin('2468', pin)).toBe(true);
    expect(verifyPin('2469', pin)).toBe(false);
    expect(verifyPin('', pin)).toBe(false);
  });

  it('salts each PIN', () => {
    expect(makePin('2468').hash).not.toBe(makePin('2468').hash);
    expect(makePin('2468', 'fixed')).toEqual(makePin('2468', 'fixed'));
  });

  it('fails closed without a PIN', () => {
    expect(verifyPin('1234', undefined)).toBe(false);
  });

  it('only allows 4 to 12 digits', () => {
    expect(PIN_PATTERN.test('1234')).toBe(true);
    expect(PIN_PATTERN.test('123')).toBe(false);
    expect(PIN_PATTERN.test('12a4')).toBe(false);
    expect(PIN_PATTERN.test('1'.repeat(13))).toBe(false);
  });
});
