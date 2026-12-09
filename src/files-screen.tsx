import { shareAsync } from 'expo-sharing';
import {
  ArrowDown, ArrowUp, ArrowUpDown, BookOpen, Bookmark, ChevronLeft, ChevronRight, ClipboardPaste,
  Clock, Code2, Copy, EllipsisVertical, Eye, FilePenLine, Folder, FolderInput, FolderOpen,
  FolderPlus, Grid2X2, HardDrive, House, Image as Picture, List, PanelLeftOpen, Pencil, Pin, Plus, Shield,
  RefreshCw, Search, Settings, Share2, Trash2, Type, Upload, X,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FileList } from './browser';
import { CreatedDocumentEntrance, DocumentPane, type Document } from './document';
import { FileDrawer } from './file-drawer';
import {
  appRoot, copyEntry, deleteEntry, deviceHome, entryRoot, importFiles, isAppEntry, isSandboxLocation, isSessionFolder,
  isText, isWithin, listEntries, loadState, moveEntry, pickFolder, previewEntry, readText, remapEntry,
  renameEntry, requestDeviceHome, resolveEntry, saveState, searchEntries, sortEntries, uriForSharing, writeText,
  type Entry, type Sort,
} from './files';
import { quickCreate } from './quick-create';
import { namelessRed, RenameField } from './rename-field';
import { colors, IconButton, RowAction, Sheet, styles } from './ui';
import { Welcome } from './welcome';

type Section = 'Browse' | 'Places' | 'Recent';
type Preferences = {
  sort: Sort; ascending: boolean; grid: boolean; hidden: boolean;
  reading: boolean; inscriptions: boolean; fontSize: number; samuel: boolean;
};
type SavedState = {
  preferences: Preferences; bookmarks: Entry[]; recent: Entry[];
  home?: Entry; startup?: Entry; samuelStartup?: Entry;
};
type EditName = { entry: Entry; surface: 'title' | 'list' | 'drawer'; draft: string };
type NameChange = { entry: Entry; name: string };
type Menu =
  | { type: 'browse' | 'new' | 'settings' | 'sort' | 'startup' }
  | { type: 'entry' | 'document'; entry: Entry }
  | { type: 'name'; entry: Entry }
  | { type: 'move'; entry: Entry; destination: Entry };

const initial: SavedState = {
  preferences: { sort: 'name', ascending: true, grid: false, hidden: false, reading: true, inscriptions: true, fontSize: 16, samuel: false },
  bookmarks: [], recent: [],
};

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

function inScope(entry: Entry, samuel: boolean) {
  return samuel ? isAppEntry(entry) : !isSandboxLocation(entry);
}

function noteTitle(entry: Entry) {
  return entry.name.replace(/\.md$/i, '');
}

