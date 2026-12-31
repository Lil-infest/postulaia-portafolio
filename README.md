# PostulaIA

PostulaIA ayuda a revisar un currículum antes de postular a un empleo. Compara el texto del CV con una oferta, identifica qué requisitos aparecen en ambos documentos y permite preparar respuestas para una entrevista.

Esta edición de portafolio corresponde a una versión del proyecto académico desarrollado en INACAP. El historial de desarrollo se conserva en el repositorio privado.

**Desarrollo técnico:** Carlos Benjamín Müller Navarro. Utilicé herramientas de inteligencia artificial bajo mi dirección y revisé el código generado.

## Cómo funciona

- **Comparación local.** El navegador busca competencias de un catálogo en ambos textos. Los documentos permanecen en memoria durante la sesión. Este paso funciona sin enviar los textos a un servidor ni consultar un modelo de IA.
- **Análisis avanzado.** La aplicación calcula una puntuación ponderada según la evidencia del CV. La versión local con servidor permite revisar preguntas para practicar una entrevista.
- **Demostración académica.** El comparador procesa los textos que ingresas. Para el análisis avanzado se usan casos ficticios con respuestas predefinidas. Los créditos, las compras y las recompensas son simulados.

![Ejemplo ficticio con seis coincidencias de ocho. Docker e inglés aparecen en la oferta y no se encuentran en el CV.](docs/comparacion.png)

Una mención en el CV no demuestra dominio de una competencia. Si falta, la persona podría tener ese conocimiento y no haberlo incluido. La puntuación tampoco predice la probabilidad de contratación.

## Probar la demostración

Con Node.js 24 y npm, ejecuta estos comandos desde la raíz del repositorio. La demostración funciona sin credenciales ni servicios de pago.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build:academic
npx --no-install vite preview --mode academic --host 127.0.0.1 --port 4173 --strictPort
```

Abre [la demostración local](http://127.0.0.1:4173), pulsa **Cargar ejemplo ficticio** y luego **Analizar documentos**. El resultado esperado es de 6 coincidencias entre 8 competencias. Pulsa **Limpiar documentos** para probar otros textos.

## Desarrollo y pruebas

La interfaz usa React, TypeScript y Vite. El servidor utiliza Cloudflare Workers y D1. La integración con Workers AI está reservada para ensayos controlados y permanece desactivada en la demostración académica.

```sh
npm run lint
npm test
npm run build
```

[Arquitectura y recorrido de la demostración](docs/arquitectura.md)

Las declaraciones de tipos de Cloudflare y Microsoft en [worker-configuration.d.ts](worker-configuration.d.ts) conservan sus avisos de autoría y se distribuyen bajo la [licencia Apache 2.0](terceros/Apache-2.0.txt). Esta licencia se aplica a esas declaraciones y no al código propio de PostulaIA.
