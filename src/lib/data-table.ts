/** Columna de la `DataTable` reutilizable del CRM. */
export interface DataColumn {
  key: string;
  label: string;
  type?: "text" | "textarea" | "select";
  options?: string[];
  /** Etiquetas visibles para los valores de un `select` (opcional). */
  labels?: Record<string, string>;
  required?: boolean;
}
