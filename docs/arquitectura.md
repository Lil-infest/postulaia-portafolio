# Arquitectura y alcance de la demostración

## Comparación en el navegador

La interfaz de React recibe el CV y la oferta. [El comparador](../src/preliminary-analysis.ts) normaliza los textos, identifica competencias de un catálogo y separa las menciones que aparecen en ambos documentos de las que aparecen solo en la oferta. El resultado depende del vocabulario del catálogo.

## Análisis avanzado

La [demostración académica](../src/AcademicDemo.tsx) utiliza casos ficticios y respuestas predefinidas. La [lógica de evaluación](../worker/analysis.ts) calcula la puntuación a partir de la evidencia de cada requisito. Las respuestas del ejemplo no se generan a partir de los textos que escribe el visitante.

La aplicación también incluye un [servidor local](../worker/index.ts), adaptadores para Workers AI y migraciones para D1. Este servidor mantiene separados los controles de acceso, créditos y presupuesto. Las pruebas de integración utilizan un entorno local con proveedores simulados. La demostración estática funciona sin configurar estos servicios.

## Qué comprobar

1. Carga el ejemplo ficticio en el comparador. La oferta contiene ocho competencias del catálogo y el CV menciona seis.
2. Analiza el caso personal de la demostración. El resultado ponderado es de 8 sobre 11 puntos (72,7 %). Esta puntuación corresponde al caso predefinido.
3. Prueba el caso institucional. Su saldo es independiente del personal.
4. Reinicia la demostración para restablecer los datos de la visita.

Las métricas de la simulación y las proyecciones financieras son ilustrativas. La integración con un proveedor real requiere configuración adicional y queda fuera de este recorrido.
