# Herramientas

Cada módulo exporta `tool: Tool`, metadata para el Wizard y `run(ctx)` server-side.

Las herramientas individuales se registran en `../registry.ts`; no deben modificar
rutas. Los prompts y llamadas de IA viven solo aquí, en Workers.
