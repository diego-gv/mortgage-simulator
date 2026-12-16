# 🏠 Simulador de hipotecas

Compara ofertas de hipoteca fija y estima cuánto necesitas ahorrar para comprar. Consulta la cuota, la TAE y el coste total, y comprueba si el descuento en el tipo compensa el coste de los productos vinculados.

**Hipotecas a tipo fijo · Comparativa con y sin bonificaciones · Datos guardados en el navegador**

> Los importes de compra y los resultados de la simulación son estimaciones. Introduce los datos de cada oferta para compararlas.

## Empezar

Abre [`index.html`](index.html) en tu navegador desde una copia local del repositorio. La aplicación funciona con HTML, CSS y JavaScript, sin instalación ni servidor.

1. **Rellena la oferta.** Introduce el precio de compra, la tasación estimada si la conoces, el porcentaje financiable, el TIN y el plazo. Consulta la entrada y el ahorro requerido en **Resumen**.
2. **Añade los productos vinculados.** Selecciónalos en **Productos** e indica su coste anual con la entidad, por libre y la bonificación que aportan. Usa **Catálogo** para añadir o ajustar productos.
3. **Calcula y compara.** Pulsa **Calcular** para guardar cada oferta en **Comparativa de hipotecas**. Compara los escenarios con y sin bonificación y abre **Amortización** para consultar cómo baja el saldo pendiente en cada cuota.

## Cómo se calcula la hipoteca

| Concepto | Qué usa el simulador |
| --- | --- |
| Préstamo | Aplica el porcentaje financiable al menor importe entre el precio de compra y la tasación. Si dejas la tasación vacía, usa el precio de compra. |
| Entrada y ahorro requerido | La entrada es la parte del precio que pagas con fondos propios. El ahorro requerido suma la entrada, los impuestos, la comisión de apertura y los gastos adicionales. |
| Gastos adicionales | Si dejas el campo vacío, el simulador estima el coste de la nota simple, el certificado urbanístico, la tasación, la notaría, el registro y la gestoría. |
| Escenarios | Con bonificación se aplican los descuentos en el TIN y los costes de los productos con la entidad. Sin bonificación se usa el TIN base y el coste de los productos contratados por libre. |

## Mis datos

> El catálogo de productos y las simulaciones guardadas se conservan en el navegador mediante `localStorage`.

Para llevarte tus datos a otro navegador, pulsa **Mis datos** en la cabecera y copia el código de exportación. Para restaurarlos, pega el código en **Código para importar**, pulsa **Revisar e importar** y confirma el reemplazo del perfil completo.

Al revisar una copia se muestran la versión con la que se exportó y la última modificación del perfil en UTC. La fecha se conserva al importar.

En **Mis datos**, pulsa **Limpiar datos** y confirma para borrar las simulaciones guardadas y restaurar el catálogo inicial. Los datos del archivo local, de `localhost` y de GitHub Pages se guardan por separado.

## Mantener el proyecto

La versión sigue el formato mayor.menor.parche. Actualiza `APP_VERSION` en [`assets/js/app.js`](assets/js/app.js) al publicar una versión. El prefijo `MS1:` identifica el formato de la copia y es independiente de la versión de la aplicación.

| Archivo o carpeta | Contenido |
| --- | --- |
| [`index.html`](index.html), [`assets/css/styles.css`](assets/css/styles.css) | Interfaz y estilos. |
| [`assets/js/app.js`](assets/js/app.js) | Formulario, comparativa, catálogo y almacenamiento local. |
| [`assets/js/simulation.js`](assets/js/simulation.js) | Cálculo de la financiación, los escenarios y la amortización. |
| [`assets/banks/`](assets/banks/), [`assets/favicon.png`](assets/favicon.png) | Iconos de entidades y favicon. |
| [`test/`](test/) | Pruebas del motor y de la ventana **Mis datos**. |

### Pruebas

Con Node.js 22 o posterior, ejecuta las pruebas del motor desde la raíz.

```sh
node test/simulation.test.mjs
```

Para comprobar **Mis datos**, ejecuta `python3 -m http.server 8000` desde la raíz y abre <http://localhost:8000/test/mis-datos.html>. Los escenarios usan almacenamiento aislado.

### GitHub Pages

En **Settings → Pages**, elige **Deploy from a branch** y selecciona la rama que contiene la aplicación y **/ (root)**. El archivo [`.nojekyll`](.nojekyll) permite que GitHub Pages publique directamente los archivos estáticos. [Documentación de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)

El proyecto se distribuye con la [licencia MIT](LICENSE).
