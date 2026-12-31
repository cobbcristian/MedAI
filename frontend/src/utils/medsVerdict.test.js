import { coverageWording, lowestCostVerdict } from './medsVerdict';

test('verdict never claims guaranteed coverage', () => {
  const line = lowestCostVerdict({
    cashTotal: 40,
    insuranceAmount: 10,
    covered: true,
    estimateOnly: false,
    coverageAvailable: true,
  });
  expect(line).toMatch(/Lowest estimated cost: insurance/);
  expect(line).toMatch(/Listed as covered/);
  expect(line.toLowerCase()).not.toMatch(/guaranteed coverage|coverage is guaranteed/);
});

test('estimate-only employer plans are labeled estimate only', () => {
  const line = lowestCostVerdict({
    cashTotal: 12.5,
    insuranceAmount: 25,
    covered: true,
    estimateOnly: true,
    coverageAvailable: false,
  });
  expect(line).toMatch(/Estimate only/);
});

test('coverage wording stays formulary-based', () => {
  expect(coverageWording({ covered: true })).toMatch(/Listed as covered/);
});

test('cash range cheaper than insurance is not treated as missing cash', () => {
  const line = lowestCostVerdict({
    cashTotal: null,
    cashMin: 13.1,
    cashMax: 18.4,
    insuranceAmount: 25,
    covered: true,
    estimateOnly: false,
    coverageAvailable: true,
  });
  expect(line).toMatch(/Lowest estimated cost: cash/);
  expect(line).toMatch(/varies by strength/);
  expect(line).not.toMatch(/insurance, estimated cost share/);
});

test('overlapping cash range does not declare insurance cheapest', () => {
  const line = lowestCostVerdict({
    cashTotal: null,
    cashMin: 13.1,
    cashMax: 18.4,
    insuranceAmount: 15,
    covered: true,
    estimateOnly: false,
    coverageAvailable: true,
  });
  expect(line).toMatch(/overlaps the insurance estimate/);
  expect(line).not.toMatch(/Lowest estimated cost: insurance/);
});
