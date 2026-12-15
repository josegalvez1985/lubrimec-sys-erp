---
name: registrar-decision
description: Dejar por escrito una decisión o regla nueva de Lubrimesys y mantener sincronizados README.md, src/GUIA_FRONT.md, db/GUIA_ENDPOINTS.md, .claude/CLAUDE.md, agentes y skills que la repiten. Usar cuando el usuario elige entre alternativas, acepta una excepción, pide algo "a partir de ahora" o "siempre", o un error revela una regla a respetar.
---

# Registrar una decisión

1. **Redactarla** en una o dos oraciones, con fecha y por qué: "(aaaa-mm-dd: <motivo>)".
2. **Ubicarla**:
   - Comportamiento de una página → su sección en `README.md` → *Páginas implementadas*.
   - Regla que no se discute más → `README.md` → *Reglas que no se reabren*.
   - Front → `src/GUIA_FRONT.md`; backend, SQL o datos → `db/GUIA_ENDPOINTS.md`.
   - Por qué un archivo es como es → su comentario de cabecera.
   - Regla de cómo trabaja Claude → `.claude/CLAUDE.md`, corta.
3. **Si contradice una regla existente**, reemplazarla; no dejar las dos vigentes.
4. **Sincronizar en el mismo cambio**:
   `grep -rn "<palabra clave>" README.md src/GUIA_FRONT.md db/GUIA_ENDPOINTS.md .claude` y actualizar
   lo que diga lo contrario. Si nace de un error, sumar la fila al mapa de `diagnosticar-error`.
5. **Mostrar** al usuario el texto agregado y los archivos sincronizados.

`.claude/CLAUDE.md` prevalece sobre agentes y skills cuando no coinciden.
