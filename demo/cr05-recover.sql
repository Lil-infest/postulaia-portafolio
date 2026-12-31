-- Ejecutar con todos los Workers de esta base local detenidos.
-- Los disparadores devuelven el crédito y registran el fallo en la misma escritura.
-- Se conserva el presupuesto registrado, incluso cuando el consumo es desconocido.
UPDATE analysis_requests
SET status = 'refunded', error_category = 'interrupted', settled_at = CURRENT_TIMESTAMP
WHERE status = 'reserved';
