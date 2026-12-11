import { requireOptionalNativeModule } from 'expo';
import { shareAsync } from 'expo-sharing';
import {
  Archive, ArrowDown, ArrowUp, ArrowUpDown, BookOpen, Bookmark, CheckSquare, ChevronLeft,
  Clock, Code2, Copy, EllipsisVertical, ExternalLink, Eye, EyeOff, FilePenLine, Folder, FolderInput, FolderOpen,
  FolderPlus, Grid2X2, HardDrive, House, Image as Picture, List, PanelLeftOpen, Pencil, Pin, Plus, Shield,
  Info, RefreshCw, Scissors, Search, Settings, Share2, Terminal, Trash2, Type, Upload, X,
} from 'lucide-react-native';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable,
  StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { archiveEntries } from './archive';
import { FileList } from './browser';
import { CreatedDocumentEntrance, DocumentPane, type Document } from './document';
import { FileDrawer } from './file-drawer';
import { FileProperties } from './file-properties';
import { Gallery } from './gallery';
import { PathBreadcrumbs } from './path-breadcrumbs';
import {
  appRoot, copyEntry, deleteEntry, deviceHome, entryRoot, importFiles, isAppEntry, isSandboxLocation, isSessionFolder,
  isImage, isPdf, isRootEntry, isText, isWithin, listEntries, loadState, moveEntry, openDevicePath, openEntryIn,
  pickFolder, previewEntry, readText, remapEntry, renameEntry, requestDeviceHome, resolveEntry, resolveFolderPath, saveState, searchEntries,
  setRootAccess, sortEntries, supportsDevicePaths, supportsRootAccess, uriForSharing, writeText,
  type Entry, type Sort,
} from './files';
import { quickCreate } from './quick-create';
import { namelessRed, RenameField } from './rename-field';
import { PasteBar, SelectionOverflow, SelectionToolbar } from './selection-toolbar';
import { colors, IconButton, RowAction, Sheet, styles } from './ui';
import { Welcome } from './welcome';

type Section = 'Browse' | 'Places' | 'Recent';
type Preferences = {
  sort: Sort; ascending: boolean; grid: boolean; hidden: boolean;
  thumbnails: boolean; wrapNames: boolean;
  reading: boolean; inscriptions: boolean; fontSize: number; samuel: boolean;
};
type SavedState = {
  preferences: Preferences; bookmarks: Entry[]; recent: Entry[]; pins: Entry[];
  home?: Entry; startup?: Entry; samuelStartup?: Entry;
};
type EditName = { entry: Entry; surface: 'title' | 'list' | 'drawer'; draft: string };
type NameChange = { entry: Entry; name: string };
type EntryChange = { before: Entry; after?: Entry };
type Transfer = 'copy' | 'move';
type Clipboard = { entries: Entry[]; transfer: Transfer };
type GalleryState = { images: Entry[]; initialId: string };
type FolderContents = { folder: Entry; revision: number; items?: Entry[]; error?: string };
type DirectoryDirection = 'back' | 'forward';
type DirectoryTrail = { folder?: Entry; anchor?: Entry; back: Entry[]; forward: Entry[] };
type DirectoryCommand = DirectoryDirection | 'parent' | 'open' | 'home' | 'location';
type DirectoryShortcutEvent = { command: DirectoryCommand; focusedEntryId?: string };
type Menu =
  | { type: 'browse' | 'new' | 'settings' | 'sort' | 'startup' | 'path' }
  | { type: 'ancestors'; entries: Entry[] }
  | { type: 'entry' | 'document' | 'photo'; entry: Entry }
  | { type: 'name' | 'properties'; entry: Entry }
  | { type: 'archive'; entries: Entry[]; destination: Entry }
  | { type: 'destination'; entries: Entry[]; transfer: Transfer; destination: Entry };

const initial: SavedState = {
  preferences: {
    sort: 'name', ascending: true, grid: false, hidden: false, thumbnails: true, wrapNames: true,
    reading: true, inscriptions: true, fontSize: 16, samuel: false,
  },
  bookmarks: [], recent: [], pins: [],
};
const noEntries: Entry[] = [];
const directoryShortcuts = requireOptionalNativeModule<{
  addListener(event: 'onCommand', callback: (event: DirectoryShortcutEvent) => void): { remove(): void };
  setEnabledCommands(commands: string[]): void;
}>('YhwhDirectoryShortcuts');

const tabs = [
  { label: 'Browse', command: '~', icon: Folder },
  { label: 'Places', command: 'cd', icon: Bookmark },
  { label: 'Recent', command: 'history', icon: Clock },
] as const;

const sorts = [
  { key: 'name', label: 'Name' }, { key: 'newest', label: 'Modified' }, { key: 'largest', label: 'Size' },
] as const;

function addLocation(entries: Entry[], entry: Entry, limit?: number) {
  const updated = [entry, ...entries.filter(item => item.id !== entry.id)];
  return limit === undefined ? updated : updated.slice(0, limit);
}

function visible(entry: Entry, includeHidden: boolean) {
  if (includeHidden) return true;
  for (let item: Entry | null = entry; item; item = item.parent) {
    if (item.name.startsWith('.')) return false;
  }
  return true;
}

function inScope(entry: Entry, samuel: boolean, rootEnabled = false) {
  if (isRootEntry(entry)) return !samuel && rootEnabled;
  return samuel ? isAppEntry(entry) : !isSandboxLocation(entry);
}

function noteTitle(entry: Entry) {
  return entry.name.replace(/\.md$/i, '');
}

function selectionRoots(entries: Entry[]) {
  return entries.filter(entry => !entries.some(other => other.id !== entry.id && isWithin(entry, other)));
}

