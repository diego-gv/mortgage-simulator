import { deepStrictEqual, equal } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../assets/js/simulation.js', import.meta.url), 'utf8');
const fixtures = JSON.parse(readFileSync(new URL('./engine-fixtures.json', import.meta.url), 'utf8'));
const { calculateSimulation, estimatePurchase, getAmortizationSchedule } = runInNewContext(source + '\nmortgageEngine', {}, {
  filename: 'simulation.js',
});
const plain = (value) => JSON.parse(JSON.stringify(value));

for (const fixture of fixtures) {
  test(fixture.input.name, () => {
    const result = calculateSimulation(fixture.input);
    deepStrictEqual(plain(result), fixture.result);

    const saved = { id: 'saved', input: fixture.input, result: fixture.result };
    for (const scenario of ['with_bonus', 'without_bonus']) {
      const schedule = getAmortizationSchedule(saved, scenario);
      equal(schedule.length, Number(fixture.input.term_years) * 12);
      deepStrictEqual(plain([schedule[0], schedule.at(-1)]), fixture.schedule_edges[scenario]);
    }
  });
}

const purchase = {
  property_price: '250000',
  appraisal_value: null,
  financing_percent: '80',
  vat_itp_percent: '10',
  opening_fee: '300',
  additional_purchase_costs: null,
};

test('usa la tasación inferior para financiar y el precio para calcular la entrada y el impuesto', () => {
  const estimate = estimatePurchase({ ...purchase, appraisal_value: '230000' });
  deepStrictEqual(plain(estimate), {
    financing_base: '230000.00',
    financing_limit: 'appraisal',
    loan_amount: '184000.00',
    down_payment: '66000.00',
    purchase_tax: '25000.00',
    notary_cost: '1050.00',
    registry_cost: '375.00',
    estimated_costs: '2426.00',
    additional_purchase_costs: '2426.00',
    opening_fee: '300.00',
    initial_outlay: '93726.00',
  });
  const result = calculateSimulation({
    ...fixtures[0].input,
    property_price: purchase.property_price,
    down_payment: estimate.down_payment,
    vat_itp_percent: purchase.vat_itp_percent,
    loan_apr_costs: { opening_fee: estimate.opening_fee },
    additional_purchase_costs: estimate.additional_purchase_costs,
  });
  equal(result.loan_amount, estimate.loan_amount);
  equal(result.initial_outlay, estimate.initial_outlay);
});

test('usa el precio si la tasación falta o es mayor y respeta un gasto manual de 0 €', () => {
  equal(estimatePurchase(purchase).loan_amount, '200000.00');
  equal(estimatePurchase(purchase).financing_limit, 'purchase');
  equal(estimatePurchase({ ...purchase, appraisal_value: purchase.property_price }).financing_limit, 'purchase');
  const estimate = estimatePurchase({
    ...purchase,
    appraisal_value: '275000',
    vat_itp_percent: '7',
    additional_purchase_costs: '0',
  });
  equal(estimate.loan_amount, '200000.00');
  equal(estimate.financing_limit, 'purchase');
  equal(estimate.purchase_tax, '17500.00');
  equal(estimate.additional_purchase_costs, '0.00');
  equal(estimate.initial_outlay, '67800.00');
});
