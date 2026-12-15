# Lubrimesys — reglas para Claude Code

ERP de Lubrimec: front TanStack Start (React 19) publicado en GitHub Pages + backend Oracle
APEX/ORDS (esquema `JOSEGALVEZ`, módulo `lubrimec`, app APEX 86972). Idioma de todo el proyecto:
**español**.

## Reglas de trabajo

1. **No programar sin contexto.** Antes de escribir código: leer los archivos relevantes, revisar
   `git log`, entender la arquitectura. Sin contexto suficiente, preguntar. No asumir.
2. **Respuestas cortas.** 1-3 oraciones. Sin preámbulos ni resumen final. No repetir lo que dijo el
   usuario ni explicar lo obvio. El código habla solo: no narrar cada línea.
3. **No reescribir archivos completos.** `Edit` (reemplazo parcial); `Write` sobre un archivo
   existente solo si el cambio es >80% del archivo. Cambiar solo lo necesario; no "limpiar" el
   código alrededor.
4. **No releer.** Un archivo ya leído en la conversación no se vuelve a leer salvo que haya cambiado.
5. **Validar antes de declarar hecho.** Después de un cambio: compilar, correr las validaciones o
   verificar que funciona (skill `validar-cambios`). Nunca "listo" sin evidencia.
6. **Cero adulación.** Nada de "excelente pregunta", "gran idea", "perfecto". Directo al trabajo.
7. **Soluciones simples.** Lo mínimo que resuelve el problema. Sin abstracciones, helpers, tipos,
   validaciones ni features que no se pidieron. 3 líneas repetidas > 1 abstracción prematura.
8. **No pelear.** Si el usuario dice "hacelo así", se hace así. No debatir salvo riesgo real de
   seguridad o pérdida de datos; si hay desacuerdo, una oración con la objeción y proceder.
9. **Leer solo lo necesario.** Secciones con `offset`/`limit` (README, `src/GUIA_FRONT.md`,
   `db/GUIA_ENDPOINTS.md` y `src/lib/api.ts` son largos). Ruta conocida → `Read` directo.
10. **No narrar el plan antes de ejecutar.** El usuario ve los tool calls.
11. **Paralelizar.** Lecturas independientes en un solo mensaje.
12. **No duplicar código en la respuesta.** Lo editado se ve en el diff.
13. **No usar Agent cuando Grep/Read alcanza.** Los agentes de `.claude/agents/` son para tareas
    amplias o revisiones independientes, no para buscar una función.
14. **Sin commits ni pushes.** Los hace el usuario a mano al cerrar una tarea validada. Ojo: cada
    push a `main` publica el sitio en GitHub Pages y le llega en el acto a la web y al APK.

## Lo que hay que saber siempre

- **Los `db/*_sql.sql` no se aplican solos**: los ejecuta el usuario a mano como `JOSEGALVEZ`. Al
  tocar uno, avisar que hay que re-ejecutarlo completo. El archivo del repo puede estar más viejo
  que la BD: antes de editarlo, cruzar sus campos con el `type` de `src/lib/api.ts`.
- **No hay base de prueba**: `npm run dev` pega contra el ORDS de producción. Nada de altas, bajas
  ni procesos "para probar" sin pedido.
- **Reglas que no se reabren**: al final de `README.md`. Detalle en `src/GUIA_FRONT.md` (front) y
  `db/GUIA_ENDPOINTS.md` (backend). Modelo vivo de página: `marcas`.
- Nada de rastros de IA ni de la plantilla en el código, comentarios ni docs del proyecto.

## Agentes y skills

Agentes en `.claude/agents/`, skills en `.claude/skills/`. Si contradicen este archivo, manda este
archivo (skill `registrar-decision` para sincronizarlos).