export function FilesScreen() {
  const [local, setLocal] = useState<Entry>();
  const [device, setDevice] = useState<Entry>();
  const [initialized, setInitialized] = useState(false);
  const [atWelcome, setAtWelcome] = useState(true);
  const [editName, setEditName] = useState<EditName>();
  const activeName = useRef<EditName | undefined>(undefined);
  const documentSequence = useRef(0);
  const trailRef = useRef<DirectoryTrail>({ back: [], forward: [] });
  const [trail, setTrail] = useState(trailRef.current);
  const { folder } = trail;
  const [listing, setListing] = useState<FolderContents>();
  const [documents, setDocuments] = useState<Partial<Record<Section, Document>>>({});
  const [section, setSection] = useState<Section>('Browse');
  const [saved, setSaved] = useState(initial);
  const [menu, setMenu] = useState<Menu>();
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [pathError, setPathError] = useState('');
  const [rootEnabled, setRootEnabled] = useState(false);
  const [moveFolders, setMoveFolders] = useState<Entry[]>([]);
  const [moveError, setMoveError] = useState('');
  const [propertyCount, setPropertyCount] = useState<number>();
  const [clipboard, setClipboard] = useState<Clipboard>();
  const [selection, setSelection] = useState<Entry[]>([]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [gallery, setGallery] = useState<GalleryState>();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FolderContents & { term: string }>();
  const [starting, setStarting] = useState(true);
  const [startupError, setStartupError] = useState('');
  const [revision, setRevision] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [boot, setBoot] = useState(0);
  const operation = useRef<Promise<void> | null>(null);
  const afterMenu = useRef<(() => void) | undefined>(undefined);
  const progress = useSharedValue(0);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(width - 55, 345);
  const tabDocument = documents[section];
  const document = tabDocument?.parked || (atWelcome && section === 'Browse') ? undefined : tabDocument;
  const prefs = saved.preferences;
  const home = prefs.samuel ? local : device;
  const savedStartup = prefs.samuel ? saved.samuelStartup : saved.startup;
  const startup = savedStartup && inScope(savedStartup, prefs.samuel) ? savedStartup : undefined;
  const directPaths = !prefs.samuel && supportsDevicePaths();
  const rootAccess = directPaths && supportsRootAccess();
  const term = query.trim();
  const browsing = initialized && !atWelcome && section === 'Browse' && (!document || searching);
  const currentListing = listing?.folder === folder && listing?.revision === revision ? listing : undefined;
  const currentResults = results?.folder === folder && results?.revision === revision && results.term === term ? results : undefined;
  const contentsResult = term ? currentResults : currentListing;
  const loading = browsing && !!folder && !contentsResult;

  useEffect(() => {
    let alive = true;
    setStartupError('');
    setInitialized(false);
    setStarting(true);
    async function start() {
      const state = await loadState(initial);
      const persisted = { ...initial, ...state, preferences: { ...initial.preferences, ...state.preferences } };
      const samuel = persisted.preferences.samuel;
      const startAt = samuel ? persisted.samuelStartup : persisted.startup;
      const root = samuel ? await appRoot() : await deviceHome(persisted.home);
      const custom = startAt && inScope(startAt, samuel)
        ? await resolveEntry(startAt).catch(() => undefined)
        : undefined;
      if (!alive) return;
      setSaved(persisted);
      if (samuel) setLocal(root ?? undefined);
      else setDevice(root ?? undefined);
      const folder = custom ?? root ?? undefined;
      putTrail({ folder, anchor: folder, back: [], forward: [] });
      setAtWelcome(!custom);
      setInitialized(true);
      setStarting(false);
    }
    start().catch(error => {
      if (alive) {
        setStartupError(error instanceof Error ? error.message : String(error));
        setStarting(false);
      }
    });
    return () => { alive = false; };
  }, [boot]);

  useEffect(() => {
    if (!initialized) return;
    void saveState({
      preferences: saved.preferences,
      home: saved.home,
      startup: saved.startup,
      samuelStartup: saved.samuelStartup,
      bookmarks: saved.bookmarks.filter(entry => !isSessionFolder(entry)),
      recent: saved.recent.filter(entry => !isSessionFolder(entry)),
      pins: saved.pins.filter(entry => !isSessionFolder(entry)),
    }).catch(error => console.warn('Could not save file preferences', error));
  }, [initialized, saved]);

  useEffect(() => {
    if (!browsing || !folder || term || currentListing) return;
    let active = true;
    listEntries(folder).then(items => {
      if (active) setListing({ folder, revision, items });
    }, error => {
      if (active) setListing({ folder, revision, error: error instanceof Error ? error.message : String(error) });
    });
    return () => { active = false; };
  }, [browsing, folder, revision, term, currentListing]);

  useEffect(() => {
    if (!browsing || !folder || !term) {
      setResults(undefined);
      return;
    }
    const controller = new AbortController();
    const debounce = setTimeout(() => {
      searchEntries(folder, term, controller.signal).then(items => {
        if (!controller.signal.aborted) setResults({ folder, revision, term, items });
      }, error => {
        if (!controller.signal.aborted) {
          setResults({ folder, revision, term, error: error instanceof Error ? error.message : String(error) });
        }
      });
    }, 160);
    return () => { clearTimeout(debounce); controller.abort(); };
  }, [browsing, folder, term, revision]);

  const destination = menu?.type === 'destination' ? menu.destination : undefined;
  useEffect(() => {
    if (!destination) return;
    let active = true;
    setMoveFolders([]);
    setMoveError('');
    listEntries(destination).then(items => {
      if (active) setMoveFolders(items.filter(entry => entry.folder));
    }, error => { if (active) setMoveError(String(error)); });
    return () => { active = false; };
  }, [destination]);

  const properties = menu?.type === 'properties' ? menu.entry : undefined;
  useEffect(() => {
    setPropertyCount(undefined);
    if (!properties?.folder) return;
    let active = true;
    listEntries(properties).then(items => { if (active) setPropertyCount(items.length); }, () => {});
    return () => { active = false; };
  }, [properties]);

  useEffect(() => {
    progress.set(withTiming(drawer ? 1 : 0, {
      duration: 245, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System,
    }));
  }, [drawer, progress]);
  const contentStyle = useAnimatedStyle(() => ({ transform: [{ translateX: progress.get() * drawerWidth }] }));
  const drawerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (progress.get() - 1) * drawerWidth }] }));

  function refresh() { setRevision(value => value + 1); }

  function setPreference(update: Partial<Preferences>) {
    setSaved(state => ({ ...state, preferences: { ...state.preferences, ...update } }));
  }

  function leaveSearch() {
    setSearching(false);
    setQuery('');
    Keyboard.dismiss();
  }

  function closeMenuThen(action: () => void) {
    setMenu(undefined);
    if (Platform.OS === 'ios' && menu) afterMenu.current = action;
    else action();
  }

  function finishMenuDismissal() {
    const pending = afterMenu.current;
    afterMenu.current = undefined;
    pending?.();
  }

  function clearSelection() {
    setMoreOpen(false);
    setSelection([]);
  }

  function selectEntry(entry: Entry) {
    if (!entry.parent) {
      rowMenu(entry);
      return;
    }
    Keyboard.dismiss();
    finishInlineName();
    setSelection(current => current.some(item => item.id === entry.id)
      ? current.filter(item => item.id !== entry.id)
      : [...current, entry]);
  }

  function putTrail(next: DirectoryTrail) {
    trailRef.current = next;
    setTrail(next);
  }

  function showFolder(keepDrawer = false) {
    clearSelection();
    finishInlineName();
    setAtWelcome(false);
    setSection('Browse');
    if (!keepDrawer) setDrawer(false);
    setDocuments(before => {
      const current = before.Browse;
      if (current && (current.pinned || current.draft !== current.original)) {
        return { ...before, Browse: { ...current, parked: true } };
      }
      return { ...before, Browse: undefined };
    });
    leaveSearch();
  }

  function goTo(target: Entry, keepDrawer = false) {
    const previous = trailRef.current;
    if (target.id !== previous.folder?.id) {
      putTrail({
        folder: target,
        anchor: previous.anchor ?? target,
        back: previous.folder ? [...previous.back, previous.folder] : [],
        forward: [],
      });
    } else if (target !== previous.folder) putTrail({ ...previous, folder: target });
    showFolder(keepDrawer);
  }

  function stepDirectory(direction: DirectoryDirection) {
    void run(async () => {
      const current = trailRef.current;
      const opposite = direction === 'back' ? 'forward' : 'back';
      const pending = current[direction].slice();
      while (pending.length) {
        const entry = pending.pop()!;
        if (!inScope(entry, prefs.samuel, rootEnabled)) continue;
        let target: Entry;
        try {
          target = await resolveEntry(entry);
        } catch (error) {
          if (!/ENOENT|ENOTDIR|no such file|no longer available/i.test(String(error))) throw error;
          continue;
        }
        if (!target.folder || target.id === current.folder?.id) continue;
        if (trailRef.current !== current) return;
        putTrail({
          ...current,
          folder: target,
          [direction]: pending,
          [opposite]: current.folder ? [...current[opposite], current.folder] : current[opposite],
        });
        showFolder();
        return;
      }
      if (trailRef.current === current) putTrail({ ...current, [direction]: [] });
    });
  }

  function goWelcome() {
    clearSelection();
    finishInlineName();
    setAtWelcome(true);
    setSection('Browse');
    setDrawer(false);
    leaveSearch();
  }

  async function getHome(): Promise<Entry | undefined> {
    if (prefs.samuel) return local;
    const target = await deviceHome(saved.home).catch(() => null) ?? await requestDeviceHome();
    if (!target) return undefined;
    setDevice(target);
    setSaved(state => ({ ...state, home: target }));
    return target;
  }

  function openHome() {
    void run(async () => {
      const target = await getHome();
      if (target) goTo(target);
    });
  }

  function openParent() {
    const parent = trailRef.current.folder?.parent;
    if (parent && !operation.current) goTo(parent);
  }

  function openRoot() {
    if (directPaths) openPath('/');
    else if (folder) goTo(entryRoot(folder));
  }

  function openAnchor() {
    void run(async () => {
      const anchor = trailRef.current.anchor;
      if (anchor) goTo(await resolveEntry(anchor));
    });
  }

  function setAnchor() {
    const current = trailRef.current;
    if (current.folder) putTrail({ ...current, anchor: current.folder });
    setMenu(undefined);
  }

  function openCollection(section: 'Places' | 'Recent') {
    clearSelection();
    finishInlineName();
    setDrawer(false);
    leaveSearch();
    setSection(section);
    setDocuments(before => {
      const current = before[section];
      return current ? { ...before, [section]: { ...current, parked: true } } : before;
    });
  }

  function setStartup(entry?: Entry) {
    if (entry && isRootEntry(entry)) return;
    setSaved(state => prefs.samuel ? { ...state, samuelStartup: entry } : { ...state, startup: entry });
    setMenu(undefined);
  }

  function toggleSamuel() {
    const rename = takeName();
    closeMenuThen(() => void run(async () => {
      const renamed = await commitName(rename);
      const samuel = !prefs.samuel;
      const root = samuel ? await appRoot() : await deviceHome(saved.home);
      const preferred = samuel ? saved.samuelStartup : saved.startup;
      const target = preferred && inScope(preferred, samuel)
        ? await resolveEntry(preferred).catch(() => undefined)
        : undefined;
      const unsaved = Object.values(documents).filter(doc => doc && doc.draft !== doc.original);
      for (const doc of unsaved) await writeText(doc.entry.id === rename?.entry.id && renamed ? renamed : doc.entry, doc.draft);
      if (samuel && supportsRootAccess()) {
        await setRootAccess(false);
        setRootEnabled(false);
      }
      setDocuments({});
      setClipboard(undefined);
      setPreference({ samuel });
      if (samuel) setLocal(root ?? undefined);
      else setDevice(root ?? undefined);
      const folder = target ?? root ?? undefined;
      putTrail({ folder, anchor: folder, back: [], forward: [] });
      if (target) showFolder();
      else goWelcome();
    }, true));
  }

  function report(error: unknown) {
    Alert.alert('YHWH Files', error instanceof Error ? error.message : String(error));
  }

  function run(work: () => Promise<void>, queued = false): Promise<void> {
    const active = operation.current;
    if (active) return queued ? active.then(() => run(work, true)) : Promise.resolve();
    setBusy(true);
    const task = Promise.resolve().then(work).catch(report).finally(() => {
      operation.current = null;
      setBusy(false);
    });
    operation.current = task;
    return task;
  }

  function toggleRootAccess() {
    if (!rootAccess || operation.current) return;
    function changeAccess() {
      void run(async () => {
        if (rootEnabled && activeName.current && isRootEntry(activeName.current.entry)) {
          await commitName(takeName());
        }
        await setRootAccess(!rootEnabled);
        setRootEnabled(!rootEnabled);
        setPathError('');
        if (!rootEnabled) return;
        setDocuments(current => Object.fromEntries(Object.entries(current).filter(([, doc]) => !doc || !isRootEntry(doc.entry))));
        setGallery(current => current?.images.some(isRootEntry) ? undefined : current);
        setClipboard(current => {
          const entries = current?.entries.filter(entry => !isRootEntry(entry));
          return current && entries?.length ? { ...current, entries } : undefined;
        });
        const current = trailRef.current;
        const wasElevated = !!current.folder && isRootEntry(current.folder);
        putTrail({
          folder: wasElevated ? home : current.folder,
          anchor: current.anchor && isRootEntry(current.anchor) ? home : current.anchor,
          back: current.back.filter(entry => !isRootEntry(entry)),
          forward: current.forward.filter(entry => !isRootEntry(entry)),
        });
        if (wasElevated) goWelcome();
      });
    }
    const dirty = rootEnabled && Object.values(documents).some(doc => doc && isRootEntry(doc.entry) && doc.draft !== doc.original);
    if (dirty) Alert.alert('Turn off root access?', 'This will discard unsaved edits to root files.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Turn off', onPress: changeAccess },
    ]);
    else changeAccess();
  }

  function promptPath() {
    setPath('');
    setPathError('');
    setMenu({ type: 'path' });
  }

  function openPath(value: string, fromForm = false) {
    if (!value || operation.current) return;
    void run(async () => {
      setPathError('');
      try {
        const fromHome = value === '~' || value.startsWith('~/');
        const base = fromHome ? await getHome() : trailRef.current.folder ?? home;
        const entry = directPaths && value.startsWith('/') ? await openDevicePath(value, rootEnabled)
          : base ? await resolveFolderPath(base, fromHome ? value.slice(2) : value) : undefined;
        if (!entry) throw new Error('Open a location first.');
        await openResolvedEntry(entry);
        setMenu(undefined);
        Keyboard.dismiss();
      } catch (error) {
        if (!fromForm) throw error;
        setPathError(error instanceof Error ? error.message : String(error));
      }
    });
  }

  function confirmDiscard(found: Document, then: () => void) {
    if (found.draft === found.original) { then(); return; }
    Alert.alert('Discard unsaved changes?', found.entry.name, [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: then },
    ]);
  }

  function rememberOpened(entry: Entry) {
    setSaved(previous => ({ ...previous, recent: addLocation(previous.recent, entry, 30) }));
  }

  async function loadDocument(entry: Entry, mode: Document['mode'], tab = section) {
    const original = await readText(entry);
    const instance = ++documentSequence.current;
    setDocuments(previous => ({ ...previous, [tab]: { entry, original, draft: original, mode, instance } }));
    rememberOpened(entry);
    if (tab === 'Browse') setAtWelcome(false);
    leaveSearch();
    setDrawer(false);
  }

  async function showGallery(entry: Entry, listedSiblings?: Entry[]) {
    const siblings = listedSiblings ?? (entry.parent ? await listEntries(entry.parent).catch(() => [entry]) : [entry]);
    const images = sortEntries(siblings.filter(item => isImage(item) &&
      (item.id === entry.id || visible(item, prefs.hidden))), prefs.sort, prefs.ascending);
    if (!images.some(image => image.id === entry.id)) images.unshift(entry);
    leaveSearch();
    setDrawer(false);
    setGallery({ images, initialId: entry.id });
    rememberOpened(entry);
  }

  async function openSystem(entry: Entry, choose = false) {
    await (choose ? openEntryIn(entry) : previewEntry(entry));
    rememberOpened(entry);
  }

  async function openResolvedEntry(entry: Entry, siblings?: Entry[]) {
    if (entry.folder) {
      goTo(entry);
    } else if (isPdf(entry)) {
      await openSystem(entry);
    } else if (isImage(entry)) {
      const nearby = siblings ?? (entry.parent?.uri === folder?.uri ? currentListing?.items : undefined);
      await showGallery(entry, nearby);
    } else if (!isText(entry)) {
      await openSystem(entry);
    } else if (tabDocument?.entry.id === entry.id) {
      if (section === 'Browse') setAtWelcome(false);
      updateDocument({ parked: false });
      setDrawer(false);
      leaveSearch();
    } else {
      const mode = prefs.reading ? 'read' : 'source';
      if (tabDocument && tabDocument.draft !== tabDocument.original) {
        confirmDiscard(tabDocument, () => void run(() => loadDocument(entry, mode), true));
      } else await loadDocument(entry, mode);
    }
  }

  function openEntry(input: Entry, listed = false, siblings?: Entry[]) {
    if (!inScope(input, prefs.samuel, rootEnabled)) return;
    void run(async () => openResolvedEntry(listed ? input : await resolveEntry(input), siblings));
  }

  function closeDocument() {
    if (!document) return;
    finishInlineName();
    confirmDiscard(document, () => setDocuments(previous => ({ ...previous, [section]: undefined })));
  }

  function updateDocument(update: Partial<Document>) {
    setDocuments(previous => {
      const current = previous[section];
      return current ? { ...previous, [section]: { ...current, ...update } } : previous;
    });
  }

  function goBack() {
    if (menu) { setMenu(undefined); return true; }
    if (moreOpen) { setMoreOpen(false); return true; }
    if (gallery) { setGallery(undefined); return true; }
    if (selection.length) { clearSelection(); return true; }
    if (drawer) { closeDrawer(); return true; }
    if (searching) { leaveSearch(); return true; }
    if (document) { closeDocument(); return true; }
    if (section !== 'Browse') { setSection('Browse'); return true; }
    if (atWelcome) return false;
    if (folder?.parent) { goTo(folder.parent); return true; }
    goWelcome();
    return true;
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => subscription.remove();
  });

  function promptRename(entry: Entry) {
    setName(entry.name);
    setMenu({ type: 'name', entry });
  }

  function toggleBookmark(entry: Entry) {
    setSaved(state => ({
      ...state, bookmarks: state.bookmarks.some(item => item.id === entry.id) ?
        state.bookmarks.filter(item => item.id !== entry.id) : addLocation(state.bookmarks, entry),
    }));
    setMenu(undefined);
  }

  function attachFolder() {
    if (prefs.samuel) return;
    closeMenuThen(() => void run(async () => {
      const picked = await pickFolder();
      if (!picked) return;
      setSaved(state => ({ ...state, bookmarks: addLocation(state.bookmarks, picked) }));
      goTo(picked);
    }));
  }

  async function remapEntries(changes: EntryChange[]) {
    if (changes.length === 0) return;
    const currentTrail = trailRef.current;
    const link = async (item?: Entry) => {
      if (!item) return undefined;
      const change = changes.find(({ before }) => isWithin(item, before));
      if (!change) return item;
      return change.after ? remapEntry(item, change.before, change.after).catch(() => undefined) : undefined;
    };
    const links = async (items: Entry[]) => (await Promise.all(items.map(link)))
      .filter((item): item is Entry => item !== undefined);
    const [bookmarks, recent, pins, current, anchor, back, forward, copied, startup, samuelStartup, ...updatedDocs] = await Promise.all([
      links(saved.bookmarks), links(saved.recent), links(saved.pins), link(currentTrail.folder), link(currentTrail.anchor),
      links(currentTrail.back), links(currentTrail.forward), links(clipboard?.entries ?? []),
      link(saved.startup), link(saved.samuelStartup),
      ...tabs.map(async ({ label }) => {
        const doc = documents[label];
        return doc ? { instance: doc.instance, entry: await link(doc.entry) } : undefined;
      }),
    ]);
    setSaved(state => ({ ...state, bookmarks, recent, pins, startup, samuelStartup }));
    if (trailRef.current === currentTrail) {
      const folder = current ?? currentTrail.folder?.parent ?? home;
      putTrail({ folder, anchor: anchor ?? folder, back, forward });
    }
    if (clipboard) setClipboard(copied.length ? { ...clipboard, entries: copied } : undefined);
    setDocuments(latest => {
      const next = { ...latest };
      tabs.forEach(({ label }, index) => {
        const current = latest[label];
        const remapped = updatedDocs[index];
        if (current && remapped && current.instance === remapped.instance) {
          next[label] = remapped.entry ? { ...current, entry: remapped.entry } : undefined;
        }
      });
      return next;
    });
  }

  async function remap(before: Entry, after?: Entry) {
    await remapEntries([{ before, after }]);
  }

  function remove(items: Entry[]) {
    setMoreOpen(false);
    const targets = selectionRoots(items).filter(item => item.parent);
    if (!targets.length) return;
    const title = targets.length === 1 ? 'Delete ' + targets[0].name + '?' : 'Delete ' + targets.length + ' items?';
    closeMenuThen(() => Alert.alert(title, targets.some(item => item.folder) ? 'This also deletes folder contents.' : undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void run(async () => {
        const changes: EntryChange[] = [];
        try {
          for (const before of targets) {
            await deleteEntry(await resolveEntry(before));
            changes.push({ before });
          }
        } finally {
          await remapEntries(changes);
          setSelection(current => current.filter(item => !changes.some(({ before }) => isWithin(item, before))));
          refresh();
        }
      }) },
    ]));
  }

  function submitName() {
    if (menu?.type !== 'name' || !name.trim()) return;
    const { entry } = menu;
    const value = name.trim();
    void run(async () => {
      await remap(entry, await renameEntry(entry, value));
      setMenu(undefined);
      refresh();
    });
  }

  function beginName(entry: Entry, surface: EditName['surface']) {
    const edit = { entry, surface, draft: surface === 'title' ? noteTitle(entry) : entry.name };
    activeName.current = edit;
    setEditName(edit);
  }

  function takeName(edit = activeName.current, value = edit?.draft): NameChange | undefined {
    if (!edit || edit !== activeName.current) return;
    activeName.current = undefined;
    setEditName(undefined);
    const { entry, surface } = edit;
    const trimmed = value?.trim();
    if (!trimmed) return;
    const name = surface === 'title' && !/\.md$/i.test(trimmed) ? trimmed + '.md' : trimmed;
    if (name !== entry.name) return { entry, name };
  }

  async function commitName(change?: NameChange) {
    if (!change) return undefined;
    const next = await renameEntry(change.entry, change.name);
    await remap(change.entry, next);
    refresh();
    return next;
  }

  function finishInlineName(edit?: EditName, value?: string) {
    const change = takeName(edit, value);
    if (change) void run(async () => { await commitName(change); }, true);
  }

  function closeDrawer() {
    finishInlineName();
    Keyboard.dismiss();
    setDrawer(false);
  }

  function makeNew(kind: 'file' | 'folder', surface: 'list' | 'drawer', selected?: Entry) {
    const rename = takeName();
    closeMenuThen(() => void run(async () => {
      const renamed = await commitName(rename);
      const target = selected ?? folder ?? await getHome();
      if (!target || !inScope(target, prefs.samuel, rootEnabled)) return;
      const previous = documents.Browse;
      if (kind === 'file' && previous && previous.draft !== previous.original) {
        await writeText(previous.entry.id === rename?.entry.id && renamed ? renamed : previous.entry, previous.draft);
      }
      const entry = await quickCreate(target, kind);
      goTo(target, surface === 'drawer' && kind === 'folder');
      if (kind === 'file') {
        const instance = ++documentSequence.current;
        setDocuments(latest => ({
          ...latest, Browse: { entry, instance, mode: 'source', original: '', draft: '', slide: true },
        }));
        setSaved(state => ({ ...state, recent: addLocation(state.recent, entry, 30) }));
      }
      beginName(entry, kind === 'file' ? 'title' : surface);
      refresh();
    }, true));
  }

  function importIntoFolder() {
    closeMenuThen(() => void run(async () => {
      const target = folder ?? await getHome();
      if (!target) return;
      const imported = await importFiles(target);
      if (imported.length > 0) {
        goTo(target);
        refresh();
      }
    }));
  }

  function saveDocument() {
    if (!document) return;
    void run(async () => {
      await writeText(document.entry, document.draft);
      updateDocument({ original: document.draft });
      refresh();
    });
  }

  function toClipboard(items: Entry[], transfer: Transfer) {
    setClipboard({ entries: selectionRoots(items), transfer });
    clearSelection();
    setMenu(undefined);
  }

  async function transferEntries(items: Entry[], target: Entry, transfer: Transfer, fromClipboard = false) {
    const destination = await resolveEntry(target);
    const changes: EntryChange[] = [];
    const completed = new Set<string>();
    try {
      for (const before of selectionRoots(items)) {
        const entry = await resolveEntry(before);
        if (transfer === 'move') changes.push({ before, after: await moveEntry(entry, destination) });
        else await copyEntry(entry, destination);
        completed.add(before.id);
      }
    } finally {
      await remapEntries(changes);
      if (fromClipboard && transfer === 'move') {
        const remaining = items.filter(entry => !completed.has(entry.id));
        setClipboard(remaining.length ? { entries: remaining, transfer } : undefined);
      }
      setMoreOpen(false);
      setSelection(current => current.filter(item => !completed.has(item.id)));
      refresh();
    }
  }

  function pasteIntoFolder() {
    if (!folder || !clipboard) return;
    closeMenuThen(() => void run(() => transferEntries(clipboard.entries, folder, clipboard.transfer, true)));
  }

  function chooseDestination(items: Entry[], transfer: Transfer) {
    const destination = items[0]?.parent ?? folder;
    if (!destination) return;
    setMoreOpen(false);
    setMenu({ type: 'destination', entries: items, transfer, destination });
  }

  function chooseArchive(items: Entry[]) {
    const destination = items[0]?.parent ?? folder;
    if (!destination) return;
    setName(items.length === 1 ? items[0].name + '.zip' : 'Archive.zip');
    setMoreOpen(false);
    setMenu({ type: 'archive', entries: selectionRoots(items), destination });
  }

  function submitArchive() {
    if (menu?.type !== 'archive' || !name.trim()) return;
    const filename = name.trim();
    const { entries, destination } = menu;
    void run(async () => {
      await archiveEntries(entries, destination, /\.zip$/i.test(filename) ? filename : filename + '.zip');
      clearSelection();
      setMenu(undefined);
      refresh();
    });
  }

  function togglePin(items: Entry[]) {
    const unpin = items.every(item => saved.pins.some(pin => pin.id === item.id));
    setSaved(state => {
      const pins = state.pins.filter(pin => !items.some(item => item.id === pin.id));
      return { ...state, pins: unpin ? pins : [...items, ...pins] };
    });
    setMoreOpen(false);
    setMenu(undefined);
  }

  function hide(item: Entry) {
    const name = item.name.startsWith('.') ? item.name.slice(1) : '.' + item.name;
    closeMenuThen(() => void run(async () => {
      await remap(item, await renameEntry(item, name));
      clearSelection();
      refresh();
    }));
  }

  function rowMenu(entry: Entry) { setMenu({ type: 'entry', entry }); }

  function openIn(entry: Entry) {
    setMoreOpen(false);
    closeMenuThen(() => void run(async () => { await openSystem(await resolveEntry(entry), true); }));
  }

  function fileActions(items: Entry[], photoOnly = false) {
    const item = items.length === 1 ? items[0] : undefined;
    const mutable = !photoOnly && items.every(item => item.parent);
    const pinned = items.every(item => saved.pins.some(pin => pin.id === item.id));
    const bookmarked = item && saved.bookmarks.some(bookmark => bookmark.id === item.id);
    return <>
      {mutable && item && <RowAction icon={item.name.startsWith('.') ? Eye : EyeOff}
        label={item.name.startsWith('.') ? 'Unhide' : 'Hide'} onPress={() => hide(item)} />}
      {item && !item.folder && <>
        <RowAction icon={Share2} label="Share" onPress={() => {
          setMoreOpen(false);
          closeMenuThen(() => void run(async () => {
            const entry = await resolveEntry(item);
            await shareAsync(await uriForSharing(entry), { mimeType: entry.mime });
          }));
        }} />
        <RowAction icon={ExternalLink} label="Open in" onPress={() => openIn(item)} />
      </>}
      {item && !photoOnly && <RowAction icon={Bookmark} label={bookmarked ? 'Remove bookmark' : 'Add bookmark'}
        onPress={() => { setMoreOpen(false); toggleBookmark(item); }} />}
      {mutable && <RowAction icon={Archive} label="Compress to ZIP" onPress={() => chooseArchive(items)} />}
      {mutable && <RowAction icon={Pin} label={pinned ? 'Unpin from top' : 'Pin to top'} onPress={() => togglePin(items)} />}
      {item && !photoOnly && <RowAction icon={Search} label="Web search" onPress={() => {
        setMoreOpen(false);
        closeMenuThen(() => void run(() => Linking.openURL('https://www.google.com/search?q=' + encodeURIComponent(item.name))));
      }} />}
      {item && <RowAction icon={Info} label="Properties"
        onPress={() => { setMoreOpen(false); setMenu({ type: 'properties', entry: item }); }} />}
      {mutable && <>
        <RowAction icon={FolderInput} label="Move to" onPress={() => chooseDestination(items, 'move')} />
        <RowAction icon={Copy} label="Copy to" onPress={() => chooseDestination(items, 'copy')} />
      </>}
    </>;
  }

  const root = folder ? entryRoot(folder) : home;
  const places = useMemo(() => saved.bookmarks.filter(entry => inScope(entry, prefs.samuel, rootEnabled)),
    [saved.bookmarks, prefs.samuel, rootEnabled]);
  const recent = useMemo(() => saved.recent.filter(entry => inScope(entry, prefs.samuel, rootEnabled)),
    [saved.recent, prefs.samuel, rootEnabled]);
  const pinIds = useMemo(() => saved.pins.length ? new Set(saved.pins.map(entry => entry.id)) : undefined, [saved.pins]);
  const contents = useMemo(() => {
    if (section === 'Places') return places;
    if (section === 'Recent') return recent;
    if (!browsing || !contentsResult?.items) return noEntries;
    const items = contentsResult.items.filter(entry => visible(entry, prefs.hidden));
    return sortEntries(items, prefs.sort, prefs.ascending, pinIds);
  }, [section, places, recent, browsing, contentsResult, prefs.hidden, prefs.sort, prefs.ascending, pinIds]);
  const selectionIds = useMemo(() => new Set(selection.map(entry => entry.id)), [selection]);
  const clipboardLabel = clipboard ? (clipboard.transfer === 'move' ? 'Move ' : 'Paste ') +
    (clipboard.entries.length === 1 ? clipboard.entries[0].name : clipboard.entries.length + ' items') + ' here' : '';
  const onWelcome = atWelcome && section === 'Browse' && !searching;
  const showList = !document || searching;
  const currentEntry = document?.entry ?? (section === 'Browse' && !onWelcome ? folder : undefined);
  const title = document ? noteTitle(document.entry)
    : section === 'Browse' ? (onWelcome ? 'YHWH' : folder?.name ?? 'YHWH')
      : section === 'Places' ? (atWelcome ? 'Places' : 'cd') : (atWelcome ? 'Recent' : 'History');
  const sortLabel = sorts.find(sort => sort.key === prefs.sort)?.label;
  const titleRename = editName?.surface === 'title' && editName.entry.id === document?.entry.id;
  const inlineRename = editName && {
    entry: editName.entry,
    onFinish: (value: string) => finishInlineName(editName, value),
    onDraft: (value: string) => { if (activeName.current === editName) editName.draft = value; },
  };
  const nameless = !!document && /^Nameless(?: \d+)?\.md$/i.test(document.entry.name);
  const canOpenFolder = selection.length ? selection.length === 1 && selection[0].folder : contents.some(entry => entry.folder);
  const shortcuts: Partial<Record<DirectoryCommand, (event: DirectoryShortcutEvent) => void>> =
    browsing && !searching && !editName && !menu && !moreOpen && !gallery && !drawer && !busy ? {
      back: trail.back.length ? () => stepDirectory('back') : undefined,
      forward: trail.forward.length ? () => stepDirectory('forward') : undefined,
      parent: folder?.parent ? openParent : undefined,
      open: canOpenFolder ? ({ focusedEntryId }) => {
        const entry = selection[0] ?? contents.find(entry => entry.id === focusedEntryId);
        if (entry?.folder) openEntry(entry, true);
      } : undefined,
      home: openHome,
      location: promptPath,
    } : {};
  const enabledShortcuts = Object.entries(shortcuts).filter(([, command]) => command).map(([id]) => id).join(' ');
  const runDirectoryShortcut = useEffectEvent((event: DirectoryShortcutEvent) => shortcuts[event.command]?.(event));

  useEffect(() => {
    const subscription = directoryShortcuts?.addListener('onCommand', event => runDirectoryShortcut(event));
    return () => {
      subscription?.remove();
      directoryShortcuts?.setEnabledCommands([]);
    };
  }, []);

  useEffect(() => {
    directoryShortcuts?.setEnabledCommands(enabledShortcuts ? enabledShortcuts.split(' ') : []);
  }, [enabledShortcuts]);

  if (!initialized) {
    return <View style={[screen.boot, { paddingTop: insets.top }]}>
      {starting ? <ActivityIndicator color={colors.lavender} /> : <>
        <Text style={styles.message}>{startupError || 'Could not open storage.'}</Text>
        <Pressable style={styles.button} accessibilityRole="button" onPress={() => setBoot(value => value + 1)}>
          <Text style={styles.buttonText}>Retry</Text>
        </Pressable>
      </>}
    </View>;
  }

  function selectSection(label: Section) {
    if (label === 'Browse') openHome();
    else openCollection(label);
  }

  function openSearch() {
    void run(async () => {
      const target = folder ?? await getHome();
      if (!target) return;
      goTo(target);
      setSearching(true);
    });
  }

  const editor = document && (
    <DocumentPane document={document} fontSize={prefs.fontSize} saving={busy}
      onDraft={draft => updateDocument({ draft })} onSave={saveDocument} />
  );
  const deviceActions = !prefs.samuel && <>
    {directPaths && <>
      <RowAction icon={HardDrive} label="Filesystem /" detail={rootEnabled ? 'Root access on' : undefined}
        onPress={() => openPath('/')} />
      <RowAction icon={Terminal} label="Open path" onPress={promptPath} />
    </>}
    <RowAction icon={FolderOpen} label={Platform.OS === 'android' ? 'Choose from Android Files' : 'Add a device folder'}
      onPress={attachFolder} />
  </>;
  const rootAction = rootAccess && <RowAction icon={Shield}
    label={rootEnabled ? 'Turn off root access' : 'Enable root access'}
    detail={rootEnabled ? 'On for this session' : 'Requires superuser approval on a rooted device'}
    onPress={toggleRootAccess} />;
  const directoryActions = [
    { glyph: '一', name: 'Back', onPress: () => stepDirectory('back'), disabled: !trail.back.length },
    { glyph: '十', name: 'Forward', onPress: () => stepDirectory('forward'), disabled: !trail.forward.length },
    { glyph: '..', name: 'Parent directory', onPress: openParent, disabled: !folder?.parent },
    { glyph: '～', name: 'Home directory', onPress: openHome },
    { glyph: '＠', name: 'Go to working bookmark', hint: trail.anchor?.name, onPress: openAnchor, disabled: !trail.anchor },
    { glyph: '/', name: 'Root directory', onPress: openRoot },
  ];
  return (
    <KeyboardAvoidingView style={[screen.safe, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={screen.frame}>
        <Animated.View style={[screen.main, contentStyle]} accessibilityElementsHidden={drawer || !!gallery || moreOpen}
          importantForAccessibility={drawer || gallery || moreOpen ? 'no-hide-descendants' : 'auto'}>
          {selection.length > 0 ? (
            <View style={screen.header}>
              <IconButton icon={X} label="Clear selection" onPress={clearSelection} />
              <Text accessibilityRole="header" style={screen.title}>{selection.length} selected</Text>
              <IconButton icon={CheckSquare} label="Select all" onPress={() => setSelection(contents.filter(entry => !!entry.parent))} />
            </View>
          ) : <View style={screen.header}>
            <IconButton icon={PanelLeftOpen} label="Open file drawer" onPress={() => {
              if (!root) { openHome(); return; }
              Keyboard.dismiss(); setDrawer(true);
            }} />
            {searching ? (
              <TextInput autoFocus accessibilityLabel="Search files" placeholder="Search this folder"
                placeholderTextColor={colors.muted} value={query} onChangeText={setQuery}
                autoCapitalize="none" autoCorrect={false} returnKeyType="search" style={screen.search} />
            ) : titleRename && inlineRename ? (
              <RenameField key={document.instance} label="File name" name={title} onFinish={inlineRename.onFinish}
                onDraft={inlineRename.onDraft} style={screen.titleField} />
            ) : nameless && document ? (
              <Pressable accessibilityRole="button" accessibilityLabel={'Rename ' + title}
                onPress={() => beginName(document.entry, 'title')} style={screen.titleButton}>
                <Text numberOfLines={prefs.wrapNames ? undefined : 1} style={[screen.title, { flex: 0, color: namelessRed }]}>{title}</Text>
              </Pressable>
            ) : !document && section === 'Browse' && !onWelcome && folder ? (
              <PathBreadcrumbs folder={folder} onOpen={goTo}
                onShowAncestors={entries => setMenu({ type: 'ancestors', entries })} />
            ) : <Text accessibilityRole="header" numberOfLines={document && prefs.wrapNames ? undefined : 1}
              style={screen.title}>{title}</Text>}
            {!searching && currentEntry && isRootEntry(currentEntry) && <Text style={styles.label}>Root</Text>}
            {searching ? <IconButton icon={X} label="Close search" onPress={leaveSearch} /> :
              <>
                <IconButton icon={House} label="Home directory" onPress={openHome} />
                {document ?
                  <IconButton icon={document.mode === 'source' ? BookOpen : Code2}
                    label={document.mode === 'source' ? 'Reading view' : 'Source mode'}
                    onPress={() => updateDocument({ mode: document.mode === 'source' ? 'read' : 'source' })} /> :
                  !document && <IconButton icon={Search} label="Search files" onPress={openSearch} />}
                <IconButton icon={EllipsisVertical} label={document ? 'File menu' : 'Browse menu'}
                  onPress={() => setMenu(document ? { type: 'document', entry: document.entry } : { type: 'browse' })} />
              </>}
          </View>}
          {browsing && folder && !selection.length && <View style={screen.directoryActions}>
            {directoryActions.map(({ glyph, name, hint, onPress, disabled }) => <Pressable key={glyph}
              accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ disabled: busy || !!disabled }}
              accessibilityHint={hint} disabled={busy || disabled} onPress={onPress}
              style={({ pressed }) => [screen.directoryButton, pressed && styles.highlight, (busy || disabled) && styles.disabled]}>
              <Text style={screen.directoryGlyph}>{glyph}</Text>
            </Pressable>)}
          </View>}
          {onWelcome ? <Welcome artwork={prefs.inscriptions} samuel={prefs.samuel}
            onPlaces={() => openCollection('Places')} onHome={openHome} /> : showList ? (
            <>
              {section === 'Browse' && folder && (
                <View style={screen.listHeader}>
                  <Text style={[styles.label, { flex: 1 }]}>{loading ? 'Working…' :
                    contents.length + (contents.length === 1 ? ' item' : ' items')}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Sort files" onPress={() => setMenu({ type: 'sort' })}
                    style={screen.sort}>
                    <Text style={screen.sortText}>{sortLabel}</Text>
                    {prefs.ascending ? <ArrowUp color={colors.lavender} size={13} /> : <ArrowDown color={colors.lavender} size={13} />}
                  </Pressable>
                  <IconButton icon={prefs.grid ? List : Grid2X2} label={prefs.grid ? 'List view' : 'Grid view'}
                    onPress={() => setPreference({ grid: !prefs.grid })} />
                </View>
              )}
              <View style={screen.list}>
                <FileList entries={contents} list={section} folderId={section === 'Browse' ? folder?.id : undefined}
                  loading={loading} grid={section === 'Browse' && prefs.grid}
                  empty={section === 'Places' ? 'Bookmarked folders appear here.' :
                    section === 'Recent' ? 'Files you open appear here.' : term ? 'No matching files.' : 'This folder is empty.'}
                  search={!!term} error={section === 'Browse' ? contentsResult?.error : undefined}
                  thumbnails={prefs.thumbnails} wrapNames={prefs.wrapNames}
                  rename={editName?.surface === 'list' && editName.entry.parent?.id === folder?.id &&
                    section === 'Browse' && !searching ? inlineRename : undefined}
                  selection={selectionIds} onSelect={selectEntry}
                  onPress={entry => openEntry(entry, section === 'Browse')} onMore={rowMenu} onRefresh={refresh} />
                {section === 'Places' && !prefs.samuel && <View style={screen.placesActions}>
                  {deviceActions}
                </View>}
              </View>
            </>
          ) : document.slide ? (
            <CreatedDocumentEntrance key={document.instance}>{editor}</CreatedDocumentEntrance>
          ) : <View key={document.instance} style={screen.list}>{editor}</View>}
          {clipboard && !selection.length && !document && !onWelcome && section === 'Browse' && (
            <PasteBar label={clipboardLabel} onPaste={pasteIntoFolder} onClear={() => setClipboard(undefined)} />
          )}
          {selection.length > 0 ? (
            <SelectionToolbar count={selection.length} onCopy={() => toClipboard(selection, 'copy')}
              onCut={() => toClipboard(selection, 'move')} onDelete={() => remove(selection)}
              onRename={() => { if (selection.length === 1) { promptRename(selection[0]); clearSelection(); } }}
              moreOpen={moreOpen} onMore={() => setMoreOpen(open => !open)} />
          ) : <View style={screen.tabs}>
            {tabs.map(({ label, command, icon: Icon }) => (
              <Pressable accessibilityRole="tab" accessibilityState={{ selected: section === label }} key={label}
                accessibilityLabel={atWelcome ? label : command} onPress={() => selectSection(label)}
                style={[screen.tab, section === label && screen.activeTab]}>
                <Icon size={19} strokeWidth={1.65} color={section === label ? colors.lavender : colors.muted} />
                <Text style={[screen.tabLabel, section === label && { color: colors.lavender }]}>{atWelcome ? label : command}</Text>
                {documents[label] && <View style={screen.tabDot} />}
              </Pressable>
            ))}
            {atWelcome ? (
              <Pressable accessibilityRole="button" onPress={() => setMenu({ type: 'new' })} style={screen.tab}>
                <Plus size={19} color={colors.gold} strokeWidth={1.8} />
                <Text style={screen.createLabel}>New</Text>
              </Pressable>
            ) : (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel="creat" onPress={() => makeNew('file', 'list')}
                  style={screen.tab}>
                  <FilePenLine size={19} color={colors.gold} strokeWidth={1.65} />
                  <Text style={screen.createLabel}>creat</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="mkdir" onPress={() => makeNew('folder', 'list')}
                  style={screen.tab}>
                  <FolderPlus size={19} color={colors.gold} strokeWidth={1.65} />
                  <Text style={screen.createLabel}>mkdir</Text>
                </Pressable>
              </>
            )}
          </View>}
        </Animated.View>
        {root && <Animated.View pointerEvents={drawer ? 'auto' : 'none'}
          accessibilityElementsHidden={!drawer} importantForAccessibility={drawer ? 'auto' : 'no-hide-descendants'}
          style={[screen.drawer, { width: drawerWidth }, drawerStyle]}>
          <FileDrawer key={root.id} root={root} open={drawer} selected={document?.entry} revision={revision}
            sort={prefs.sort} ascending={prefs.ascending} showHidden={prefs.hidden}
            thumbnails={prefs.thumbnails} wrapNames={prefs.wrapNames}
            rename={editName?.surface === 'drawer' ? inlineRename : undefined}
            onOpenFile={(entry, siblings) => openEntry(entry, true, siblings)}
            onNewFile={target => makeNew('file', 'drawer', target)}
            onNewFolder={target => makeNew('folder', 'drawer', target)}
            onSettings={() => setMenu({ type: 'settings' })} onSort={() => setMenu({ type: 'sort' })}
            onClose={closeDrawer} />
        </Animated.View>}
        {drawer && <Pressable accessibilityRole="button" accessibilityLabel="Dismiss file drawer" onPress={closeDrawer}
          style={[screen.scrim, { left: drawerWidth }]} />}
        {moreOpen && selection.length > 0 && (
          <SelectionOverflow onClose={() => setMoreOpen(false)}>{fileActions(selection)}</SelectionOverflow>
        )}
        {gallery && (
          <View style={StyleSheet.absoluteFill}>
            <Gallery images={gallery.images} initialId={gallery.initialId} wrapNames={prefs.wrapNames}
              onClose={() => setGallery(undefined)} onMore={entry => setMenu({ type: 'photo', entry })} />
          </View>
        )}
      </View>
      <Sheet open={!!menu} title={
        menu?.type === 'entry' || menu?.type === 'document' || menu?.type === 'photo' ? menu.entry.name :
          menu?.type === 'settings' ? 'Settings' : menu?.type === 'sort' ? 'Sort files' :
            menu?.type === 'startup' ? 'Startup folder' : menu?.type === 'ancestors' ? 'Parent folders' :
            menu?.type === 'name' ? 'Rename' :
              menu?.type === 'properties' ? 'Properties' : menu?.type === 'archive' ? 'Compress to ZIP' :
                menu?.type === 'destination' ? (menu.transfer === 'move' ? 'Move to folder' : 'Copy to folder') :
                  menu?.type === 'new' ? 'New' : menu?.type === 'path' ? 'Open path' : 'Browse'
      } onClose={() => setMenu(undefined)} onAfterClose={finishMenuDismissal}
        wrapTitle={prefs.wrapNames && (menu?.type === 'entry' || menu?.type === 'document' || menu?.type === 'photo')}
        tall={menu?.type === 'settings' || menu?.type === 'destination' || menu?.type === 'entry'}>
        {menu?.type === 'new' && <View style={styles.group}>
          <RowAction icon={FilePenLine} label="creat" onPress={() => makeNew('file', 'list')} />
          <RowAction icon={FolderPlus} label="mkdir" onPress={() => makeNew('folder', 'list')} />
          <RowAction icon={Upload} label="Import files" detail={folder?.name} onPress={importIntoFolder} />
        </View>}
        {menu?.type === 'browse' && <View style={styles.group}>
          {tabDocument?.parked && <RowAction icon={BookOpen} label={'Return to ' + tabDocument.entry.name} onPress={() => {
            if (section === 'Browse') setAtWelcome(false);
            updateDocument({ parked: false });
            setMenu(undefined);
          }} />}
          {deviceActions}
          {folder && !onWelcome && <>
            <RowAction icon={Bookmark} label="Set @" detail={folder.name} onPress={setAnchor} />
            <RowAction icon={Bookmark} label={saved.bookmarks.some(item => item.id === folder.id) ? 'Remove folder bookmark' : 'Bookmark this folder'}
              onPress={() => toggleBookmark(folder)} />
            {!isRootEntry(folder) && <RowAction icon={House}
              label={startup?.id === folder.id ? 'Use welcome at startup' : 'Open this folder at startup'}
              onPress={() => setStartup(startup?.id === folder.id ? undefined : folder)} />}
            <RowAction icon={RefreshCw} label="Refresh" onPress={() => { refresh(); setMenu(undefined); }} />
          </>}
          <RowAction icon={Upload} label="Import files" detail={folder?.name} onPress={importIntoFolder} />
          {!onWelcome && <RowAction icon={House} label="Welcome screen" onPress={() => { setMenu(undefined); goWelcome(); }} />}
          <RowAction icon={Settings} label="Settings" onPress={() => setMenu({ type: 'settings' })} />
        </View>}
        {menu?.type === 'path' && <>
          <View style={screen.form}>
            <Text style={styles.label}>Folder path</Text>
            <TextInput autoFocus accessibilityLabel="Folder path" value={path} onChangeText={setPath}
              autoCapitalize="none" autoCorrect={false} spellCheck={false} placeholder={directPaths ? '/sdcard/Download' : 'Folder name'} returnKeyType="go"
              placeholderTextColor={colors.muted} style={screen.nameInput} onSubmitEditing={() => openPath(path, true)} />
            {!!pathError && <Text accessibilityLiveRegion="polite" selectable style={screen.pathError}>{pathError}</Text>}
            <Pressable disabled={!path || busy} accessibilityRole="button" onPress={() => openPath(path, true)}
              style={[styles.button, (!path || busy) && styles.disabled]}>
              <Text style={styles.buttonText}>{busy ? 'Working…' : rootEnabled ? 'Open as root' : 'Open'}</Text>
            </Pressable>
          </View>
          {rootAction && <View style={styles.group}>{rootAction}</View>}
        </>}
        {menu?.type === 'sort' && <View style={styles.group}>
          {sorts.map(({ key, label }) => <RowAction key={key} icon={ArrowUpDown} label={label}
            detail={prefs.sort === key ? 'Selected' : undefined}
            onPress={() => { setPreference({ sort: key, ascending: key === 'name' }); setMenu(undefined); }} />)}
          <RowAction icon={prefs.ascending ? ArrowDown : ArrowUp} label={prefs.ascending ? 'Descending' : 'Ascending'}
            onPress={() => { setPreference({ ascending: !prefs.ascending }); setMenu(undefined); }} />
        </View>}
        {menu?.type === 'settings' && <View style={styles.group}>
          <RowAction icon={Shield} label="Samuel Mode"
            detail={prefs.samuel ? 'On · only the sandbox folder' : 'Off · use device storage'}
            onPress={toggleSamuel} />
          {!prefs.samuel && <RowAction icon={HardDrive}
            label={Platform.OS === 'ios' ? 'Choose device home' : 'Device storage access'}
            detail={device?.name} onPress={() => closeMenuThen(() => void run(async () => {
              const picked = await requestDeviceHome();
              if (!picked) return;
              setDevice(picked);
              setSaved(state => ({ ...state, home: picked }));
              goTo(picked);
            }))} />}
          {rootAction}
          <RowAction icon={House} label="Startup folder" detail={startup?.name ?? 'Welcome screen'}
            onPress={() => setMenu({ type: 'startup' })} />
          <RowAction icon={Picture} label="Wadi el-Hol artwork" detail={prefs.inscriptions ? 'Shown on the home screen' : 'Hidden'}
            onPress={() => setPreference({ inscriptions: !prefs.inscriptions })} />
          <RowAction icon={prefs.grid ? Grid2X2 : List} label="Default layout" detail={prefs.grid ? 'Grid' : 'List'}
            onPress={() => setPreference({ grid: !prefs.grid })} />
          <RowAction icon={Picture} label="File thumbnails" detail={prefs.thumbnails ? 'Shown' : 'Hidden'}
            onPress={() => setPreference({ thumbnails: !prefs.thumbnails })} />
          <RowAction icon={Type} label="filenames: wrap full vs appreviate" detail={prefs.wrapNames ? 'Wrap full' : 'Appreviate'}
            onPress={() => setPreference({ wrapNames: !prefs.wrapNames })} />
          <RowAction icon={Eye} label="Hidden files" detail={prefs.hidden ? 'Shown' : 'Hidden'}
            onPress={() => setPreference({ hidden: !prefs.hidden })} />
          <RowAction icon={BookOpen} label="Open text files in" detail={prefs.reading ? 'Reading view' : 'Source mode'}
            onPress={() => setPreference({ reading: !prefs.reading })} />
          <RowAction icon={Type} label="Editor text size" detail={prefs.fontSize + ' pt'}
            onPress={() => setPreference({ fontSize: prefs.fontSize >= 22 ? 14 : prefs.fontSize + 2 })} />
        </View>}
        {menu?.type === 'ancestors' && <View style={styles.group}>
          {menu.entries.map(entry => <RowAction key={entry.id} icon={Folder} label={entry.name}
            onPress={() => { setMenu(undefined); goTo(entry); }} />)}
        </View>}
        {menu?.type === 'startup' && <View style={styles.group}>
          <RowAction icon={House} label="Welcome screen" detail={!startup ? 'Selected' : undefined}
            onPress={() => setStartup()} />
          {[folder, home, ...places].filter((entry, index, all): entry is Entry =>
            !!entry?.folder && !isRootEntry(entry) && all.findIndex(other => other?.id === entry.id) === index)
            .map(entry => <RowAction key={entry.id} icon={Folder} label={entry.name}
              detail={startup?.id === entry.id ? 'Selected' : undefined}
              onPress={() => setStartup(entry)} />)}
        </View>}
        {(menu?.type === 'name' || menu?.type === 'archive') && (
          <View style={screen.form}>
            <Text style={styles.label}>{menu.type === 'archive' ? 'Archive name' : 'Name'}</Text>
            <TextInput accessibilityLabel={menu.type === 'archive' ? 'Archive name' : 'Name'}
              value={name} onChangeText={setName}
              autoCapitalize="none" autoCorrect={false} placeholder="Name"
              placeholderTextColor={colors.muted} style={screen.nameInput}
              onSubmitEditing={menu.type === 'archive' ? submitArchive : submitName} />
            <Pressable disabled={!name.trim() || busy} accessibilityRole="button"
              onPress={menu.type === 'archive' ? submitArchive : submitName}
              style={[styles.button, (!name.trim() || busy) && { opacity: 0.4 }]}>
              <Text style={styles.buttonText}>{menu.type === 'archive' ? 'Compress' : 'Rename'}</Text>
            </Pressable>
          </View>
        )}
        {menu?.type === 'photo' && <View style={styles.group}>{fileActions([menu.entry], true)}</View>}
        {menu?.type === 'properties' && <FileProperties entry={menu.entry} itemCount={propertyCount} />}
        {(menu?.type === 'document' || menu?.type === 'entry') && (() => {
          const { entry } = menu;
          return <>
            {menu.type === 'document' && document && <View style={styles.group}>
              <RowAction icon={X} label="Close file" onPress={() => closeMenuThen(closeDocument)} />
              <RowAction icon={BookOpen} label="Reading view" onPress={() => { updateDocument({ mode: 'read' }); setMenu(undefined); }} />
              <RowAction icon={Code2} label="Source mode" onPress={() => { updateDocument({ mode: 'source' }); setMenu(undefined); }} />
              <RowAction icon={Pin} label={document.pinned ? 'Unpin file' : 'Pin file'}
                onPress={() => { updateDocument({ pinned: !document.pinned }); setMenu(undefined); }} />
            </View>}
            <View style={styles.group}>
              {fileActions([entry])}
            </View>
            <View style={styles.group}>
              {entry.folder && !isRootEntry(entry) && <RowAction icon={House} label="Open this folder at startup"
                onPress={() => setStartup(entry)} />}
              {entry.parent && <>
                <RowAction icon={Pencil} label="Rename" onPress={() => promptRename(entry)} />
                <RowAction icon={Copy} label="Copy" onPress={() => toClipboard([entry], 'copy')} />
                <RowAction icon={Scissors} label="Cut" onPress={() => toClipboard([entry], 'move')} />
                <RowAction icon={Trash2} label="Delete" danger onPress={() => remove([entry])} />
              </>}
            </View>
          </>;
        })()}
        {menu?.type === 'destination' && <>
          <Text style={styles.message}>{menu.destination.name}</Text>
          <View style={styles.group}>
            <RowAction icon={FolderInput} label={menu.transfer === 'move' ? 'Move here' : 'Copy here'} onPress={() => {
              const { entries, destination, transfer } = menu;
              setMenu(undefined);
              void run(() => transferEntries(entries, destination, transfer));
            }} />
            {menu.destination.parent && <RowAction icon={ChevronLeft} label="Parent folder"
              onPress={() => setMenu({ ...menu, destination: menu.destination.parent! })} />}
            {[...places, ...(home && !places.some(item => item.id === home.id) ? [home] : [])]
              .filter(item => item.folder && !item.parent && item.id !== entryRoot(menu.destination).id)
              .map(item => <RowAction key={item.id} icon={HardDrive} label={item.name}
                onPress={() => setMenu({ ...menu, destination: item })} />)}
          </View>
          {moveError ? <Text style={styles.message}>{moveError}</Text> : null}
          <View style={styles.group}>
            {moveFolders.filter(item => !menu.entries.some(entry => isWithin(item, entry))).map(item =>
              <RowAction key={item.id} icon={Folder} label={item.name} onPress={() => setMenu({ ...menu, destination: item })} />)}
          </View>
        </>}
      </Sheet>
    </KeyboardAvoidingView>
  );
}

