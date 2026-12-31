import {
  CHECK_MANUFACTURER_SITE,
  GLP1_SOURCES,
  PRICE_AS_OF,
  SELF_PAY_PRICE_NOTES,
  ZEPBOUND_DEFAULT_MONTHLY,
} from './glp1Prices';
import { DEFAULT_CALCULATOR_INPUTS } from '../utils/savingsCalculator';

const notesText = SELF_PAY_PRICE_NOTES.map((note) => `${note.label} ${note.detail}`).join('\n');

describe('GLP-1 self-pay price data', () => {
  test('prices are dated January 2027 and every note cites a manufacturer URL', () => {
    expect(PRICE_AS_OF).toBe('Jan 2027');
    expect(SELF_PAY_PRICE_NOTES.length).toBeGreaterThanOrEqual(5);

    SELF_PAY_PRICE_NOTES.forEach((note) => {
      expect(note.detail).toBeTruthy();
      expect(note.source).toMatch(/^https:\/\//);
      expect(Object.values(GLP1_SOURCES)).toContain(note.source);
    });
  });

  test('Wegovy and Ozempic copy uses standard 2027 self-pay prices, not the ended $199 intro', () => {
    const wegovyPen = SELF_PAY_PRICE_NOTES.find((note) => note.id === 'wegovy-pen');
    const ozempicPen = SELF_PAY_PRICE_NOTES.find((note) => note.id === 'ozempic-pen');
    const wegovyPill = SELF_PAY_PRICE_NOTES.find((note) => note.id === 'wegovy-pill');

    expect(wegovyPen.detail).toMatch(/\$349\/mo/);
    expect(wegovyPen.detail).toMatch(/\$399\/mo for 7\.2 mg/);
    expect(wegovyPen.detail).toMatch(/intro ended Dec 31, 2026/);
    expect(wegovyPen.detail).not.toMatch(/after the \$199 intro offer ends/i);

    expect(ozempicPen.detail).toMatch(/\$349\/mo/);
    expect(ozempicPen.detail).toMatch(/\$499\/mo for 2 mg/);
    expect(ozempicPen.source).toBe(GLP1_SOURCES.ozempic);

    expect(wegovyPill.detail).toMatch(/\$149/);
    expect(wegovyPill.detail).toMatch(/\$199/);
    expect(wegovyPill.detail).toMatch(/\$299/);
  });

  test('Foundayo and Zepbound notes follow the manufacturer pages checked for January 2027', () => {
    const foundayo = SELF_PAY_PRICE_NOTES.find((note) => note.id === 'foundayo');
    const zepbound = SELF_PAY_PRICE_NOTES.find((note) => note.id === 'zepbound');

    expect(foundayo.detail).toMatch(/temporarily reduced through Mar 31, 2027/);
    expect(foundayo.detail).toMatch(/\$149/);
    expect(foundayo.detail).toMatch(/\$199/);
    expect(foundayo.detail).toMatch(/\$299/);
    expect(foundayo.source).toBe(GLP1_SOURCES.foundayo);

    expect(zepbound.detail).toMatch(/from \$299\/mo/);
    expect(zepbound.detail).toMatch(/\$399/);
    expect(zepbound.detail).toMatch(/\$449/);
    expect(zepbound.detail).toMatch(/through Mar 31, 2027/);
    expect(zepbound.source).toBe(GLP1_SOURCES.zepbound);
  });

  test('calculator default stays on the regular Zepbound 2.5 mg self-pay price', () => {
    expect(ZEPBOUND_DEFAULT_MONTHLY).toBe(299);
    expect(DEFAULT_CALCULATOR_INPUTS.pharmacyCostPerMonth).toBe(299);
  });

  test('copy does not claim FDA registration, clinical proof, or compounded approval', () => {
    expect(notesText).not.toMatch(/FDA-registered/i);
    expect(notesText).not.toMatch(/clinically proven/i);
    expect(notesText).not.toMatch(/compounded/i);
    expect(CHECK_MANUFACTURER_SITE).toBe('check manufacturer site');
  });
});
