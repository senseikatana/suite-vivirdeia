import type { ServerEnv } from "@/Platform/Env/Env";
import {
  countProjects,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  renameProject,
  saveProject,
  type CreateProjectInput,
  type ProjectView,
  type SaveProjectInput,
} from "./ProjectsService";

export type {
  CreateProjectInput,
  ProjectView,
  SaveProjectInput,
} from "./ProjectsService";

/** Facade singleton de `Projects` (CRUD; sin capas artificiales). */
export class ProjectsFacade {
  static readonly instance = new ProjectsFacade();

  save = (
    env: ServerEnv,
    ownerId: string,
    input: SaveProjectInput,
  ): Promise<ProjectView | null> => saveProject(env, ownerId, input);

  create = (
    env: ServerEnv,
    ownerId: string,
    input: CreateProjectInput,
  ): Promise<ProjectView | null> => createProject(env, ownerId, input);

  count = (env: ServerEnv, ownerId: string): Promise<number> =>
    countProjects(env, ownerId);

  list = (
    env: ServerEnv,
    ownerId: string,
    options?: { toolSlug?: string; limit?: number; offset?: number },
  ): Promise<ProjectView[]> => listProjects(env, ownerId, options);

  get = (
    env: ServerEnv,
    ownerId: string,
    id: string,
  ): Promise<ProjectView | null> => getProject(env, ownerId, id);

  rename = (
    env: ServerEnv,
    ownerId: string,
    id: string,
    title: string,
  ): Promise<ProjectView | null> => renameProject(env, ownerId, id, title);

  remove = (env: ServerEnv, ownerId: string, id: string): Promise<boolean> =>
    deleteProject(env, ownerId, id);
}

export const projects = ProjectsFacade.instance;
