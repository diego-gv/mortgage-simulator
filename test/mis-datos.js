const frame = document.getElementById('app');
const summary = document.getElementById('summary');
const results = document.getElementById('results');
const catalogKey = 'mortgage-simulator.catalog';
const metadataKey = 'mortgage-simulator.lastModified';
const storageError = 'El navegador no ha podido leer o guardar los datos locales.';
const productName = 'Seguro de prueba';
const mortgageName = 'Hipoteca de prueba';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function prepareApp() {
  // Keep the test data across iframe loads without touching the browser's real storage.
  const environment = parent.mortgageTestEnvironment;
  const { storage } = environment;
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => environment.write(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
  });
  window.confirm = (message) => environment.confirm(message);
}

async function loadApp(html) {
  const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  frame.srcdoc = html;
  await loaded;
  const app = frame.contentDocument;
  assert(app.getElementById('product-select').options.length > 0, 'No se inició el simulador.');
  return app;
}

function click(app, id) {
  app.getElementById(id).click();
}

function waitForChange(target, options) {
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(() => {
      clearTimeout(timeout);
      observer.disconnect();
      resolve();
    });
    const timeout = setTimeout(() => {
      observer.disconnect();
      reject(new Error('No se actualizó la ventana de datos.'));
    }, 3000);
    observer.observe(target, options);
  });
}

function createProfile(app) {
  click(app, 'open-catalog');
  const catalog = app.getElementById('catalog-form');
  catalog.elements.catalog_name.value = productName;
  catalog.elements.annual_cost_with_bank.value = '250';
  catalog.elements.bonus_percent.value = '0,2';
  click(app, 'save-product');
  app.getElementById('catalog-dialog').close();

  const form = app.getElementById('simulation-form');
  form.elements.name.value = mortgageName;
  form.elements.entity.value = 'Banco de prueba';
  form.elements.property_price.value = '250.000';
  form.requestSubmit();
  assert(hasMortgage(app), 'La simulación de prueba no se creó.');
  assert(hasProduct(app, productName), 'El producto de prueba no se creó.');
}

function hasMortgage(app) {
  return app.getElementById('saved-simulations').textContent.includes(mortgageName);
}

function hasProduct(app, name) {
  return [...app.getElementById('product-select').options].some((option) => option.text === name);
}

function productNames(app) {
  return [...app.getElementById('product-select').options].map(({ text }) => text).join('\n');
}

