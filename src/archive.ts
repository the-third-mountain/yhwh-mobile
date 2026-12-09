import { File, FileMode } from 'expo-file-system';
import { Zip, ZipDeflate } from 'fflate';
import { createFile, deleteEntry, listEntries, type Entry } from './files';

const chunkSize = 64 * 1024;

export async function archiveEntries(entries: Entry[], destination: Entry, name: string) {
  const archive = await createFile(destination, name);
  const target = new File(archive.uri);
  try {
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
        const stream = new ZipDeflate(nameInZip + (entry.folder ? '/' : ''));
        zip.add(stream);
        if (entry.folder) {
          stream.push(new Uint8Array(), true);
          await flush();
          for (const child of await listEntries(entry)) await add(child, nameInZip + '/' + child.name);
          return;
        }
        const input = new File(entry.uri).open(FileMode.ReadOnly);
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
  } catch (error) {
    await deleteEntry(archive).catch(() => {});
    throw error;
  }
}
