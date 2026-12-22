---
target: modulo monitoreo SAT
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 1
p1_count: 2
target_identity: "file:C:\\xampp\\htdocs\\Proyecto-Merge\\Seguimiento-proyectos\\src\\modulos\\sat"
timestamp: 2026-12-18T17-13-55Z
slug: seguimiento-proyectos-src-modulos-sat
---
# Crítica UI/UX: módulo Monitoreo SAT (/sat, /sat/visor, MotorSatDialog)

Puntuación Nielsen: 25/40 (Aceptable). H1 3, H2 3, H3 3, H4 2, H5 2, H6 3, H7 2, H8 3, H9 2, H10 2.

## Problemas prioritarios
- [P0] La opinión 32-D negativa desaparece si la revisión no es de hoy: SatModel.js:120 la vuelve «pendiente» y tieneAlerta (MonitoreoSatPage.vue:364) deja de contarla. Separar frescura y resultado.
- [P1] e.firma congelada o «Sin dato»: efirmaDias sale de la revisión guardada (SatModel.js:125), no se calcula desde efirma_vence contra hoy.
- [P1] Lo urgente no sube: sin orden por omisión, no se ordena por opinión ni e.firma; columnas de ancho fijo igual (MonitoreoSatPage.vue:807-816) recortan Cliente/RFC sin tooltip.
- [P2] «Ejecutar descarga ahora» y «Probar» lanzan descargas reales sin decir alcance.
- [P2] Inconsistencias: dos h1, --dg-acento-fondo no existe (VisorSatPage.vue:524), insignia 32-D verde aunque sea negativa (VisorSatPage.vue:67), fechas no DD-MM-AAAA, e.firma por vencer no usa dg-vence-pronto, selector Cliente del visor en móvil sin nombre accesible (VisorSatPage.vue:82-100), botones 34-36 px.

## Detector
CLI 0 hallazgos (solo regex). Overlay: nested-cards en .monitoreo-sat__cliente (real); undersized-ui-text y bounce-easing globales (MaquetaLayout.vue:1010, app.scss:114); low-contrast «Volver al monitoreo» y nested-cards del q-btn-toggle, falsos positivos.