const tests = [
  ['Cancelar conserva la simulación y el catálogo', async ({ app, reload, storage, environment }) => {
    const before = JSON.stringify([...storage]);
    environment.confirm = () => false;
    click(app, 'open-data');
    click(app, 'clear');
    assert(app.getElementById('data-dialog').open, 'La ventana se cerró al cancelar.');
    assert(JSON.stringify([...storage]) === before, 'Cancelar modificó los datos guardados.');
    app = await reload();
    assert(hasMortgage(app) && hasProduct(app, productName), 'Se perdieron datos al recargar.');
  }],
  ['Confirmar limpia las simulaciones y restaura el catálogo tras recargar', async ({ app, reload, originalProducts }) => {
    click(app, 'open-data');
    click(app, 'clear');
    assert(!app.getElementById('data-dialog').open, 'La ventana sigue abierta tras limpiar los datos.');
    app = await reload();
    assert(!app.querySelector('#saved-simulations [data-action]'), 'Quedaron simulaciones guardadas.');
    assert(productNames(app) === originalProducts, 'No se restauró el catálogo inicial.');
  }],
  ['Un fallo de guardado deja la ventana abierta y revierte los datos escritos', async ({ app, reload, storage, environment }) => {
    const before = JSON.stringify([...storage]);
    environment.write = (key, value) => {
      if (key === metadataKey) throw new DOMException('Cuota agotada', 'QuotaExceededError');
      storage.set(key, value);
    };
    click(app, 'open-data');
    click(app, 'clear');
    assert(app.getElementById('data-dialog').open, 'La ventana se cerró pese al fallo.');
    assert(app.getElementById('data-storage-warning').textContent === storageError, 'No apareció el aviso de guardado.');
    assert(JSON.stringify([...storage]) === before, 'No se revirtieron los datos escritos.');
    app = await reload();
    assert(hasMortgage(app) && hasProduct(app, productName), 'Se perdieron datos al recargar.');
  }],
  ['La reversión conserva un cambio concurrente y restaura las demás claves', async ({ app, reload, storage, environment }) => {
    const concurrentName = 'Seguro de otra pestaña';
    const concurrentCatalog = JSON.stringify(JSON.parse(storage.get(catalogKey)).map((product) =>
      product.name === productName ? { ...product, name: concurrentName } : product,
    ));
    environment.write = (key, value) => {
      if (key === metadataKey) {
        storage.set(catalogKey, concurrentCatalog);
        throw new DOMException('Cuota agotada', 'QuotaExceededError');
      }
      storage.set(key, value);
    };
    click(app, 'open-data');
    click(app, 'clear');
    app = await reload();
    assert(hasProduct(app, concurrentName), 'Se sobrescribió el catálogo de la otra pestaña.');
    assert(hasMortgage(app), 'No se restauraron las simulaciones.');
  }],
  ['Una copia MS1 restaura el perfil y conserva su fecha', async ({ app, reload, storage }) => {
    const originalDate = storage.get(metadataKey);
    click(app, 'open-data');
    const exportField = app.getElementById('data-export');
    if (!exportField.value) {
      await waitForChange(app.getElementById('copy-data'), { attributes: true, attributeFilter: ['disabled'] });
    }
    const code = exportField.value;
    assert(code.startsWith('MS1:'), 'No se generó una copia MS1.');
    click(app, 'clear');
    app = await reload();
    click(app, 'open-data');
    const dialog = app.getElementById('data-dialog');
    const closed = waitForChange(dialog, { attributes: true, attributeFilter: ['open'] });
    app.getElementById('data-import').value = code;
    click(app, 'import-data');
    await closed;
    app = await reload();
    assert(hasMortgage(app) && hasProduct(app, productName), 'No se restauró el perfil de la copia.');
    assert(storage.get(metadataKey) === originalDate, 'Cambió la fecha de modificación de la copia.');
  }],
  ['Una copia sin el prefijo MS1 se rechaza sin modificar el perfil', async ({ app, storage }) => {
    const before = JSON.stringify([...storage]);
    click(app, 'open-data');
    app.getElementById('data-import').value = JSON.stringify({
      app: 'mortgage-simulator', version: 1, catalog: JSON.parse(storage.get(catalogKey)), simulations: [],
    });
    const status = app.getElementById('data-import-status');
    click(app, 'import-data');
    await waitForChange(status, { childList: true });
    assert(status.textContent.includes('inválido'), 'No se rechazó la copia.');
    assert(JSON.stringify([...storage]) === before, 'La copia inválida modificó el perfil.');
  }],
];

try {
  const response = await fetch('../index.html');
  assert(response.ok, 'No se pudo cargar el simulador.');
  const base = new URL('../', location.href);
  const html = (await response.text()).replace('<head>',
    `<head><base href="${base}"><script>(${prepareApp})();</script>`,
  );
  const reload = () => loadApp(html);
  let failures = 0;
  for (const [name, run] of tests) {
    const storage = new Map();
    const environment = {
      storage,
      confirm: () => true,
      write: (key, value) => storage.set(key, value),
    };
    window.mortgageTestEnvironment = environment;
    const result = document.createElement('li');
    try {
      const app = await reload();
      const originalProducts = productNames(app);
      createProfile(app);
      await run({ app, reload, originalProducts, storage, environment });
      result.textContent = `Correcto. ${name}`;
    } catch (error) {
      failures++;
      result.textContent = `Falló. ${name}. ${error.message}`;
    }
    results.append(result);
  }
  summary.textContent = `${tests.length - failures} de ${tests.length} pruebas superadas.`;
} catch (error) {
  summary.textContent = error.message;
}
