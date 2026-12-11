import { requireOptionalNativeModule } from 'expo';

export type FolderGrant = { uri: string; bookmark?: string };
export type ListedEntry = {
  uri: string;
  name: string;
  folder: boolean;
  size?: number;
  modified?: number;
  mime?: string;
  symlink?: boolean;
  regular?: boolean;
};

type StorageAccessModule = {
  getHome?(): Promise<string | null>;
  requestHome?(): Promise<string | null>;
  createSharedChild?(parentUri: string, name: string, directory: boolean): string;
  pickFolder?(): Promise<FolderGrant | null>;
  restoreFolder?(bookmark: string): Promise<FolderGrant | null>;
  listFolder?(folderUri: string): Promise<ListedEntry[] | null>;
  statPath?(uri: string): Promise<ListedEntry>;
  canonicalPath?(uri: string): Promise<string>;
  requestRoot?(): Promise<string>;
  releaseRoot?(): Promise<void>;
  createPathChild?(parentUri: string, name: string, directory: boolean): Promise<ListedEntry>;
  readRootText?(uri: string, maxBytes: number): Promise<string>;
  writeRootText?(uri: string, text: string): Promise<void>;
  deletePath?(uri: string): Promise<void>;
  movePath?(uri: string, parentUri: string, name: string): Promise<ListedEntry>;
  copyPathContents?(sourceUri: string, targetUri: string): Promise<void>;
  copyPathLink?(sourceUri: string, parentUri: string, name: string): Promise<ListedEntry>;
  videoThumbnail?(fileUri: string): Promise<string | null>;
  sharedContentUri?(fileUri: string): Promise<string | null>;
  openFile?(contentUri: string, mimeType: string, chooser: boolean): Promise<'opened' | 'no-handler' | 'cannot-grant'>;
  openIn?(fileUri: string, mimeType: string): Promise<boolean>;
};

export default requireOptionalNativeModule<StorageAccessModule>('YhwhStorageAccess');
