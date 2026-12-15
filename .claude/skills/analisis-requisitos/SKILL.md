---
name: analisis-requisitos
description: Convertir un pedido en requisitos, criterios de aceptación verificables y un plan de tareas por agente antes de implementar en Lubrimesys. Usar ante pedidos nuevos o ambiguos, una página nueva o portada del APEX, cambios que tocan front (src/) y backend (db/*_sql.sql) a la vez, o cuando hace falta aprobación antes de programar.
---

# Análisis de requisitos

## 1. Entender
- **Objetivo**: qué tarea real del negocio resuelve (vender, comprar, inventariar, consultar,
  controlar caja) y quién la hace.
- **Alcance / fuera de alcance**. Separar hechos (código, pedido, pantalla del APEX) de supuestos.
- ¿Ya existe? Buscar el `page_id` en `src/lib/vistas.tsx`, su sección en `src/lib/api.ts` y su
  `db/<tabla>_sql.sql`. Revisar la memoria del proyecto y el `README.md` (páginas implementadas):
  hay pedidos que el usuario ya descartó.

## 2. Requisitos
- Funcionales y no funcionales: escritorio 1366/1920 y móvil propio; sin caché; montos con miles,
  fechas `dd/mm/yyyy`.
- ¿Toca solo el front (`src/`), el backend (`db/*_sql.sql` + contrato en `api.ts`), o los dos?
- ¿Página del APEX (portar: su SQL es la referencia, verificarlo) o página nueva (alta en
  `PAGINAS_FRONT` desde la pág 122)?
- **Permisos**: ¿qué ve JOSEG y qué ve el resto? ¿Hay costos, márgenes o sueldos? ¿Columnas por
  `ver_campos`?
- ¿Cambia un `LISTAR` o una LOV que usan otras vistas? ¿Hace falta DDL (lo aprueba el usuario)?
- ¿Requiere re-ejecutar un `.sql` antes del push?

## 3. Criterios de aceptación
"Dado / cuando / entonces", verificables por QA. Incluir: error del backend con mensaje útil, lista
vacía, usuario sin permiso, `.sql` todavía no ejecutado, móvil.

## 4. Riesgos y preguntas
Riesgos (producción sin base de prueba, BD más nueva o más vieja que el repo, vistas que comparten
endpoint, datos mal clasificados) y preguntas bloqueantes **antes** de implementar. Ante una
discrepancia de datos: pedir el ejemplo concreto (artículo, fecha, empresa) antes de tocar nada.

## 5. Plan

| # | Tarea | Agente | Depende de | Archivos |
| --- | --- | --- | --- | --- |
| 1 | … | … | — | … |

Elegir el **mínimo** equipo de `.claude/agents/` (reglas 7 y 13 de `.claude/CLAUDE.md`). En cambios
amplios, esperar aprobación antes de implementar.
