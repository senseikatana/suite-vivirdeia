import {
  CRM_TABLES,
  CrmError,
  createCrm,
  deleteCrm,
  isCrmTable,
  listCrm,
  updateCrm,
  type CrmTable,
} from "./CrmService";

export { CRM_TABLES, CrmError, isCrmTable };
export type { CrmTable };

/** Facade singleton de `CRM`. */
export class CrmFacade {
  static readonly instance = new CrmFacade();

  list = (...args: Parameters<typeof listCrm>) => listCrm(...args);

  create = (...args: Parameters<typeof createCrm>) => createCrm(...args);

  update = (...args: Parameters<typeof updateCrm>) => updateCrm(...args);

  remove = (...args: Parameters<typeof deleteCrm>) => deleteCrm(...args);

  isTable = (value: string): value is CrmTable => isCrmTable(value);
}

export const crm = CrmFacade.instance;
