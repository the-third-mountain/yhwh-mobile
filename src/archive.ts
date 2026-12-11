import { File, FileMode } from 'expo-file-system';
import { Zip, ZipDeflate } from 'fflate';
import {
  copyFileContents, createFile, deleteEntry, isRootEntry, listEntries, stageFile, temporaryFile, type Entry,
} from './files';

const chunkSize = 64 * 1024;

export async function archiveEntries(entries: Entry[], destination: Entry, name: string) {
  const archive = await createFile(destination, name);
  let temporary: ReturnType<typeof temporaryFile> | undefined;
  try {
    if (isRootEntry(archive)) temporary = temporaryFile(name);
    const target = temporary?.file ?? new File(archive.uri);
    const output = target.open(FileMode.Truncate);
    try {
      let write = Promise.resolve();
      let zipError: Error | undefined;
      const zip = new Zip((error, chunk) => {
        if (error) zipError = error;
        else write = write.then(() => output.writeBytes(chunk));
      });
      const flush = async () => {
        if (zipError) throw zipError;
        await write;
      };
      async function add(entry: Entry, nameInZip: string): Promise<void> {
        if (entry.symlink) throw new Error(`Cannot archive the symbolic link ${entry.name}.`);
        if (entry.regular === false && !entry.folder) throw new Error(`${entry.name} is not a regular file.`);
        if (entry.name.includes('\\')) throw new Error(`Cannot archive ${entry.name} with a backslash in its name.`);
        const stream = new ZipDeflate(nameInZip + (entry.folder ? '/' : ''));
        zip.add(stream);
        if (entry.folder) {
          stream.push(new Uint8Array(), true);
          await flush();
          for (const child of await listEntries(entry)) await add(child, nameInZip + '/' + child.name);
          return;
        }
        const staged = isRootEntry(entry) ? await stageFile(entry) : undefined;
        try {
          const input = (staged?.file ?? new File(entry.uri)).open(FileMode.ReadOnly);
          try {
            for (let chunk = await input.readBytes(chunkSize); chunk.length; chunk = await input.readBytes(chunkSize)) {
              stream.push(chunk);
              await flush();
            }
            stream.push(new Uint8Array(), true);
            await flush();
          } finally {
            input.close();
          }
        } finally {
          staged?.dispose();
        }
      }
      const used = new Set<string>();
      for (const entry of entries) {
        let nameInZip = entry.name;
        for (let n = 2; used.has(nameInZip); n++) nameInZip = entry.name + ' (' + n + ')';
        used.add(nameInZip);
        await add(entry, nameInZip);
      }
      zip.end();
      await flush();
    } finally {
      output.close();
    }
    if (temporary) await copyFileContents(target.uri, archive.uri);
  } catch (error) {
    await deleteEntry(archive).catch(() => {});
    throw error;
  } finally {
    temporary?.dispose();
  }
}