const screen = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.rail },
  frame: { flex: 1, overflow: 'hidden' },
  main: { flex: 1, backgroundColor: colors.background },
  directoryActions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, backgroundColor: colors.rail },
  directoryButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  directoryGlyph: { color: colors.text, fontSize: 19, fontWeight: '600' },
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, gap: 12 },
  header: {
    flexDirection: 'row', alignItems: 'center', minHeight: 73, paddingHorizontal: 12,
    gap: 3, backgroundColor: colors.rail,
  },
  title: { color: colors.text, flex: 1, fontWeight: '700', fontSize: 26, marginLeft: 4, paddingVertical: 6 },
  titleButton: { flex: 1, minHeight: 48, justifyContent: 'center' },
  titleField: { flex: 1, fontWeight: '700', fontSize: 24, marginLeft: 2 },
  search: {
    flex: 1, minHeight: 44, borderRadius: 10, paddingHorizontal: 11,
    fontSize: 17, color: colors.text, backgroundColor: colors.panel,
  },
  listHeader: {
    flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 20, paddingRight: 13,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, gap: 7,
  },
  sort: { minHeight: 44, paddingHorizontal: 8, gap: 6, flexDirection: 'row', alignItems: 'center' },
  sortText: { color: colors.lavender, fontSize: 14 },
  list: { flex: 1 },
  placesActions: { paddingHorizontal: 12 },
  pathError: { color: colors.danger, fontSize: 14 },
  tabs: {
    flexDirection: 'row', backgroundColor: colors.rail, borderTopWidth: 1,
    borderColor: colors.line, paddingVertical: 6, paddingHorizontal: 8, gap: 5,
  },
  tab: { flex: 1, justifyContent: 'center', alignItems: 'center', minHeight: 53, gap: 4, borderRadius: 13 },
  activeTab: { backgroundColor: colors.selected },
  tabLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  createLabel: { color: colors.gold, fontSize: 12, fontWeight: '600' },
  tabDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.gold, position: 'absolute', top: 8, right: 13 },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, backgroundColor: '#0008' },
  form: { gap: 13, padding: 7 },
  nameInput: {
    minHeight: 50, backgroundColor: colors.rail, borderRadius: 10, paddingHorizontal: 13,
    borderWidth: 1, borderColor: colors.line, fontSize: 17, color: colors.text,
  },
});
