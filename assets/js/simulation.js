/* Motor de cálculo hipotecario. Los importes se expresan en céntimos. */
const mortgageEngine = (() => {
  const MONTHLY_RATE_SCALE = 12_000_000n;
  const PERCENT_SCALE = 10_000n;
  const MAX_FIXED_MAGNITUDE = 10n ** 28n;
  const NOTARY_RATE = 4_200n;
  const REGISTRY_RATE = 1_500n;

  function roundRatio(numerator, denominator, halfEven = false) {
    const magnitude = numerator < 0n ? -numerator : numerator;
    const quotient = magnitude / denominator;
    const doubledRemainder = (magnitude % denominator) * 2n;
    const roundUp = doubledRemainder > denominator
      || (doubledRemainder === denominator && (!halfEven || quotient % 2n !== 0n));
    const result = quotient + (roundUp ? 1n : 0n);
    return numerator < 0n ? -result : result;
  }

  // Round decimal inputs using ties-to-even.
  function parseFixed(input, places) {
    const parts = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(input);
    if (!parts) {
      throw new Error('Importe o porcentaje inválido.');
    }
    const [, sign, whole, fraction = '', exponent = '0'] = parts;
    const magnitude = BigInt(whole + fraction);
    const shift = places - fraction.length + Number(exponent);
    if (magnitude === 0n || shift < -(whole.length + fraction.length)) {
      return 0n;
    }
    if (shift > 28 || !Number.isSafeInteger(shift)) {
      throw new Error('Importe o porcentaje fuera de rango.');
    }
    const scaled = shift >= 0
      ? magnitude * 10n ** BigInt(shift)
      : roundRatio(magnitude, 10n ** BigInt(-shift), true);
    if (scaled >= MAX_FIXED_MAGNITUDE) {
      throw new Error('Importe o porcentaje fuera de rango.');
    }
    return sign ? -scaled : scaled;
  }

  function formatFixed(value, places) {
    const digits = (value < 0n ? -value : value).toString().padStart(places + 1, '0');
    return `${value < 0n ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`;
  }

  const money = (cents) => formatFixed(cents, 2);
  const percent = (units) => formatFixed(units, 4);

  function percentageOf(cents, rate) {
    return roundRatio(cents * rate, PERCENT_SCALE * 100n);
  }

  function estimatePurchase({
    property_price, appraisal_value, financing_percent, vat_itp_percent,
    opening_fee, additional_purchase_costs,
  }) {
    const price = parseFixed(property_price, 2);
    const appraisal = appraisal_value === null ? price : parseFixed(appraisal_value, 2);
    const limitedByAppraisal = appraisal < price;
    const base = limitedByAppraisal ? appraisal : price;
    const loan = percentageOf(base, parseFixed(financing_percent, 4));
    const down = price - loan;
    const tax = percentageOf(price, parseFixed(vat_itp_percent, 4));
    const fee = parseFixed(opening_fee, 2);
    const notary = percentageOf(price, NOTARY_RATE);
    const registry = percentageOf(price, REGISTRY_RATE);
    // Nota simple, certificado, tasación, copias y gestoría suman 1.001 €.
    const estimatedCosts = price > 0n ? 100_100n + notary + registry : 0n;
    const costs = additional_purchase_costs === null
      ? estimatedCosts : parseFixed(additional_purchase_costs, 2);
    return {
      financing_base: money(base),
      financing_limit: limitedByAppraisal ? 'appraisal' : 'purchase',
      loan_amount: money(loan),
      down_payment: money(down),
      purchase_tax: money(tax),
      notary_cost: money(notary),
      registry_cost: money(registry),
      estimated_costs: money(estimatedCosts),
      additional_purchase_costs: money(costs),
      opening_fee: money(fee),
      initial_outlay: money(down + tax + costs + fee),
    };
  }

  function termMonths(years) {
    const value = Number(years);
    if (!Number.isInteger(value) || value < 1 || value > 50) {
      throw new Error('El plazo debe estar entre 1 y 50 años.');
    }
    return value * 12;
  }

  function monthlyPayment(loan, tin, months) {
    if (tin === 0n) {
      return roundRatio(loan, BigInt(months));
    }

    // The annuity formula can be evaluated as an integer ratio before rounding cents.
    const compounded = (MONTHLY_RATE_SCALE + tin) ** BigInt(months);
    const base = MONTHLY_RATE_SCALE ** BigInt(months);
    return roundRatio(loan * tin * compounded, MONTHLY_RATE_SCALE * (compounded - base));
  }

  function buildSchedule(loan, tin, months) {
    const payment = monthlyPayment(loan, tin, months);
    const rows = [];
    let balance = loan;
    let totalPaid = 0n;

    for (let month = 1; month <= months; month += 1) {
      const interest = roundRatio(balance * tin, MONTHLY_RATE_SCALE);
      const regularPrincipal = payment - interest;
      const principal = month === months || regularPrincipal > balance ? balance : regularPrincipal;
      const paid = principal + interest;
      balance -= principal;
      totalPaid += paid;
      rows.push({
        installment_number: month,
        month_label: `Mes ${month}`,
        payment: money(paid),
        interest: money(interest),
        principal: money(principal),
        remaining_balance: money(balance),
      });
    }

    return { payment, rows, totalInterest: totalPaid - loan };
  }

  function annualPercentageRate(netLoan, monthlyCost, months) {
    if (netLoan <= 0n) {
      return '0';
    }

    const disbursement = Number(netLoan) / 100;
    const payment = Number(monthlyCost) / 100;
    function netPresentValue(rate) {
      const annuity = rate === 0 ? months : -Math.expm1(-months * Math.log1p(rate)) / rate;
      return disbursement - payment * annuity;
    }

    let low = 0;
    let high = 1;
    while (netPresentValue(high) < 0) {
      high *= 2;
      if (high > 8) {
        return '0.0000';
      }
    }

    for (let iteration = 0; iteration < 120; iteration += 1) {
      const middle = (low + high) / 2;
      const value = netPresentValue(middle);
      if (Math.abs(value) < 0.0000001 || middle === low || middle === high) {
        low = high = middle;
        break;
      }
      if (value > 0) {
        high = middle;
      } else {
        low = middle;
      }
    }

    const annualPercent = Math.expm1(12 * Math.log1p((low + high) / 2)) * 100;
    return (Math.round(annualPercent * Number(PERCENT_SCALE)) / Number(PERCENT_SCALE)).toFixed(4);
  }

  function summarizeScenario(amounts) {
    const {
      name, loan, tin, openingFee, initialOutlay, monthlyProducts,
      months, includeProductsInApr,
    } = amounts;
    const { payment, totalInterest } = buildSchedule(loan, tin, months);
    const totalProducts = monthlyProducts * BigInt(months);
    const monthlyTotal = payment + monthlyProducts;
    const totalCost = initialOutlay + monthlyTotal * BigInt(months);
    const summary = {
      name,
      tin_percent: percent(tin),
      official_apr_percent: annualPercentageRate(
        loan - openingFee,
        payment + (includeProductsInApr ? monthlyProducts : 0n),
        months,
     ),
      monthly_mortgage_payment: money(payment),
      monthly_products_cost: money(monthlyProducts),
      total_monthly_payment: money(monthlyTotal),
      total_interest: money(totalInterest),
      total_products_cost: money(totalProducts),
      total_cost: money(totalCost),
    };
    return { summary, payment, monthlyTotal, totalCost };
  }

  function calculateSimulation(input) {
    const price = parseFixed(input.property_price, 2);
    const downPayment = parseFixed(input.down_payment, 2);
    const openingFee = parseFixed(input.loan_apr_costs.opening_fee, 2);
    const purchaseCosts = parseFixed(input.additional_purchase_costs, 2);
    const taxRate = parseFixed(input.vat_itp_percent, 4);
    const tin = parseFixed(input.base_tin_percent, 4);
    const months = termMonths(input.term_years);
    const loan = price - downPayment;
    if (loan <= 0n || tin < 0n) {
      throw new Error('Importe del préstamo o TIN inválido.');
    }
    const initialOutlay = downPayment + purchaseCosts + openingFee + percentageOf(price, taxRate);

    const products = input.products.map((item) => ({
      ...item,
      bankCost: parseFixed(item.annual_cost_with_bank, 2),
      externalCost: parseFixed(item.annual_cost_external, 2),
      bonus: parseFixed(item.bonus_percent, 4),
    })).filter((item) => item.bankCost > 0n || item.externalCost > 0n || item.bonus > 0n);

    const totalBonus = products.reduce((sum, item) => sum + item.bonus, 0n);
    const sharedAmounts = { loan, openingFee, initialOutlay, months };
    const withBonus = summarizeScenario({
      ...sharedAmounts,
      name: 'Con bonificacion',
      tin: totalBonus > tin ? 0n : tin - totalBonus,
      monthlyProducts: roundRatio(products.reduce((sum, item) => sum + item.bankCost, 0n), 12n),
      includeProductsInApr: true,
    });
    const withoutBonus = summarizeScenario({
      ...sharedAmounts,
      name: 'Sin bonificacion',
      tin,
      monthlyProducts: roundRatio(products.reduce((sum, item) => sum + item.externalCost, 0n), 12n),
      includeProductsInApr: false,
    });
    const annualSavings = (withoutBonus.payment - withBonus.payment) * 12n;

    return {
      name: input.name.trim(),
      entity: input.entity.trim(),
      loan_amount: money(loan),
      initial_outlay: money(initialOutlay),
      bonus_total_percent: percent(totalBonus),
      with_bonus: withBonus.summary,
      without_bonus: withoutBonus.summary,
      comparison: {
        monthly_difference: money(withBonus.monthlyTotal - withoutBonus.monthlyTotal),
        total_difference: money(withBonus.totalCost - withoutBonus.totalCost),
      },
      product_analysis: products.map((item) => {
        const savings = item.bonus > 0n ? roundRatio(annualSavings * item.bonus, totalBonus) : 0n;
        return {
          id: item.id,
          name: item.name.trim(),
          category: item.category,
          annual_cost_with_bonus: money(item.bankCost),
          annual_cost_without_bonus: money(item.externalCost),
          estimated_annual_savings: item.bonus > 0n ? money(savings) : '0',
          annual_net_balance: money(savings - item.bankCost + item.externalCost),
        };
      }),
    };
  }

  function getAmortizationSchedule(simulation, scenario) {
    const loan = parseFixed(simulation.result.loan_amount, 2);
    const tin = parseFixed(simulation.result[scenario].tin_percent, 4);
    if (loan <= 0n || tin < 0n) {
      throw new Error('Importe del préstamo o TIN inválido.');
    }
    return buildSchedule(loan, tin, termMonths(simulation.input.term_years)).rows;
  }

  return {
    calculateSimulation,
    estimatePurchase,
    getAmortizationSchedule,
    purchaseExpenseRates: { notary: percent(NOTARY_RATE), registry: percent(REGISTRY_RATE) },
  };
})();
