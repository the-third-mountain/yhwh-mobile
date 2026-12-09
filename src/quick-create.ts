import { createFile, createFolder, listEntries, type Entry } from './files';

function usedNames(entries: Entry[]) {
  return new Set(entries.map(entry => entry.name.toLowerCase()));
}

export async function quickCreate(parent: Entry, kind: 'file' | 'folder'): Promise<Entry> {
  const create = kind === 'file' ? createFile : createFolder;
  const extension = kind === 'file' ? '.md' : '';
  let used = usedNames(await listEntries(parent));

  for (let index = 0; ; index += 1) {
    const name = (index === 0 ? 'Nameless' : `Nameless ${index}`) + extension;
    const key = name.toLowerCase();
    if (used.has(key)) continue;

    try {
      return await create(parent, name);
    } catch (error) {
      // Another app may have created this name since we listed the folder.
      const entries = await listEntries(parent).catch(() => []);
      used = usedNames(entries);
      if (!used.has(key)) throw error;
    }
  }
}
