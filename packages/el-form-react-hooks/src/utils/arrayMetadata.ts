import { getNestedValue, setNestedValue } from "el-form-core";

export type ArrayIndexMap = (oldIndex: number) => number | undefined;
export type ArrayMutation = (current: unknown) => {
  values: unknown;
  mapIndex: ArrayIndexMap;
};

// Intentionally not exported from the package entry point. It lets the field
// array hook perform its value and metadata writes in one state transaction.
export const ARRAY_METADATA_MUTATION = Symbol("el-form.arrayMetadataMutation");

function remapFlatPath(path: string, key: string, mapIndex: ArrayIndexMap): string | undefined {
  if (!key.startsWith(`${path}.`)) return key;
  const rest = key.slice(path.length + 1);
  const match = /^(\d+)(?:\.|$)/.exec(rest);
  if (!match) return key;
  const nextIndex = mapIndex(Number(match[1]));
  if (nextIndex === undefined) return undefined;
  return `${path}.${nextIndex}${rest.slice(match[1].length)}`;
}

/** Remap both flat submit metadata and nested blur metadata below an array path. */
export function remapArrayMetadata(
  metadata: Record<string, unknown>,
  path: string,
  mapIndex: ArrayIndexMap
): Record<string, unknown> {
  const flat: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    const nextKey = remapFlatPath(path, key, mapIndex);
    if (nextKey !== undefined) flat[nextKey] = value;
  }

  const nested = getNestedValue(metadata, path);
  if (!Array.isArray(nested)) return flat;

  const remapped: unknown[] = [];
  for (let oldIndex = 0; oldIndex < nested.length; oldIndex++) {
    const nextIndex = mapIndex(oldIndex);
    if (nextIndex !== undefined) remapped[nextIndex] = nested[oldIndex];
  }
  return setNestedValue(flat, path, remapped) as Record<string, unknown>;
}

/** Move flat dirty paths with their row, dropping paths for removed rows. */
export function remapArrayDirtyPaths(
  paths: ReadonlySet<string>,
  path: string,
  mapIndex: ArrayIndexMap
): Set<string> {
  const remapped = new Set<string>();
  for (const dirtyPath of paths) {
    const nextPath = remapFlatPath(path, dirtyPath, mapIndex);
    if (nextPath !== undefined) remapped.add(nextPath);
  }
  return remapped;
}
