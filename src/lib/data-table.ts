/** Columna de la `DataTable` reutilizable del CRM. */
export interface DataColumn {
  key: string;
  label: string;
  type?: "text" | "textarea" | "select";
  options?: string[];
  required?: boolean;
}
