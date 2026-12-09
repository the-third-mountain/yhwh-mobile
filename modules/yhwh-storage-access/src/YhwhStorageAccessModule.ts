import { requireOptionalNativeModule } from 'expo';

export type FolderGrant = { uri: string; bookmark?: string };

type StorageAccessModule = {
  getHome?(): Promise<string | null>;
  requestHome?(): Promise<string | null>;
  createSharedChild?(parentUri: string, name: string, directory: boolean): string;
  pickFolder?(): Promise<FolderGrant | null>;
  restoreFolder?(bookmark: string): Promise<FolderGrant | null>;
  openFile?(contentUri: string, mimeType: string, chooser: boolean): Promise<'opened' | 'no-handler' | 'cannot-grant'>;
  openIn?(fileUri: string, mimeType: string): Promise<boolean>;
};

export default requireOptionalNativeModule<StorageAccessModule>('YhwhStorageAccess');
