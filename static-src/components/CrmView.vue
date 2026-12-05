<script setup lang="ts">
import DataTable from "@/components/DataTable.vue";
import type { DataColumn } from "@/lib/data-table";
import { listCrm, type CrmTable } from "../lib/local-data";
import type { LocalUser } from "../lib/local-auth";

const props = defineProps<{ user: LocalUser; table: CrmTable }>();

const rows = listCrm(props.user.id, props.table);

const clientOptions = listCrm(props.user.id, "clients").map((row) =>
  String(row.id),
);

const CLIENT_COLUMNS: DataColumn[] = [
  { key: "name", label: "Nombre", required: true },
  { key: "company", label: "Empresa" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Teléfono" },
  {
    key: "status",
    label: "Estado",
    type: "select",
    options: ["activo", "prospecto", "inactivo"],
  },
  { key: "notes", label: "Notas", type: "textarea" },
];

const CONTACT_COLUMNS: DataColumn[] = [
  { key: "name", label: "Nombre", required: true },
  { key: "email", label: "Email" },
  { key: "phone", label: "Teléfono" },
  { key: "role", label: "Cargo" },
  {
    key: "clientId",
    label: "Cliente (ID)",
    type: "select",
    options: clientOptions,
  },
  {
    key: "status",
    label: "Estado",
    type: "select",
    options: ["activo", "inactivo"],
  },
  { key: "notes", label: "Notas", type: "textarea" },
];

const CAMPAIGN_COLUMNS: DataColumn[] = [
  { key: "name", label: "Nombre", required: true },
  {
    key: "channel",
    label: "Canal",
    type: "select",
    options: ["email", "ads", "social", "seo", "contenido"],
  },
  {
    key: "status",
    label: "Estado",
    type: "select",
    options: ["borrador", "activa", "pausada", "finalizada"],
  },
  { key: "budget", label: "Presupuesto" },
  { key: "notes", label: "Notas", type: "textarea" },
];

const columns =
  props.table === "clients"
    ? CLIENT_COLUMNS
    : props.table === "contacts"
      ? CONTACT_COLUMNS
      : CAMPAIGN_COLUMNS;

const title =
  props.table === "clients"
    ? "Clientes"
    : props.table === "contacts"
      ? "Contactos"
      : "Campañas";

const emptyLabel =
  props.table === "clients"
    ? "Todavía no hay clientes. Añade el primero."
    : props.table === "contacts"
      ? "Todavía no hay contactos. Añade el primero."
      : "Todavía no hay campañas. Crea la primera.";
</script>

<template>
  <div class="space-y-4">
    <p
      class="rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
    >
      CRM local: los registros se guardan en este navegador y no salen de él.
    </p>
    <DataTable
      :table="table"
      :title="title"
      :columns="columns"
      :rows="rows"
      :empty-label="emptyLabel"
    />
  </div>
</template>