export function FilesScreen() {
  const [local, setLocal] = useState<Entry>();
  const [device, setDevice] = useState<Entry>();
  const [initialized, setInitialized] = useState(false);
  const [atWelcome, setAtWelcome] = useState(true);
  const [editName, setEditName] = useState<EditName>();
  const activeName = useRef<EditName | undefined>(undefined);
  const documentSequence = useRef(0);
  const [folder, setFolder] = useState<Entry>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [documents, setDocuments] = useState<Partial<Record<Section, Document>>>({});
  const [section, setSection] = useState<Section>('Browse');
  const [saved, setSaved] = useState(initial);
  const [menu, setMenu] = useState<Menu>();
  const [name, setName] = useState('');
  const [moveFolders, setMoveFolders] = useState<Entry[]>([]);
  const [moveError, setMoveError] = useState('');
  const [clipboard, setClipboard] = useState<Entry>();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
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
  const startup = prefs.samuel ? saved.samuelStartup : saved.startup;

  useEffect(() => {
    let alive = true;
    setLoadError('');
    setInitialized(false);
    setLoading(true);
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
      setFolder(custom ?? root ?? undefined);
      setAtWelcome(!custom);
      setInitialized(true);
      setLoading(false);
    }
    start().catch(error => {
      if (alive) {
        setLoadError(String(error instanceof Error ? error.message : error));
        setLoading(false);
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
    }).catch(error => console.warn('Could not save file preferences', error));
  }, [initialized, saved]);

  useEffect(() => {
    if (!folder) return;
    let active = true;
    const controller = new AbortController();
    const term = query.trim();
    setLoading(true);
    setLoadError('');
    if (term) setResults([]);
    else setEntries([]);
    const pending = term ? searchEntries(folder, term, controller.signal) : listEntries(folder);
    pending.then(items => {
      if (!active) return;
      if (term) setResults(items);
      else setEntries(items);
    }).catch(error => {
      if (active) setLoadError(error instanceof Error ? error.message : String(error));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [folder, query, revision]);

  const destination = menu?.type === 'move' ? menu.destination : undefined;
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

  function goTo(target: Entry, keepDrawer = false) {
    finishInlineName();
    setFolder(target);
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

  function goWelcome() {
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

  function openCollection(section: 'Places' | 'Recent') {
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
      setDocuments({});
      setClipboard(undefined);
      setPreference({ samuel });
      if (samuel) setLocal(root ?? undefined);
      else setDevice(root ?? undefined);
      if (target) goTo(target);
      else {
        setFolder(root ?? undefined);
        goWelcome();
      }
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

  function confirmDiscard(found: Document, then: () => void) {
    if (found.draft === found.original) { then(); return; }
    Alert.alert('Discard unsaved changes?', found.entry.name, [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: then },
    ]);
  }

  async function loadDocument(input: Entry, mode: Document['mode'], tab = section) {
    const entry = await resolveEntry(input);
    const editable = isText(entry);
    const original = editable ? await readText(entry) : '';
    const mediaUri = editable ? undefined : await uriForSharing(entry);
    const instance = ++documentSequence.current;
    setDocuments(previous => ({
      ...previous, [tab]: { entry, original, draft: original, mode: editable ? mode : 'read', mediaUri, instance },
    }));
    setSaved(previous => ({ ...previous, recent: addLocation(previous.recent, entry, 30) }));
    if (tab === 'Browse') setAtWelcome(false);
    leaveSearch();
    setDrawer(false);
  }

  function openEntry(entry: Entry) {
    if (!inScope(entry, prefs.samuel)) return;
    if (entry.folder) {
      void run(async () => goTo(await resolveEntry(entry)));
      return;
    }
    if (tabDocument?.entry.id === entry.id) {
      if (section === 'Browse') setAtWelcome(false);
      updateDocument({ parked: false });
      setDrawer(false);
      leaveSearch();
      return;
    }
    const open = () => void run(() => loadDocument(entry, prefs.reading ? 'read' : 'source'));
    if (tabDocument) confirmDiscard(tabDocument, open);
    else open();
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

  async function remap(before: Entry, after?: Entry) {
    const link = async (item?: Entry) => {
      if (!item || !isWithin(item, before)) return item;
      return after ? remapEntry(item, before, after).catch(() => undefined) : undefined;
    };
    const [bookmarks, recent, current, copied, startup, samuelStartup, ...updatedDocs] = await Promise.all([
      Promise.all(saved.bookmarks.map(link)), Promise.all(saved.recent.map(link)),
      link(folder), link(clipboard), link(saved.startup), link(saved.samuelStartup),
      ...tabs.map(async ({ label }) => {
        const doc = documents[label];
        if (!doc) return undefined;
        const entry = await link(doc.entry);
        const mediaUri = entry && doc.mediaUri && entry.id !== doc.entry.id
          ? await uriForSharing(entry).catch(() => doc.mediaUri)
          : doc.mediaUri;
        return { instance: doc.instance, entry, mediaUri };
      }),
    ]);
    setSaved(state => ({
      ...state, bookmarks: bookmarks.filter(item => item !== undefined), recent: recent.filter(item => item !== undefined),
      startup, samuelStartup,
    }));
    if (folder && isWithin(folder, before)) {
      setFolder(latest => latest?.id === folder.id ? current ?? before.parent ?? home : latest);
    }
    setClipboard(copied);
    setDocuments(latest => {
      const next = { ...latest };
      tabs.forEach(({ label }, index) => {
        const current = latest[label];
        const remapped = updatedDocs[index];
        if (current && remapped && current.instance === remapped.instance) {
          next[label] = remapped.entry ? { ...current, entry: remapped.entry, mediaUri: remapped.mediaUri } : undefined;
        }
      });
      return next;
    });
  }

  function remove(entry: Entry) {
    closeMenuThen(() => Alert.alert('Delete ' + entry.name + '?', entry.folder ? 'This also deletes its contents.' : undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void run(async () => {
        await deleteEntry(entry);
        await remap(entry);
        refresh();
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
      if (!target || !inScope(target, prefs.samuel)) return;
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

  function chooseMove(entry: Entry) {
    if (entry.parent) setMenu({ type: 'move', entry, destination: entry.parent });
  }

  function rowMenu(entry: Entry) { setMenu({ type: 'entry', entry }); }

  const root = folder ? entryRoot(folder) : home;
  const breadcrumb: Entry[] = [];
  for (let parent = folder; parent; parent = parent.parent ?? undefined) breadcrumb.unshift(parent);
  const places = saved.bookmarks.filter(entry => inScope(entry, prefs.samuel));
  const filtered = (query.trim() ? results : entries).filter(entry => visible(entry, prefs.hidden));
  const contents = section === 'Places' ? places : section === 'Recent'
    ? saved.recent.filter(entry => inScope(entry, prefs.samuel))
    : sortEntries(filtered, prefs.sort, prefs.ascending);
  const onWelcome = atWelcome && section === 'Browse' && !searching;
  const showList = !document || searching;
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

  if (!initialized) {
    return <View style={[screen.boot, { paddingTop: insets.top }]}>
      {loading ? <ActivityIndicator color={colors.lavender} /> : <>
        <Text style={styles.message}>{loadError || 'Could not open storage.'}</Text>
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
      onDraft={draft => updateDocument({ draft })} onSave={saveDocument}
      onPreview={() => void run(() => previewEntry(document.entry))} />
  );
  return (
    <KeyboardAvoidingView style={[screen.safe, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={screen.frame}>
        <Animated.View style={[screen.main, contentStyle]} accessibilityElementsHidden={drawer}
          importantForAccessibility={drawer ? 'no-hide-descendants' : 'auto'}>
          <View style={screen.header}>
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
                <Text numberOfLines={1} style={[screen.title, { flex: 0, color: namelessRed }]}>{title}</Text>
              </Pressable>
            ) : <Text accessibilityRole="header" numberOfLines={1} style={screen.title}>{title}</Text>}
            {searching ? <IconButton icon={X} label="Close search" onPress={leaveSearch} /> :
              <>
                <IconButton icon={House} label="Home directory" onPress={openHome} />
                {document && !document.mediaUri ?
                  <IconButton icon={document.mode === 'source' ? BookOpen : Code2}
                    label={document.mode === 'source' ? 'Reading view' : 'Source mode'}
                    onPress={() => updateDocument({ mode: document.mode === 'source' ? 'read' : 'source' })} /> :
                  !document && <IconButton icon={Search} label="Search files" onPress={openSearch} />}
                <IconButton icon={EllipsisVertical} label={document ? 'File menu' : 'Browse menu'}
                  onPress={() => setMenu(document ? { type: 'document', entry: document.entry } : { type: 'browse' })} />
              </>}
          </View>
          {onWelcome ? <Welcome artwork={prefs.inscriptions} samuel={prefs.samuel}
            onPlaces={() => openCollection('Places')} onHome={openHome} /> : showList ? (
            <>
              {section === 'Browse' && folder && (
                <>
                  {!searching && <View style={screen.path}>
                    {folder.parent && <IconButton icon={ChevronLeft} label="Parent folder" onPress={() => goTo(folder.parent!)} />}
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}
                      contentContainerStyle={screen.crumbs} keyboardShouldPersistTaps="handled">
                      {breadcrumb.map((entry, index) => (
                        <View key={entry.id} style={screen.crumbGroup}>
                          {index > 0 && <ChevronRight color={colors.muted} size={13} />}
                          <Pressable accessibilityRole="button" style={[screen.crumb, entry.id === folder.id && screen.currentCrumb]}
                            onPress={() => goTo(entry)}>
                            <Text numberOfLines={1} style={screen.crumbText}>{entry.name}</Text>
                          </Pressable>
                        </View>
                      ))}
                    </ScrollView>
                  </View>}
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
                </>
              )}
              <View style={screen.list}>
                <FileList entries={contents} list={section} loading={section === 'Browse' && loading} grid={section === 'Browse' && prefs.grid}
                  empty={section === 'Places' ? 'Bookmarked folders appear here.' :
                    section === 'Recent' ? 'Files you open appear here.' : query.trim() ? 'No matching files.' : 'This folder is empty.'}
                  search={!!query.trim()} error={section === 'Browse' ? loadError : undefined}
                  rename={editName?.surface === 'list' && editName.entry.parent?.id === folder?.id &&
                    section === 'Browse' && !searching ? inlineRename : undefined}
                  onPress={openEntry} onMore={rowMenu} onRefresh={refresh} />
                {section === 'Places' && !prefs.samuel && <View style={screen.placesActions}>
                  <RowAction icon={FolderOpen} label="Add a device folder" onPress={attachFolder} />
                </View>}
              </View>
            </>
          ) : document.slide ? (
            <CreatedDocumentEntrance key={document.instance}>{editor}</CreatedDocumentEntrance>
          ) : <View key={document.instance} style={screen.list}>{editor}</View>}
          <View style={screen.tabs}>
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
          </View>
        </Animated.View>
        {root && <Animated.View pointerEvents={drawer ? 'auto' : 'none'}
          accessibilityElementsHidden={!drawer} importantForAccessibility={drawer ? 'auto' : 'no-hide-descendants'}
          style={[screen.drawer, { width: drawerWidth }, drawerStyle]}>
          <FileDrawer key={root.id} root={root} selected={document?.entry} revision={revision}
            sort={prefs.sort} ascending={prefs.ascending} showHidden={prefs.hidden}
            rename={editName?.surface === 'drawer' ? inlineRename : undefined}
            onOpenFile={openEntry}
            onNewFile={target => makeNew('file', 'drawer', target)}
            onNewFolder={target => makeNew('folder', 'drawer', target)}
            onSettings={() => setMenu({ type: 'settings' })} onSort={() => setMenu({ type: 'sort' })}
            onClose={closeDrawer} />
        </Animated.View>}
        {drawer && <Pressable accessibilityRole="button" accessibilityLabel="Dismiss file drawer" onPress={closeDrawer}
          style={[screen.scrim, { left: drawerWidth }]} />}
      </View>
      <Sheet open={!!menu} title={
        menu?.type === 'entry' || menu?.type === 'document' ? menu.entry.name :
          menu?.type === 'settings' ? 'Settings' : menu?.type === 'sort' ? 'Sort files' :
            menu?.type === 'startup' ? 'Startup folder' :
            menu?.type === 'name' ? 'Rename' :
              menu?.type === 'move' ? 'Move to folder' : menu?.type === 'new' ? 'New' : 'Browse'
      } onClose={() => setMenu(undefined)} onAfterClose={finishMenuDismissal}
        tall={menu?.type === 'settings' || menu?.type === 'move'}>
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
          {!prefs.samuel && <RowAction icon={FolderOpen} label="Add a device folder" onPress={attachFolder} />}
          {folder && !onWelcome && <>
            <RowAction icon={Bookmark} label={saved.bookmarks.some(item => item.id === folder.id) ? 'Remove folder bookmark' : 'Bookmark this folder'}
              onPress={() => toggleBookmark(folder)} />
            <RowAction icon={House} label={startup?.id === folder.id ? 'Use welcome at startup' : 'Open this folder at startup'}
              onPress={() => setStartup(startup?.id === folder.id ? undefined : folder)} />
            {clipboard && <RowAction icon={ClipboardPaste} label={'Paste ' + clipboard.name} onPress={() => {
              setMenu(undefined);
              void run(async () => { await copyEntry(clipboard, folder); refresh(); });
            }} />}
            <RowAction icon={RefreshCw} label="Refresh" onPress={() => { refresh(); setMenu(undefined); }} />
          </>}
          <RowAction icon={Upload} label="Import files" detail={folder?.name} onPress={importIntoFolder} />
          {!onWelcome && <RowAction icon={House} label="Welcome screen" onPress={() => { setMenu(undefined); goWelcome(); }} />}
          <RowAction icon={Settings} label="Settings" onPress={() => setMenu({ type: 'settings' })} />
        </View>}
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
          <RowAction icon={House} label="Startup folder" detail={startup?.name ?? 'Welcome screen'}
            onPress={() => setMenu({ type: 'startup' })} />
          <RowAction icon={Picture} label="Wadi el-Hol artwork" detail={prefs.inscriptions ? 'Shown on the home screen' : 'Hidden'}
            onPress={() => setPreference({ inscriptions: !prefs.inscriptions })} />
          <RowAction icon={prefs.grid ? Grid2X2 : List} label="Default layout" detail={prefs.grid ? 'Grid' : 'List'}
            onPress={() => setPreference({ grid: !prefs.grid })} />
          <RowAction icon={Eye} label="Hidden files" detail={prefs.hidden ? 'Shown' : 'Hidden'}
            onPress={() => setPreference({ hidden: !prefs.hidden })} />
          <RowAction icon={BookOpen} label="Open text files in" detail={prefs.reading ? 'Reading view' : 'Source mode'}
            onPress={() => setPreference({ reading: !prefs.reading })} />
          <RowAction icon={Type} label="Editor text size" detail={prefs.fontSize + ' pt'}
            onPress={() => setPreference({ fontSize: prefs.fontSize >= 22 ? 14 : prefs.fontSize + 2 })} />
        </View>}
        {menu?.type === 'startup' && <View style={styles.group}>
          <RowAction icon={House} label="Welcome screen" detail={!startup ? 'Selected' : undefined}
            onPress={() => setStartup()} />
          {[folder, home, ...places].filter((entry, index, all): entry is Entry =>
            !!entry?.folder && all.findIndex(other => other?.id === entry.id) === index)
            .map(entry => <RowAction key={entry.id} icon={Folder} label={entry.name}
              detail={startup?.id === entry.id ? 'Selected' : undefined}
              onPress={() => setStartup(entry)} />)}
        </View>}
        {menu?.type === 'name' && (
          <View style={screen.form}>
            <Text style={styles.label}>Name</Text>
            <TextInput accessibilityLabel="Name" value={name} onChangeText={setName}
              autoCapitalize="none" autoCorrect={false} placeholder="Name"
              placeholderTextColor={colors.muted} style={screen.nameInput} onSubmitEditing={submitName} />
            <Pressable disabled={!name.trim() || busy} accessibilityRole="button" onPress={submitName}
              style={[styles.button, (!name.trim() || busy) && { opacity: 0.4 }]}>
              <Text style={styles.buttonText}>Rename</Text>
            </Pressable>
          </View>
        )}
        {(menu?.type === 'document' || menu?.type === 'entry') && (() => {
          const { entry } = menu;
          const bookmarked = saved.bookmarks.some(item => item.id === entry.id);
          return <>
            {menu.type === 'document' && document && <View style={styles.group}>
              <RowAction icon={X} label="Close file" onPress={() => closeMenuThen(closeDocument)} />
              {!document.mediaUri && <>
                <RowAction icon={BookOpen} label="Reading view" onPress={() => { updateDocument({ mode: 'read' }); setMenu(undefined); }} />
                <RowAction icon={Code2} label="Source mode" onPress={() => { updateDocument({ mode: 'source' }); setMenu(undefined); }} />
              </>}
              <RowAction icon={Pin} label={document.pinned ? 'Unpin file' : 'Pin file'}
                onPress={() => { updateDocument({ pinned: !document.pinned }); setMenu(undefined); }} />
            </View>}
            <View style={styles.group}>
              <RowAction icon={Bookmark} label={bookmarked ? 'Remove bookmark' : 'Bookmark'} onPress={() => toggleBookmark(entry)} />
              {entry.folder && <RowAction icon={House} label="Open this folder at startup" onPress={() => setStartup(entry)} />}
              {entry.parent && <>
                <RowAction icon={Pencil} label="Rename" onPress={() => promptRename(entry)} />
                <RowAction icon={FolderInput} label="Move to folder" onPress={() => chooseMove(entry)} />
                <RowAction icon={Copy} label="Copy" onPress={() => { setClipboard(entry); setMenu(undefined); }} />
              </>}
              {!entry.folder && <RowAction icon={Share2} label="Share file" onPress={() =>
                closeMenuThen(() => void run(async () => {
                  await shareAsync(await uriForSharing(entry), { mimeType: entry.mime });
                }))} />}
              {entry.parent && <RowAction icon={Trash2} label="Delete" danger onPress={() => remove(entry)} />}
            </View>
          </>;
        })()}
        {menu?.type === 'move' && <>
          <Text style={styles.message}>{menu.destination.name}</Text>
          <View style={styles.group}>
            <RowAction icon={FolderInput} label="Move here" onPress={() => {
              const { entry, destination: to } = menu;
              void run(async () => {
                await remap(entry, await moveEntry(entry, to));
                setMenu(undefined);
                refresh();
              });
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
            {moveFolders.filter(item => !isWithin(item, menu.entry)).map(item =>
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
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, gap: 12 },
  header: {
    flexDirection: 'row', alignItems: 'center', minHeight: 73, paddingHorizontal: 12,
    gap: 3, backgroundColor: colors.rail,
  },
  title: { color: colors.text, flex: 1, fontWeight: '700', fontSize: 26, marginLeft: 4 },
  titleButton: { flex: 1, minHeight: 48, justifyContent: 'center' },
  titleField: { flex: 1, fontWeight: '700', fontSize: 24, marginLeft: 2 },
  search: {
    flex: 1, minHeight: 44, borderRadius: 10, paddingHorizontal: 11,
    fontSize: 17, color: colors.text, backgroundColor: colors.panel,
  },
  path: { minHeight: 52, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.rail, paddingHorizontal: 15 },
  crumbs: { gap: 6, alignItems: 'center', paddingBottom: 6 },
  crumbGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  crumb: { minHeight: 40, justifyContent: 'center', borderRadius: 10, paddingHorizontal: 12, maxWidth: 220 },
  currentCrumb: { backgroundColor: colors.selected },
  crumbText: { fontSize: 14, color: colors.lavender },
  listHeader: {
    flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 20, paddingRight: 13,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, gap: 7,
  },
  sort: { minHeight: 44, paddingHorizontal: 8, gap: 6, flexDirection: 'row', alignItems: 'center' },
  sortText: { color: colors.lavender, fontSize: 14 },
  list: { flex: 1 },
  placesActions: { paddingHorizontal: 12 },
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
