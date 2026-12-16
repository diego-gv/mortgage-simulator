(() => {
  const APP_VERSION = '1.0.0';
  const DATA_COPY_PREFIX = 'MS1:';
  const MAX_DATA_COPY_BYTES = 5 * 1024 * 1024;
  const { calculateSimulation, estimatePurchase, getAmortizationSchedule, purchaseExpenseRates } = mortgageEngine;
  const byId = (id) => document.getElementById(id);
  const simulationForm = byId('simulation-form');
  const bankField = byId('bank-entity');
  const bankPicker = byId('bank-picker');
  const bankOptions = byId('bank-options');
  const catalogForm = byId('catalog-form');
  const catalogDialog = byId('catalog-dialog');
  const openDataButton = byId('open-data');
  const dataDialog = byId('data-dialog');
  const dataExport = byId('data-export');
  const dataImport = byId('data-import');
  const copyDataButton = byId('copy-data');
  const importDataButton = byId('import-data');
  const copyDataStatus = byId('copy-data-status');
  const importDataStatus = byId('data-import-status');
  let dataDialogSession = 0;
  const details = byId('details');
  const keys = {
    catalog: 'mortgage-simulator.catalog',
    simulations: 'mortgage-simulator.simulations',
    lastModified: 'mortgage-simulator.lastModified',
  };
  const categories = {
    seguros: 'Seguros',
    cuenta_y_tarjetas: 'Cuentas y tarjetas',
    inversion_y_ahorro: 'Inversión y ahorro',
    servicio: 'Servicios',
    otros: 'Otros',
  };
  const banks = {
    CaixaBank: 'caixabank',
    'Banco Santander': 'banco-santander',
    BBVA: 'bbva',
    'Banco Sabadell': 'banco-sabadell',
    Bankinter: 'bankinter',
    'Unicaja Banco': 'unicaja-banco',
    Abanca: 'abanca',
    Kutxabank: 'kutxabank',
    Ibercaja: 'ibercaja',
    ING: 'ing',
    Openbank: 'openbank',
    'EVO Banco': 'evo-banco',
    'Deutsche Bank': 'deutsche-bank',
  };
  const bankNames = Object.keys(banks);
  let activeBankOption = null;
  const defaultCatalog = [
    baseProduct('home-insurance', 'Seguro de hogar', 'seguros', '360', '0.2'),
    baseProduct('life-insurance', 'Seguro de vida', 'seguros', '540', '0.25'),
    baseProduct('alarm', 'Alarma', 'servicio', '240', '0.2'),
    baseProduct('pension-plan', 'Plan de pensiones', 'inversion_y_ahorro', '1200', '0.1'),
    baseProduct('current-account', 'Cuenta corriente', 'cuenta_y_tarjetas', '120', '0.1'),
    baseProduct('credit-card', 'Tarjeta de crédito', 'cuenta_y_tarjetas', '80', '0.1'),
    baseProduct('debit-card', 'Tarjeta de débito', 'cuenta_y_tarjetas', '40', '0.1'),
  ];
  const productFields = {
    annual_cost_with_bank: 'Entidad',
    annual_cost_external: 'Por libre',
    bonus_percent: 'Bonificación',
  };
  const defaultIds = new Set(defaultCatalog.map(({ id }) => id));
  const currencyFormatter = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
  const amountFormatter = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const percentFormatter = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 4 });
  const profileDateFormat = new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC',
  });
  const currency = (value) => currencyFormatter.format(Number(value));
  const percent = (value) => percentFormatter.format(Number(value)) + ' %';
  const displayDecimal = (value) => String(value).replace('.', ',');
  const scenarios = {
    without_bonus: 'Sin bonificación',
    with_bonus: 'Con bonificación',
  };
  const pageSizes = [12, 24];

  const savedCatalog = readList(keys.catalog);
  let catalog = validCatalog(savedCatalog) ? savedCatalog : [...defaultCatalog];
  let simulations = readList(keys.simulations).filter((item) =>
    validSavedSimulation(item) && item.result?.with_bonus && item.result?.without_bonus
      && item.result?.comparison && Array.isArray(item.result?.product_analysis),
  );
  let lastModified = readLastModified();
  let linkedProducts = [];
  let editingSimulation = null;
  let editingProductId = null;
  let amortization = null;

  function baseProduct(id, name, category, annualCost, bonus) {
    return {
      id: 'default-' + id, name, category,
      annual_cost_with_bank: annualCost, annual_cost_external: '0',
      bonus_percent: bonus,
    };
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);
  }

  function uiIcon(name) {
    return '<svg class="ui-icon" aria-hidden="true"><use href="#icon-' + name + '"></use></svg>';
  }

  function bankMark(entity) {
    return Object.hasOwn(banks, entity)
      ? '<img src="assets/banks/' + banks[entity] + '.png" alt="">'
      : uiIcon('bank');
  }

  function highlightBank(option) {
    activeBankOption?.setAttribute('aria-selected', 'false');
    activeBankOption = option;
    if (option) {
      option.setAttribute('aria-selected', 'true');
      bankField.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    } else {
      bankField.removeAttribute('aria-activedescendant');
    }
  }

  function showBankOptions(query) {
    const text = query.trim().toLocaleLowerCase('es-ES');
    const matches = bankNames.filter((name) => name.toLocaleLowerCase('es-ES').includes(text));
    highlightBank(null);
    bankOptions.replaceChildren(...matches.map((name, index) => {
      const option = document.createElement('li');
      option.id = 'bank-option-' + index;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.innerHTML = bankMark(name);
      option.append(name);
      return option;
    }));
    bankOptions.hidden = matches.length === 0;
    bankField.setAttribute('aria-expanded', String(!bankOptions.hidden));
    bankOptions.scrollTop = 0;
  }

  function closeBankOptions() {
    bankOptions.hidden = true;
    bankField.setAttribute('aria-expanded', 'false');
    highlightBank(null);
  }

  function chooseBank(option) {
    bankField.value = option.textContent;
    clearFieldError(bankField);
    closeBankOptions();
    bankField.focus();
  }

  bankField.addEventListener('input', () => showBankOptions(bankField.value));
  bankField.addEventListener('click', () => showBankOptions(bankField.value));
  bankField.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !bankOptions.hidden) {
      event.preventDefault();
      closeBankOptions();
    } else if (event.key === 'Enter' && activeBankOption) {
      event.preventDefault();
      chooseBank(activeBankOption);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (bankOptions.hidden) showBankOptions(bankField.value);
      if (bankOptions.hidden) return;
      event.preventDefault();
      const option = event.key === 'ArrowDown'
        ? activeBankOption?.nextElementSibling ?? bankOptions.firstElementChild
        : activeBankOption?.previousElementSibling ?? bankOptions.lastElementChild;
      highlightBank(option);
    }
  });
  byId('bank-toggle').addEventListener('click', () => {
    const wasOpen = !bankOptions.hidden;
    bankField.focus();
    if (wasOpen) closeBankOptions();
    else showBankOptions('');
  });
  bankOptions.addEventListener('mousedown', (event) => event.preventDefault());
  bankOptions.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) chooseBank(option);
  });
  bankPicker.addEventListener('focusout', (event) => {
    if (!bankPicker.contains(event.relatedTarget)) closeBankOptions();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!bankPicker.contains(event.target)) closeBankOptions();
  });

  function positionHint(hint) {
    const tip = hint.querySelector('.field-tip');
    if (!tip.offsetWidth) return;

    const edge = 8;
    const viewport = document.documentElement;
    const icon = hint.querySelector('.hint-button').getBoundingClientRect();
    tip.style.maxWidth = (viewport.clientWidth - edge * 2) + 'px';
    tip.style.maxHeight = (viewport.clientHeight - edge * 2) + 'px';
    const { width, height } = tip.getBoundingClientRect();
    const left = Math.min(icon.right + 4, viewport.clientWidth - width - edge);
    const top = Math.min(icon.top - height, viewport.clientHeight - height - edge);
    tip.style.left = Math.max(edge, left) + 'px';
    tip.style.top = Math.max(edge, top) + 'px';
  }

  const fieldHints = simulationForm.querySelectorAll('.field-hint');
  for (const hint of fieldHints) {
    hint.addEventListener('pointerenter', () => positionHint(hint));
    hint.addEventListener('focusin', () => positionHint(hint));
  }
  const positionVisibleHints = () => fieldHints.forEach(positionHint);
  window.addEventListener('resize', positionVisibleHints);
  window.addEventListener('scroll', positionVisibleHints, { passive: true });

  function showTemporaryNotice(id, message, warning = false) {
    const notice = document.createElement('span');
    notice.className = warning ? 'temporary-notice warning' : 'temporary-notice';
    notice.textContent = message;
    notice.addEventListener('animationend', () => notice.remove(), { once: true });
    byId(id).replaceChildren(notice);
  }

  function storageWarning() {
    const message = 'El navegador no ha podido leer o guardar los datos locales.';
    showTemporaryNotice('local-data-status', message, true);
    if (catalogDialog.open) showTemporaryNotice('catalog-storage-warning', message, true);
    if (dataDialog.open) showTemporaryNotice('data-storage-warning', message, true);
  }

  function readList(key) {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(stored) ? stored : [];
    } catch {
      storageWarning();
      return [];
    }
  }

  function readLastModified() {
    try {
      const stored = localStorage.getItem(keys.lastModified);
      if (validDate(stored)) return stored;
    } catch {
      storageWarning();
    }
    return null;
  }

  function writeSavedData(entries, modifiedAt) {
    const written = [];
    try {
      const changes = entries.map(([key, items]) => [key, JSON.stringify(items)]);
      changes.push([keys.lastModified, modifiedAt ?? '']);
      for (const [key, value] of changes) {
        const previous = localStorage.getItem(key);
        localStorage.setItem(key, value);
        written.push({ key, value, previous });
      }
      return true;
    } catch {
      for (const { key, value, previous } of written.reverse()) {
        try {
          if (localStorage.getItem(key) !== value) continue;
          if (previous === null) localStorage.removeItem(key);
          else localStorage.setItem(key, previous);
        } catch {
          // Attempt to restore the remaining keys if the browser blocks this write.
        }
      }
      storageWarning();
      return false;
    }
  }

  function save(key, items) {
    lastModified = new Date().toISOString();
    return writeSavedData([[key, items]], lastModified);
  }

  function createId() {
    return globalThis.crypto?.randomUUID?.() ?? 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  }

  function notify(message, error = false) {
    const inCatalog = catalogDialog.open;
    if (!inCatalog) {
      if (message && !error) showTemporaryNotice('mortgage-status', message);
      else byId('mortgage-status').replaceChildren();
    }
    const status = byId(inCatalog ? 'catalog-status' : 'status');
    status.textContent = inCatalog || error ? message : '';
    status.classList.toggle('warning', error);
    status.hidden = !status.textContent;
  }

  byId('open-catalog').addEventListener('click', () => {
    catalogDialog.showModal();
    notify('');
  });
  catalogDialog.addEventListener('close', () => byId('catalog-storage-warning').replaceChildren());

  function normalizeDecimal(value, places) {
    const compact = String(value).trim().replace(/\s/g, '');
    if (compact === '') return '0';

    let normalized = compact;
    if (compact.includes(',') || (places === 2 && /^-?\d{1,3}(?:\.\d{3})+$/.test(compact))) {
      if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(compact)) return null;
      normalized = compact.replaceAll('.', '').replace(',', '.');
    }

    if (!/^-?\d+(?:\.\d+)?$/.test(normalized) || !Number.isFinite(Number(normalized))) return null;
    return normalized;
  }

  function readDecimal(field, places = 2) {
    const value = normalizeDecimal(field.value, places);
    if (value === null) throw new Error('Introduce un número válido.', { cause: field });
    if (Number(value) < 0) throw new Error('El importe o porcentaje no puede ser negativo.', { cause: field });
    return Number(value) === 0 ? '0' : value;
  }

  function clearFieldError(field) {
    if (field.hasAttribute('aria-invalid')) {
      field.removeAttribute('aria-invalid');
      field.setCustomValidity('');
    }
  }

  function readValidatedForm(form, read) {
    for (const field of form.querySelectorAll('[aria-invalid]')) clearFieldError(field);
    const errors = new Map();
    const check = (readField) => {
      try {
        return readField();
      } catch (error) {
        if (!(error.cause instanceof HTMLElement)) throw error;
        errors.set(error.cause, error.message);
        return undefined;
      }
    };
    const values = read(check, errors);
    if (!errors.size) return values;

    for (const [field, message] of errors) {
      field.setAttribute('aria-invalid', 'true');
      field.setCustomValidity(message);
    }
    Array.from(form.elements).find((field) => errors.has(field))?.reportValidity();
    return null;
  }

  function readText(field, message) {
    const text = field.value.trim();
    if (!text) throw new Error(message, { cause: field });
    return text;
  }

  function checkBonus(field, value) {
    if (Number(value) > 0.5) throw new Error('La bonificación debe ser menor o igual que 0,5 %.', { cause: field });
  }

  function readPurchaseInputs(fields, readAmount = readDecimal) {
    const optionalAmount = (field) => field.value.trim() ? readAmount(field) : null;
    return {
      property_price: readAmount(fields.property_price),
      appraisal_value: optionalAmount(fields.appraisal_value),
      financing_percent: fields.financing_percent.value,
      vat_itp_percent: fields.vat_itp_percent.value,
      opening_fee: readAmount(fields.opening_fee),
      additional_purchase_costs: optionalAmount(fields.additional_purchase_costs),
    };
  }

  function updatePreview() {
    const fields = simulationForm.elements;
    let purchase;
    try {
      purchase = estimatePurchase(readPurchaseInputs(fields));
    } catch {
      // Oculta los importes derivados mientras algún campo está incompleto.
    }
    byId('financing-label').textContent = percent(fields.financing_percent.value);
    byId('purchase-tax-label').textContent = percent(fields.vat_itp_percent.value);

    const outputs = {
      'loan-preview': 'loan_amount',
      'summary-entry': 'down_payment',
      'summary-tax': 'purchase_tax',
      'notary-cost': 'notary_cost',
      'registry-cost': 'registry_cost',
      'outlay-preview': 'initial_outlay',
    };
    for (const [id, key] of Object.entries(outputs)) {
      byId(id).textContent = purchase ? currency(purchase[key]) : '—';
    }
    byId('entry-preview').textContent = purchase ? amountFormatter.format(Number(purchase.down_payment)) : '—';
    const limit = byId('financing-limit');
    const source = purchase && Number(purchase.financing_base) > 0 ? purchase.financing_limit : '';
    limit.dataset.source = source;
    limit.textContent = source === 'appraisal' ? 'Precio de tasación' : source === 'purchase' ? 'Precio de compra' : '—';
    fields.additional_purchase_costs.placeholder = purchase && Number(purchase.estimated_costs) > 0
      ? displayDecimal(purchase.estimated_costs) : '';
    positionVisibleHints();
  }

  simulationForm.addEventListener('input', (event) => {
    const field = event.target;
    clearFieldError(field);
    if (field.dataset.productField) {
      const product = linkedProducts.find(({ id }) => id === field.dataset.id);
      if (product) product[field.dataset.productField] = field.value;
      return;
    }
    updatePreview();
  });

  catalogForm.addEventListener('input', (event) => clearFieldError(event.target));

  function renderLinkedProducts() {
    const linkedIds = new Set(linkedProducts.map(({ id }) => id));
    const select = byId('product-select');
    const selected = select.value;
    select.replaceChildren();
    for (const [category, label] of Object.entries(categories)) {
      const group = document.createElement('optgroup');
      group.label = label;
      for (const product of catalog) {
        if (product.category === category && !linkedIds.has(product.id)) {
          group.append(new Option(product.name, product.id));
        }
      }
      if (group.children.length) select.append(group);
    }
    const available = select.options.length > 0;
    select.disabled = !available;
    byId('link-product').disabled = !available;
    if (!available) select.append(new Option('No hay más productos disponibles', ''));
    if ([...select.options].some(({ value }) => value === selected)) select.value = selected;

    const container = byId('linked-products');
    if (!linkedProducts.length) {
      container.innerHTML = '<p class="empty">Añade productos del catálogo para incluirlos en la simulación.</p>';
      return;
    }
    container.innerHTML = '<ul class="linked-list">' + linkedProducts.map((product) => {
      const fields = Object.entries(productFields).map(([key, label]) => {
        const unit = key === 'bonus_percent' ? '%' : '€';
        const description = unit === '€' ? ' aria-describedby="linked-cost-info"' : '';
        return '<label>' + esc(label) + '<span class="with-unit">'
          + '<input type="text" inputmode="decimal" aria-label="' + esc(label + ' — ' + product.name)
          + '"' + description + ' data-product-field="' + key + '" data-id="' + esc(product.id) + '" value="' + esc(product[key]) + '">'
          + '<span>' + unit + '</span></span></label>';
      }).join('');
      return '<li><div class="card-header"><h3>' + esc(product.name) + '</h3>'
        + action('unlink', product.id, 'Quitar', 'Quitar producto') + '</div>'
        + '<div class="linked-fields">' + fields + '</div></li>';
    }).join('') + '</ul>';
  }

  function editableProduct(product) {
    const copy = { ...product };
    for (const key of Object.keys(productFields)) copy[key] = displayDecimal(copy[key]);
    return copy;
  }

  function refreshLinkedProduct(product) {
    linkedProducts = linkedProducts.map((item) => item.id === product.id ? editableProduct(product) : item);
  }

  byId('link-product').addEventListener('click', () => {
    const product = catalog.find(({ id }) => id === byId('product-select').value);
    if (!product || linkedProducts.some(({ id }) => id === product.id)) return;
    linkedProducts.push(editableProduct(product));
    renderLinkedProducts();
  });

  function action(kind, id, label, title = label, disabled = false) {
    const icons = {
      unlink: 'trash',
      'delete-product': 'trash',
      'delete-simulation': 'trash',
      'edit-product': 'edit',
      'edit-simulation': 'edit',
      'copy-simulation': 'copy',
      'restore-product': 'restore',
      amortization: 'calendar',
      balance: 'wallet',
    };
    const icon = icons[kind];
    const danger = icon === 'trash';
    const iconOnly = danger || icon === 'edit' || icon === 'restore' || icon === 'copy';
    const appearance = danger ? ' danger' : iconOnly ? ' icon-only' : '';
    return '<button type="button" class="secondary' + appearance + '" data-action="' + kind
      + '" data-id="' + esc(id) + '" aria-label="' + esc(title) + '" title="' + esc(title) + '"'
      + (disabled ? ' disabled' : '') + '>'
      + (icon ? uiIcon(icon) : '') + (iconOnly ? '' : ' ' + esc(label)) + '</button>';
  }

  function table(headings, rows) {
    return '<div class="table-scroll"><table><thead><tr>'
      + headings.map((heading) => '<th scope="col">' + esc(heading) + '</th>').join('')
      + '</tr></thead><tbody>'
      + rows.map((row) => '<tr>' + row.map((cell) => '<td>' + cell + '</td>').join('') + '</tr>').join('')
      + '</tbody></table></div>';
  }

  function renderCatalog() {
    byId('catalog-products').innerHTML = Object.entries(categories).map(([category, name]) => {
      const items = catalog.filter((product) => product.category === category);
      if (!items.length) return '';
      return '<h3 class="category-title">' + esc(name) + '</h3>'
        + table(['Producto', ...Object.values(productFields), ''], items.map((item) => [
          esc(item.name),
          esc(currency(item.annual_cost_with_bank)),
          esc(currency(item.annual_cost_external)),
          esc(percent(item.bonus_percent)),
          '<div class="row-actions">' + action('edit-product', item.id, 'Editar', 'Editar producto')
            + (defaultIds.has(item.id)
              ? action('restore-product', item.id, 'Restaurar', 'Restaurar producto base')
              : action('delete-product', item.id, 'Eliminar', 'Eliminar producto')) + '</div>',
        ]));
    }).join('');
  }

  function resetCatalogForm() {
    editingProductId = null;
    catalogForm.reset();
    for (const field of catalogForm.elements) {
      field.disabled = false;
      clearFieldError(field);
    }
    byId('save-product').innerHTML = uiIcon('add') + ' Añadir producto';
    byId('cancel-edit').hidden = true;
  }

  function editProduct(id) {
    const product = catalog.find((item) => item.id === id);
    if (!product) return;
    resetCatalogForm();
    editingProductId = id;
    const fields = catalogForm.elements;
    fields.catalog_name.value = product.name;
    fields.category.value = product.category;
    for (const key of Object.keys(productFields)) fields[key].value = displayDecimal(product[key]);
    fields.catalog_name.disabled = fields.category.disabled = defaultIds.has(id);
    byId('save-product').innerHTML = uiIcon('check') + ' Guardar cambios';
    byId('cancel-edit').hidden = false;
    (fields.catalog_name.disabled ? fields.annual_cost_with_bank : fields.catalog_name).focus();
  }

  function updateCatalog() {
    const saved = save(keys.catalog, catalog);
    renderCatalog();
    renderLinkedProducts();
    return saved;
  }

  byId('cancel-edit').addEventListener('click', resetCatalogForm);

  catalogForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const fields = catalogForm.elements;
    notify('');
    try {
      const product = readValidatedForm(catalogForm, (check) => ({
        id: editingProductId ?? createId(),
        name: check(() => readText(fields.catalog_name, 'El nombre del producto es obligatorio.')),
        category: check(() => readText(fields.category, 'La categoría es obligatoria.')),
        annual_cost_with_bank: check(() => readDecimal(fields.annual_cost_with_bank)),
        annual_cost_external: check(() => readDecimal(fields.annual_cost_external)),
        bonus_percent: check(() => {
          const value = readDecimal(fields.bonus_percent, 4);
          checkBonus(fields.bonus_percent, value);
          return value;
        }),
      }));
      if (!product) return;
      if (editingProductId) {
        catalog = catalog.map((item) => item.id === editingProductId ? product : item);
        refreshLinkedProduct(product);
      } else {
        catalog.push(product);
      }
      notify(editingProductId ? 'Producto actualizado.' : 'Producto añadido al catálogo.');
      resetCatalogForm();
      updateCatalog();
    } catch (error) {
      notify(error.message, true);
    }
  });

  function setEditingSimulation(item) {
    editingSimulation = item;
    byId('mortgage-title').textContent = item ? 'Editar hipoteca' : 'Nueva hipoteca';
    byId('mortgage-submit-label').textContent = item ? 'Recalcular' : 'Calcular';
  }

  function loadSimulation(item, editing) {
    resetSimulationForm();
    const { input } = item;
    const fields = simulationForm.elements;
    if (editing) setEditingSimulation(item);

    fields.name.value = editing ? input.name : ('Copia de ' + input.name).slice(0, fields.name.maxLength);
    fields.entity.value = input.entity;
    fields.property_price.value = displayDecimal(input.property_price);
    fields.appraisal_value.value = displayDecimal(input.appraisal_value ?? '');
    fields.financing_percent.value = input.financing_percent;
    fields.vat_itp_percent.value = input.vat_itp_percent;
    fields.base_tin_percent.value = displayDecimal(input.base_tin_percent);
    fields.term_years.value = input.term_years;
    fields.opening_fee.value = displayDecimal(input.loan_apr_costs.opening_fee);
    fields.additional_purchase_costs.value = input.automatic_purchase_costs
      ? '' : displayDecimal(input.additional_purchase_costs);
    linkedProducts = input.products.map(editableProduct);
    renderLinkedProducts();
    updatePreview();
    fields.name.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function readSimulation(check, errors) {
    const fields = simulationForm.elements;
    const name = check(() => readText(fields.name, 'El nombre de la simulación es obligatorio.'));
    const entity = check(() => readText(fields.entity, 'El nombre de la entidad bancaria es obligatorio.'));
    const purchaseInputs = readPurchaseInputs(fields, (field) => check(() => readDecimal(field)));
    const price = Number(purchaseInputs.property_price);
    const tin = check(() => {
      readText(fields.base_tin_percent, 'El TIN base es obligatorio.');
      return readDecimal(fields.base_tin_percent, 4);
    });
    const years = Number(fields.term_years.value);

    if (price <= 0 || price > 5_000_000) {
      errors.set(fields.property_price, 'El precio de compra debe ser mayor que 0 y como máximo 5.000.000 €.');
    }
    if (purchaseInputs.appraisal_value !== null && Number(purchaseInputs.appraisal_value) <= 0) {
      errors.set(fields.appraisal_value, 'La tasación debe ser mayor que 0 €.');
    }
    if (!Number.isInteger(years) || years < 1 || years > 50) {
      errors.set(fields.term_years, 'El plazo debe estar entre 1 y 50 años.');
    }
    const identity = (text) => text.trim().toLocaleLowerCase('es-ES');
    if (name && entity && simulations.some((item) =>
      item.id !== editingSimulation?.id
      && identity(item.result.name) === identity(name) && identity(item.result.entity) === identity(entity),
    )) {
      errors.set(fields.name, 'Nombre y entidad ya existen.');
    }

    const products = linkedProducts.map((product) => {
      const normalized = { ...product };
      for (const input of byId('linked-products').querySelectorAll('[data-product-field]')) {
        if (input.dataset.id !== product.id) continue;
        const key = input.dataset.productField;
        normalized[key] = check(() => {
          const value = readDecimal(input, key === 'bonus_percent' ? 4 : 2);
          if (key === 'bonus_percent') checkBonus(input, value);
          return value;
        });
      }
      return normalized;
    });
    const canEstimate = !Object.values(purchaseInputs).includes(undefined)
      && !errors.has(fields.property_price) && !errors.has(fields.appraisal_value);
    const purchase = canEstimate ? estimatePurchase(purchaseInputs) : null;
    if (purchase && Number(purchase.loan_amount) <= 0) {
      errors.set(fields.financing_percent, 'El préstamo calculado debe ser mayor que 0 €.');
    }
    if (errors.size || !purchase) return null;

    return {
      name,
      entity,
      property_price: purchaseInputs.property_price,
      appraisal_value: purchaseInputs.appraisal_value,
      financing_percent: purchaseInputs.financing_percent,
      down_payment: purchase.down_payment,
      additional_purchase_costs: purchase.additional_purchase_costs,
      automatic_purchase_costs: purchaseInputs.additional_purchase_costs === null,
      vat_itp_percent: purchaseInputs.vat_itp_percent,
      base_tin_percent: tin,
      term_years: String(years),
      loan_apr_costs: { opening_fee: purchase.opening_fee },
      products,
    };
  }

  simulationForm.addEventListener('submit', (event) => {
    event.preventDefault();
    notify('');
    try {
      const input = readValidatedForm(simulationForm, readSimulation);
      if (!input) return;
      const result = calculateSimulation(input);
      const edit = editingSimulation;
      const timestamp = new Date().toISOString();
      const simulation = {
        id: edit?.id ?? createId(),
        createdAt: edit ? edit.createdAt : timestamp,
        updatedAt: timestamp,
        input,
        result,
      };
      if (edit) {
        simulations = simulations.map((item) => item.id === simulation.id ? simulation : item);
      } else {
        simulations.unshift(simulation);
      }
      save(keys.simulations, simulations);
      renderSimulations();
      if (edit) resetSimulationForm();
      notify(edit ? 'Simulación actualizada.' : 'Simulación añadida a la comparativa.');
    } catch (error) {
      notify(error.message, true);
    }
  });

  function bestScenario(item) {
    return item.input.products.length && Number(item.result.comparison.total_difference) <= 0
      ? 'with_bonus' : 'without_bonus';
  }

  function renderScenarioTable(item, hasProducts) {
    const { result } = item;
    const best = bestScenario(item);
    const metrics = [
      ['TIN', 'tin_percent', percent],
      ['TAE', 'official_apr_percent', percent],
      ['Cuota / mes', 'total_monthly_payment', currency],
      ['Vinculados / mes', 'monthly_products_cost', currency],
      ['Intereses a pagar', 'total_interest', currency],
      ['Coste final', 'total_cost', currency],
    ];
    const keys = Object.keys(scenarios);
    return '<div class="table-scroll"><table class="scenarios"><thead><tr><th scope="col">Escenario</th>'
      + keys.map((key) => '<th scope="col" class="number' + (key === best ? ' best' : '') + '">'
        + scenarios[key] + '</th>').join('')
      + '</tr></thead><tbody>'
      + metrics.map(([label, key, format]) => '<tr><th scope="row">' + label + '</th>'
        + keys.map((scenario) => '<td class="number">'
          + (scenario === 'with_bonus' && !hasProducts ? '-' : esc(format(result[scenario][key])))
          + '</td>').join('')
        + '</tr>').join('')
      + '<tr><th scope="row">Bonificación</th><td class="number">-</td>'
      + '<td class="number">' + (hasProducts ? esc(percent(result.bonus_total_percent)) : '-') + '</td></tr>'
      + '</tbody></table></div>';
  }

  function renderSimulation(item, isBest) {
    const { result, input, id } = item;
    const hasProducts = Boolean(input.products.length);
    const difference = (amount) => hasProducts ? esc(currency(amount)) : '-';
    const badge = isBest
      ? '<span class="best-badge" title="Menor coste total">' + uiIcon('check') + ' Mejor opción</span>'
      : '';
    return '<article class="simulation' + (isBest ? ' simulation-best' : '') + '">'
      + '<div class="card-header"><h3>' + esc(result.name) + '</h3><div class="simulation-actions">' + badge
      + action('edit-simulation', id, 'Editar', 'Editar hipoteca')
      + action('copy-simulation', id, 'Copiar', 'Copiar datos de la hipoteca')
      + action('delete-simulation', id, 'Eliminar', 'Eliminar simulación') + '</div></div>'
      + '<p class="bank">'
      + bankMark(result.entity)
      + esc(result.entity) + ' · ' + esc(input.term_years) + ' años</p>'
      + '<dl class="balance-summary"><div><dt>Préstamo</dt><dd>' + esc(currency(result.loan_amount)) + '</dd></div>'
      + '<div><dt>Ahorro requerido</dt><dd>' + esc(currency(result.initial_outlay)) + '</dd></div></dl>'
      + renderScenarioTable(item, hasProducts)
      + '<dl class="balance-summary"><div><dt>Diferencia mensual</dt><dd>' + difference(result.comparison.monthly_difference) + '</dd></div>'
      + '<div><dt>Diferencia total</dt><dd>' + difference(result.comparison.total_difference) + '</dd></div></dl>'
      + '<div class="row-actions">' + action('amortization', id, 'Amortización')
      + action('balance', id, 'Balance de productos', 'Balance de productos', !result.product_analysis.length)
      + '</div></article>';
  }

  function renderSimulations() {
    const container = byId('saved-simulations');
    if (!simulations.length) {
      container.innerHTML = '<p class="empty">Aún no hay simulaciones calculadas.</p>';
      return;
    }
    const preferred = (item) => item.result[bestScenario(item)];
    const best = simulations.reduce((lowest, item) => {
      const candidate = preferred(item);
      const current = preferred(lowest);
      const difference = Number(candidate.total_cost) - Number(current.total_cost)
        || Number(candidate.total_monthly_payment) - Number(current.total_monthly_payment);
      return difference < 0 ? item : lowest;
    });
    const chronological = [...simulations].reverse().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    container.innerHTML = '<div class="simulations">'
      + chronological.map((item) => renderSimulation(item, item === best)).join('') + '</div>';
  }

  function openAmortization(item) {
    amortization = { item, scenario: bestScenario(item), size: pageSizes[0], page: 1 };
    byId('details-title').innerHTML = uiIcon('calendar') + ' Tabla de amortización';
    byId('details-content').innerHTML = amortizationContext(item);
    details.showModal();
    changeSchedule(amortization.scenario);
  }

  function amortizationContext(item) {
    return '<p class="bank">' + bankMark(item.result.entity)
      + esc(item.result.entity) + ' · ' + esc(item.result.name) + '</p>';
  }

  function showAmortizationError(message) {
    const error = byId('amortization-error');
    error.textContent = message;
    error.hidden = !message;
  }

  function changeSchedule(scenario) {
    try {
      amortization.rows = getAmortizationSchedule(amortization.item, scenario);
      amortization.scenario = scenario;
      amortization.page = 1;
      renderAmortization();
      showAmortizationError('');
    } catch {
      showAmortizationError('No se pudo cargar la tabla de amortización.');
    }
  }

  function renderAmortization() {
    const { item, scenario, size, page, rows } = amortization;
    const lastPage = Math.ceil(rows.length / size);
    const start = (page - 1) * size;
    const currentRows = rows.slice(start, start + size);
    const hasProducts = Boolean(item.input.products.length);
    const scenarioButtons = Object.entries(scenarios).map(([key, label]) =>
      '<button class="secondary" type="button" data-action="scenario" data-id="' + key
      + '" aria-pressed="' + (key === scenario) + '"' + (key === 'with_bonus' && !hasProducts ? ' disabled' : '')
      + '>' + label + '</button>',
    ).join('');
    const sizeOptions = pageSizes.map((value) =>
      '<option value="' + value + '"' + (value === size ? ' selected' : '') + '>' + value + '</option>',
    ).join('');
    byId('details-content').innerHTML = amortizationContext(item)
      + '<div class="row-actions" role="group" aria-label="Escenario de amortización">' + scenarioButtons + '</div>'
      + '<div class="amortization-table">' + table(['Cuota', 'Pago', 'Interés', 'Amortizado', 'Pendiente'], currentRows.map((row) => [
        row.installment_number, ...[row.payment, row.interest, row.principal, row.remaining_balance].map((value) => esc(currency(value))),
      ])) + '</div>'
      + '<div class="pagination">'
      + '<label class="page-size">Cuotas por página <select id="amortization-size">' + sizeOptions + '</select></label>'
      + '<div class="page-links" role="group" aria-label="Paginación">'
      + action('page', page - 1, 'Anterior', 'Anterior', page <= 1)
      + '<span>' + (start + 1) + '–' + (start + currentRows.length) + ' de ' + rows.length + ' cuotas</span>'
      + action('page', page + 1, 'Siguiente', 'Siguiente', page >= lastPage) + '</div></div>';
  }

  function openBalance(item) {
    byId('details-title').innerHTML = uiIcon('wallet') + ' Balance de productos';
    byId('details-content').innerHTML = '<p>' + esc(item.result.entity) + ' · ' + esc(item.result.name) + '</p>'
      + table(['Producto', 'Con bonif.', 'Sin bonif.', 'Ahorro estimado', 'Balance'], item.result.product_analysis.map((product) => [
        esc(product.name),
        ...[product.annual_cost_with_bonus, product.annual_cost_without_bonus,
          product.estimated_annual_savings, product.annual_net_balance].map((value) => esc(currency(value))),
      ]));
    details.showModal();
  }

  byId('linked-products').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action="unlink"]');
    if (!button) return;
    linkedProducts = linkedProducts.filter(({ id }) => id !== button.dataset.id);
    renderLinkedProducts();
  });

  byId('catalog-products').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action: kind, id } = button.dataset;
    if (kind === 'edit-product') {
      editProduct(id);
      return;
    }
    if (kind === 'restore-product') {
      const base = defaultCatalog.find((item) => item.id === id);
      if (!base) return;
      catalog = catalog.map((item) => item.id === id ? base : item);
      refreshLinkedProduct(base);
      notify('Producto base restaurado.');
    } else if (kind === 'delete-product') {
      catalog = catalog.filter((item) => item.id !== id);
      linkedProducts = linkedProducts.filter((item) => item.id !== id);
      notify('Producto eliminado.');
    }
    if (editingProductId === id) resetCatalogForm();
    updateCatalog();
  });

  byId('saved-simulations').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action: kind, id } = button.dataset;
    const item = simulations.find((simulation) => simulation.id === id);
    if (!item) return;
    if (kind === 'edit-simulation') loadSimulation(item, true);
    if (kind === 'copy-simulation') loadSimulation(item, false);
    if (kind === 'amortization') openAmortization(item);
    if (kind === 'balance') openBalance(item);
    if (kind === 'delete-simulation') {
      simulations = simulations.filter((simulation) => simulation.id !== id);
      if (editingSimulation?.id === id) resetSimulationForm();
      save(keys.simulations, simulations);
      renderSimulations();
      notify('');
      showTemporaryNotice('comparison-status', 'Simulación eliminada.');
    }
  });

  byId('details-content').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button || !amortization) return;
    const { action: kind, id } = button.dataset;
    if (kind === 'scenario') changeSchedule(id);
    if (kind === 'page') {
      amortization.page = Number(id);
      renderAmortization();
    }
    byId('details-content').querySelector('button[data-action="' + kind + '"][data-id="' + id + '"]:not(:disabled)')
      ?.focus();
  });
  byId('details-content').addEventListener('change', (event) => {
    if (!amortization || event.target.id !== 'amortization-size') return;
    amortization.size = Number(event.target.value);
    amortization.page = 1;
    renderAmortization();
    byId('amortization-size').focus();
  });
  details.addEventListener('close', () => {
    amortization = null;
    showAmortizationError('');
  });

  function resetSimulationForm() {
    setEditingSimulation(null);
    closeBankOptions();
    const purchaseFields = simulationForm.querySelector('.purchase-fields');
    for (const field of purchaseFields.querySelectorAll('input')) {
      field.value = field.defaultValue;
    }
    for (const field of purchaseFields.querySelectorAll('[aria-invalid]')) {
      clearFieldError(field);
    }
    updatePreview();
    notify('');
  }

  byId('clear-mortgage').addEventListener('click', () => {
    linkedProducts = [];
    resetSimulationForm();
    renderLinkedProducts();
  });

  function replaceSavedData(nextCatalog, nextSimulations, modifiedAt) {
    if (!writeSavedData([[keys.catalog, nextCatalog], [keys.simulations, nextSimulations]], modifiedAt)) {
      return false;
    }

    catalog = nextCatalog;
    simulations = nextSimulations;
    lastModified = modifiedAt;
    linkedProducts = [];
    resetSimulationForm();
    resetCatalogForm();
    renderCatalog();
    renderLinkedProducts();
    renderSimulations();
    return true;
  }

  function isStoredAmount(value) {
    return typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value));
  }

  function validProductList(products) {
    return Array.isArray(products)
      && products.every((product) => product && typeof product.id === 'string' && product.id
        && typeof product.name === 'string' && product.name.trim()
        && Object.hasOwn(categories, product.category)
        && Object.keys(productFields).every((key) => isStoredAmount(product[key])))
      && new Set(products.map(({ id }) => id)).size === products.length;
  }

  function validCatalog(products) {
    return validProductList(products) && defaultCatalog.every((base) =>
      products.some(({ id, name, category }) => id === base.id && name === base.name && category === base.category),
    );
  }

  function validDate(value) {
    return typeof value === 'string' && Number.isFinite(Date.parse(value))
      && new Date(value).toISOString() === value;
  }

  function validSavedSimulation(item) {
    const input = item?.input;
    if (typeof item?.id !== 'string' || !item.id || !input || !validProductList(input.products)
      || !validDate(item.createdAt) || !validDate(item.updatedAt)) return false;
    const amounts = [input.property_price, input.down_payment, input.additional_purchase_costs,
      input.vat_itp_percent, input.base_tin_percent, input.loan_apr_costs?.opening_fee];
    return amounts.every(isStoredAmount) && Number(input.property_price) > 0
      && (input.appraisal_value === null || (isStoredAmount(input.appraisal_value) && Number(input.appraisal_value) > 0))
      && typeof input.financing_percent === 'string' && /^\d+$/.test(input.financing_percent)
      && Number(input.financing_percent) >= 50 && Number(input.financing_percent) <= 100
      && /^\d+(?:\.\d)?$/.test(input.vat_itp_percent) && Number(input.vat_itp_percent) <= 25
      && typeof input.automatic_purchase_costs === 'boolean'
      && typeof input.name === 'string' && input.name.trim() && typeof input.entity === 'string' && input.entity.trim();
  }

  function formatProfileDate(date) {
    return date ? `${profileDateFormat.format(new Date(date))} UTC` : 'Sin fecha registrada';
  }

  async function encodeDataCopy() {
    const savedInputs = simulations.map(({ id, createdAt, updatedAt, input }) => ({ id, createdAt, updatedAt, input }));
    const json = JSON.stringify({
      app: 'mortgage-simulator', version: 1, appVersion: APP_VERSION, lastModified, catalog, simulations: savedInputs,
    });
    const blob = new Blob([json]);
    if (blob.size > MAX_DATA_COPY_BYTES) throw new Error('Copia demasiado grande.');
    const compressed = blob.stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
    if (bytes.length > MAX_DATA_COPY_BYTES) throw new Error('Copia demasiado grande.');
    return DATA_COPY_PREFIX + btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  }

  async function decodeDataCopy(code) {
    const compact = code.replace(/\s/g, '');
    if (!compact.startsWith(DATA_COPY_PREFIX)
      || compact.length > DATA_COPY_PREFIX.length + Math.ceil(MAX_DATA_COPY_BYTES / 3) * 4) {
      throw new Error('Formato de copia inválido.');
    }
    const bytes = Uint8Array.from(atob(compact.slice(DATA_COPY_PREFIX.length)), (char) => char.charCodeAt(0));
    if (bytes.length > MAX_DATA_COPY_BYTES) throw new Error('Copia demasiado grande.');
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0;
    let json = '';
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        size += chunk.value.length;
        if (size > MAX_DATA_COPY_BYTES) throw new Error('Copia demasiado grande.');
        json += decoder.decode(chunk.value, { stream: true });
      }
      return validateDataCopy(JSON.parse(json + decoder.decode()));
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  function validateDataCopy(data) {
    if (data?.app !== 'mortgage-simulator' || data.version !== 1
      || typeof data.appVersion !== 'string' || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(data.appVersion)
      || (data.lastModified !== null && !validDate(data.lastModified))
      || !validCatalog(data.catalog) || !Array.isArray(data.simulations)) {
      throw new Error('Formato de copia inválido.');
    }
    const importedSimulations = data.simulations.map((item) => {
      if (!validSavedSimulation(item)) throw new Error('Simulación inválida.');
      const { id, createdAt, updatedAt, input } = item;
      return {
        id, createdAt, updatedAt, input, result: calculateSimulation(input),
      };
    });
    if (new Set(importedSimulations.map(({ id }) => id)).size !== importedSimulations.length) {
      throw new Error('La copia contiene simulaciones duplicadas.');
    }
    return { catalog: data.catalog, simulations: importedSimulations, lastModified: data.lastModified, appVersion: data.appVersion };
  }

  function isCurrentDataDialog(session) {
    return dataDialog.open && session === dataDialogSession;
  }

  openDataButton.addEventListener('click', async () => {
    const session = ++dataDialogSession;
    dataExport.value = '';
    dataImport.value = '';
    copyDataButton.disabled = true;
    importDataButton.disabled = false;
    copyDataStatus.textContent = 'Generando código…';
    importDataStatus.textContent = '';
    const modifiedDate = document.createElement(lastModified ? 'time' : 'span');
    modifiedDate.textContent = formatProfileDate(lastModified);
    if (lastModified) modifiedDate.dateTime = lastModified;
    byId('data-last-modified').replaceChildren(modifiedDate);
    dataDialog.showModal();
    try {
      const code = await encodeDataCopy();
      if (!isCurrentDataDialog(session)) return;
      dataExport.value = code;
      copyDataButton.disabled = false;
      copyDataStatus.textContent = '';
    } catch {
      if (isCurrentDataDialog(session)) {
        copyDataStatus.textContent = 'No se pudo generar el código del perfil en este navegador.';
      }
    }
  });
  dataDialog.addEventListener('close', () => {
    byId('data-storage-warning').replaceChildren();
    openDataButton.focus();
  });

  copyDataButton.addEventListener('click', async () => {
    const session = dataDialogSession;
    copyDataButton.disabled = true;
    try {
      await navigator.clipboard.writeText(dataExport.value);
      if (!isCurrentDataDialog(session)) return;
      copyDataStatus.textContent = 'Código copiado';
      setTimeout(() => {
        if (!isCurrentDataDialog(session)) return;
        copyDataButton.disabled = false;
        copyDataStatus.textContent = '';
      }, 2000);
    } catch {
      if (!isCurrentDataDialog(session)) return;
      copyDataButton.disabled = false;
      dataExport.focus();
      dataExport.select();
      copyDataStatus.textContent = 'Copia el código seleccionado.';
    }
  });

  byId('data-import-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (importDataButton.disabled) return;
    const session = dataDialogSession;
    const code = dataImport.value;
    importDataButton.disabled = true;
    importDataStatus.textContent = 'Revisando código…';
    try {
      let data;
      try {
        data = await decodeDataCopy(code);
      } catch {
        if (isCurrentDataDialog(session)) {
          importDataStatus.textContent = 'El código del perfil es inválido, está incompleto o no es compatible.';
        }
        return;
      }
      if (!isCurrentDataDialog(session)) return;
      if (dataImport.value !== code) {
        importDataStatus.textContent = 'El código cambió durante la revisión. Pulsa «Revisar e importar» de nuevo.';
        return;
      }
      importDataStatus.textContent = '';
      const source = `Copia exportada con la versión ${data.appVersion}`;
      const modifiedDate = formatProfileDate(data.lastModified);
      if (!window.confirm(`${source}\nÚltima modificación: ${modifiedDate}\n\nSe reemplazarán las simulaciones guardadas y el catálogo de este navegador. ¿Importar el perfil?`)) return;
      if (replaceSavedData(data.catalog, data.simulations, data.lastModified)) {
        dataDialog.close();
        showTemporaryNotice('local-data-status', 'Perfil importado');
      }
    } finally {
      if (isCurrentDataDialog(session)) importDataButton.disabled = false;
    }
  });

  byId('clear').addEventListener('click', () => {
    if (!window.confirm('¿Borrar las simulaciones guardadas y restaurar el catálogo inicial?')) return;
    if (replaceSavedData([...defaultCatalog], [], new Date().toISOString())) {
      dataDialog.close();
      showTemporaryNotice('local-data-status', 'Datos locales borrados');
    }
  });

  catalogForm.elements.category.append(...Object.entries(categories).map(([id, name]) => new Option(name, id)));
  byId('app-version').textContent = `v${APP_VERSION}`;
  byId('notary-rate').textContent = percent(purchaseExpenseRates.notary);
  byId('registry-rate').textContent = percent(purchaseExpenseRates.registry);
  renderCatalog();
  renderLinkedProducts();
  renderSimulations();
  updatePreview();
})();
