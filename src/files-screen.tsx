import { shareAsync } from 'expo-sharing';
import {
  ArrowDown, ArrowUp, ArrowUpDown, BookOpen, Bookmark, ChevronLeft, ChevronRight, ClipboardPaste,
  Clock, Code2, Copy, EllipsisVertical, Eye, FilePenLine, Folder, FolderInput, FolderOpen,
  FolderPlus, Grid2X2, HardDrive, Image as Picture, List, PanelLeftOpen, Pencil, Pin, Plus,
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
import { DocumentPane, type Document } from './document';
import { FileDrawer } from './file-drawer';
import {
  appRoot, copyEntry, createFile, createFolder, deleteEntry, entryRoot, importFiles, isSessionFolder,
  isText, isWithin, listEntries, loadState, moveEntry, pickFolder, previewEntry, readText, remapEntry,
  renameEntry, resolveEntry, saveState, searchEntries, sortEntries, uriForSharing, writeText,
  type Entry, type Sort,
} from './files';
import { colors, IconButton, RowAction, Sheet, styles } from './ui';

type Section = 'Browse' | 'Places' | 'Recent';
type Preferences = {
  sort: Sort; ascending: boolean; grid: boolean; hidden: boolean;
  reading: boolean; inscriptions: boolean; fontSize: number;
};
type SavedState = { preferences: Preferences; bookmarks: Entry[]; recent: Entry[]; last?: Entry };
type Menu =
  | { type: 'browse' | 'new' | 'settings' | 'sort' }
  | { type: 'entry' | 'document'; entry: Entry }
  | { type: 'name'; action: 'file' | 'folder' | 'rename'; entry: Entry }
  | { type: 'move'; entry: Entry; destination: Entry };

const initial: SavedState = {
  preferences: { sort: 'name', ascending: true, grid: false, hidden: false, reading: true, inscriptions: true, fontSize: 16 },
  bookmarks: [], recent: [],
};

const tabs = [
  { label: 'Browse', icon: Folder },
  { label: 'Places', icon: Bookmark },
  { label: 'Recent', icon: Clock },
] as const;

const sorts = [
  { key: 'name', label: 'Name' }, { key: 'newest', label: 'Modified' }, { key: 'largest', label: 'Size' },
] as const;

const greetingFile = '# Hey Abe\n\nAh! There you are.\n\n> Hey Abe, can I stay with you for a bit?\n\n## YHWH Files\n\nBrowse folders, open a file to read it, or switch to source mode to edit. Use **Places** to bookmark a location and **New** to make a file or folder.\n';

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

export function FilesScreen() {
  const [local, setLocal] = useState<Entry>();
  const [folder, setFolder] = useState<Entry>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [openFolders, setOpenFolders] = useState<Entry[]>([]);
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
  const operation = useRef(false);
  const afterMenu = useRef<(() => void) | undefined>(undefined);
  const progress = useSharedValue(0);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(width - 55, 345);
  const tabDocument = documents[section];
  const document = tabDocument?.parked ? undefined : tabDocument;
  const prefs = saved.preferences;

  useEffect(() => {
    let alive = true;
    setLoadError('');
    setLoading(true);
    async function start() {
      const state = await loadState(initial);
      const root = await appRoot();
      const items = await listEntries(root);
      const persisted = { ...initial, ...state, preferences: { ...initial.preferences, ...state.preferences } };
      if (!persisted.last) {
        if (!items.some(item => item.name === 'Hey Abe.md')) await createFile(root, 'Hey Abe.md', greetingFile);
        if (!items.some(item => item.name === 'Notes')) await createFolder(root, 'Notes');
      }
      let last = root;
      if (persisted.last && !isSessionFolder(persisted.last)) {
        last = await resolveEntry(persisted.last).catch(() => root);
      }
      if (!alive) return;
      setSaved({ ...persisted, last });
      setLocal(root);
      setFolder(last.folder ? last : root);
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
    if (!local) return;
    void saveState({
      ...saved,
      bookmarks: saved.bookmarks.filter(entry => !isSessionFolder(entry)),
      recent: saved.recent.filter(entry => !isSessionFolder(entry)),
    }).catch(error => console.warn('Could not save file preferences', error));
  }, [local, saved]);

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

  function goTo(target: Entry) {
    setFolder(target);
    setSection('Browse');
    setDocuments(before => {
      const current = before.Browse;
      if (current && (current.pinned || current.draft !== current.original)) {
        return { ...before, Browse: { ...current, parked: true } };
      }
      return { ...before, Browse: undefined };
    });
    leaveSearch();
    setSaved(state => ({ ...state, last: isSessionFolder(target) ? local : target }));
  }

  function report(error: unknown) {
    Alert.alert('YHWH Files', error instanceof Error ? error.message : String(error));
  }

  async function run(work: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    try { await work(); }
    catch (error) { report(error); }
    finally { operation.current = false; setBusy(false); }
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
    setDocuments(previous => ({
      ...previous, [tab]: { entry, original, draft: original, mode: editable ? mode : 'read', mediaUri },
    }));
    setSaved(previous => ({ ...previous, recent: addLocation(previous.recent, entry, 30) }));
    leaveSearch();
    setDrawer(false);
  }

  function openEntry(entry: Entry) {
    if (entry.folder) {
      void run(async () => goTo(await resolveEntry(entry)));
      return;
    }
    if (tabDocument?.entry.id === entry.id) {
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
    if (drawer) { setDrawer(false); return true; }
    if (searching) { leaveSearch(); return true; }
    if (document) { closeDocument(); return true; }
    if (section !== 'Browse') { setSection('Browse'); return true; }
    if (folder?.parent) { goTo(folder.parent); return true; }
    if (local && folder && local.id !== folder.id) { goTo(local); return true; }
    return false;
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => subscription.remove();
  });

  function prompt(action: 'file' | 'folder' | 'rename', entry?: Entry) {
    const target = action === 'rename' ? entry : folder ?? local;
    if (!target) return;
    setName(action === 'rename' ? target.name : '');
    setMenu({ type: 'name', action, entry: target });
  }

  function toggleBookmark(entry: Entry) {
    setSaved(state => ({
      ...state, bookmarks: state.bookmarks.some(item => item.id === entry.id) ?
        state.bookmarks.filter(item => item.id !== entry.id) : addLocation(state.bookmarks, entry),
    }));
    setMenu(undefined);
  }

  function attachFolder() {
    closeMenuThen(() => void run(async () => {
      const picked = await pickFolder();
      if (!picked) return;
      setOpenFolders(folders => addLocation(folders, picked));
      if (!isSessionFolder(picked)) {
        setSaved(state => ({ ...state, bookmarks: addLocation(state.bookmarks, picked) }));
      }
      goTo(picked);
    }));
  }

  async function remap(before: Entry, after?: Entry) {
    const link = async (item: Entry) => {
      if (!isWithin(item, before)) return item;
      return after ? remapEntry(item, before, after).catch(() => undefined) : undefined;
    };
    const [bookmarks, recent, current, copied, ...updatedDocs] = await Promise.all([
      Promise.all(saved.bookmarks.map(link)), Promise.all(saved.recent.map(link)),
      folder ? link(folder) : undefined, clipboard ? link(clipboard) : undefined,
      ...tabs.map(async ({ label }) => {
        const doc = documents[label];
        if (!doc) return undefined;
        const entry = await link(doc.entry);
        if (!entry) return undefined;
        if (entry.id === doc.entry.id) return doc;
        const mediaUri = doc.mediaUri ? await uriForSharing(entry).catch(() => doc.mediaUri) : undefined;
        return { ...doc, entry, mediaUri };
      }),
    ]);
    const nextFolder = current ?? before.parent ?? local;
    setSaved(state => ({
      ...state, bookmarks: bookmarks.filter(Boolean) as Entry[], recent: recent.filter(Boolean) as Entry[],
      last: nextFolder && !isSessionFolder(nextFolder) ? nextFolder : local,
    }));
    setFolder(nextFolder);
    setClipboard(copied);
    setDocuments(Object.fromEntries(tabs.map(({ label }, i) => [label, updatedDocs[i]])));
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
    if (menu?.type !== 'name') return;
    const { action, entry } = menu;
    const value = name.trim();
    if (!value) return;
    const save = () => void run(async () => {
      if (action === 'file') {
        const created = await createFile(entry, value.includes('.') ? value : value + '.md');
        setMenu(undefined);
        setDrawer(false);
        refresh();
        await loadDocument(created, 'source');
      } else {
        if (action === 'folder') await createFolder(entry, value);
        else await remap(entry, await renameEntry(entry, value));
        setMenu(undefined);
        refresh();
      }
    });
    if (action === 'file' && tabDocument) confirmDiscard(tabDocument, save);
    else save();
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

  const root = folder ? entryRoot(folder) : local;
  const breadcrumb: Entry[] = [];
  for (let parent = folder; parent; parent = parent.parent ?? undefined) breadcrumb.unshift(parent);
  const places = [...(local ? [local] : []), ...openFolders, ...saved.bookmarks]
    .filter((entry, index, all) => all.findIndex(other => other.id === entry.id) === index);
  const filtered = (query.trim() ? results : entries).filter(entry => visible(entry, prefs.hidden));
  const contents = section === 'Places' ? places :
    section === 'Recent' ? saved.recent : sortEntries(filtered, prefs.sort, prefs.ascending);
  const title = document?.entry.name ?? (section === 'Browse' ? folder?.name || 'YHWH' : section);
  const sortLabel = sorts.find(sort => sort.key === prefs.sort)?.label;

  if (!local || !folder || !root) {
    return <View style={[screen.boot, { paddingTop: insets.top }]}>
      {loading ? <ActivityIndicator color={colors.lavender} /> : <>
        <Text style={styles.message}>{loadError || 'Could not open storage.'}</Text>
        <Pressable style={styles.button} accessibilityRole="button" onPress={() => setBoot(value => value + 1)}>
          <Text style={styles.buttonText}>Retry</Text>
        </Pressable>
      </>}
    </View>;
  }

  const showList = !document || searching;
  return (
    <KeyboardAvoidingView style={[screen.safe, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={screen.frame}>
        <Animated.View style={[screen.main, contentStyle]} accessibilityElementsHidden={drawer}
          importantForAccessibility={drawer ? 'no-hide-descendants' : 'auto'}>
          <View style={screen.header}>
            <IconButton icon={PanelLeftOpen} label="Open file drawer" onPress={() => {
              Keyboard.dismiss(); setDrawer(true);
            }} />
            {searching ? (
              <TextInput autoFocus accessibilityLabel="Search files" placeholder="Search this folder"
                placeholderTextColor={colors.muted} value={query} onChangeText={setQuery}
                autoCapitalize="none" autoCorrect={false} returnKeyType="search" style={screen.search} />
            ) : <Text accessibilityRole="header" numberOfLines={1} style={screen.title}>{title}</Text>}
            {searching ? <IconButton icon={X} label="Close search" onPress={leaveSearch} /> :
              <>
                {document && !document.mediaUri ?
                  <IconButton icon={document.mode === 'source' ? BookOpen : Code2}
                    label={document.mode === 'source' ? 'Reading view' : 'Source mode'}
                    onPress={() => updateDocument({ mode: document.mode === 'source' ? 'read' : 'source' })} /> :
                  !document && <IconButton icon={Search} label="Search files" onPress={() => { setSection('Browse'); setSearching(true); }} />}
                <IconButton icon={EllipsisVertical} label={document ? 'File menu' : 'Browse menu'}
                  onPress={() => setMenu(document ? { type: 'document', entry: document.entry } : { type: 'browse' })} />
              </>}
          </View>
          {showList ? (
            <>
              {section === 'Browse' && (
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
                  welcome={prefs.inscriptions && section === 'Browse' && folder.id === local.id && !searching}
                  empty={section === 'Recent' ? 'Files you open appear here.' : query.trim() ? 'No matching files.' : 'This folder is empty.'}
                  search={!!query.trim()} error={section === 'Browse' ? loadError : undefined}
                  onPress={openEntry} onMore={rowMenu} onRefresh={refresh} />
                {section === 'Places' && <View style={screen.placesActions}>
                  <RowAction icon={FolderOpen} label="Open a device folder" onPress={attachFolder} />
                </View>}
              </View>
            </>
          ) : (
            <DocumentPane key={document.entry.id} document={document} fontSize={prefs.fontSize} saving={busy}
              onDraft={draft => updateDocument({ draft })} onSave={saveDocument}
              onPreview={() => void run(() => previewEntry(document.entry))} />
          )}
          <View style={screen.tabs}>
            {tabs.map(({ label, icon: Icon }) => (
              <Pressable accessibilityRole="tab" accessibilityState={{ selected: section === label }} key={label}
                onPress={() => {
                  leaveSearch();
                  if (section === label && tabDocument?.parked) updateDocument({ parked: false });
                  else if (section === label && document && !document.pinned) closeDocument();
                  else setSection(label);
                }}
                style={[screen.tab, section === label && screen.activeTab]}>
                <Icon size={19} strokeWidth={1.65} color={section === label ? colors.lavender : colors.muted} />
                <Text style={[screen.tabLabel, section === label && { color: colors.lavender }]}>{label}</Text>
                {documents[label] && <View style={screen.tabDot} />}
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" onPress={() => setMenu({ type: 'new' })} style={screen.tab}>
              <Plus size={19} color={colors.gold} strokeWidth={1.8} />
              <Text style={[screen.tabLabel, { color: colors.gold }]}>New</Text>
            </Pressable>
          </View>
        </Animated.View>
        <Animated.View pointerEvents={drawer ? 'auto' : 'none'}
          accessibilityElementsHidden={!drawer} importantForAccessibility={drawer ? 'auto' : 'no-hide-descendants'}
          style={[screen.drawer, { width: drawerWidth }, drawerStyle]}>
          <FileDrawer key={root.id} root={root} selected={document?.entry} revision={revision}
            sort={prefs.sort} ascending={prefs.ascending} showHidden={prefs.hidden}
            onOpenFile={openEntry} onNewFile={() => prompt('file')} onNewFolder={() => prompt('folder')}
            onSettings={() => setMenu({ type: 'settings' })} onSort={() => setMenu({ type: 'sort' })}
            onClose={() => setDrawer(false)} />
        </Animated.View>
        {drawer && <Pressable accessibilityRole="button" accessibilityLabel="Dismiss file drawer" onPress={() => setDrawer(false)}
          style={[screen.scrim, { left: drawerWidth }]} />}
      </View>
      <Sheet open={!!menu} title={
        menu?.type === 'entry' || menu?.type === 'document' ? menu.entry.name :
          menu?.type === 'settings' ? 'Settings' : menu?.type === 'sort' ? 'Sort files' :
            menu?.type === 'name' ? ({ file: 'New file', folder: 'New folder', rename: 'Rename' }[menu.action]) :
              menu?.type === 'move' ? 'Move to folder' : menu?.type === 'new' ? 'New' : 'Browse'
      } onClose={() => setMenu(undefined)} onAfterClose={finishMenuDismissal}
        tall={menu?.type === 'settings' || menu?.type === 'move'}>
        {menu?.type === 'new' && <View style={styles.group}>
          <RowAction icon={FilePenLine} label="New file" onPress={() => prompt('file')} />
          <RowAction icon={FolderPlus} label="New folder" onPress={() => prompt('folder')} />
          <RowAction icon={Upload} label="Import files" detail={folder.name}
            onPress={() => closeMenuThen(() => void run(async () => { await importFiles(folder); refresh(); }))} />
        </View>}
        {menu?.type === 'browse' && <View style={styles.group}>
          {tabDocument?.parked && <RowAction icon={BookOpen} label={'Return to ' + tabDocument.entry.name} onPress={() => {
            updateDocument({ parked: false });
            setMenu(undefined);
          }} />}
          <RowAction icon={FolderOpen} label="Open a device folder" onPress={attachFolder} />
          <RowAction icon={Bookmark} label={saved.bookmarks.some(item => item.id === folder.id) ? 'Remove folder bookmark' : 'Bookmark this folder'}
            onPress={() => toggleBookmark(folder)} />
          {clipboard && <RowAction icon={ClipboardPaste} label={'Paste ' + clipboard.name} onPress={() => {
            setMenu(undefined);
            void run(async () => { await copyEntry(clipboard, folder); refresh(); });
          }} />}
          <RowAction icon={RefreshCw} label="Refresh" onPress={() => { refresh(); setMenu(undefined); }} />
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
          <RowAction icon={HardDrive} label="Open a device folder" onPress={attachFolder} />
        </View>}
        {menu?.type === 'name' && (
          <View style={screen.form}>
            <Text style={styles.label}>{menu.action === 'rename' ? 'Name' : menu.entry.name}</Text>
            <TextInput accessibilityLabel="Name" value={name} onChangeText={setName}
              autoCapitalize="none" autoCorrect={false} placeholder={menu.action === 'folder' ? 'Folder name' : 'File name'}
              placeholderTextColor={colors.muted} style={screen.nameInput} onSubmitEditing={submitName} />
            <Pressable disabled={!name.trim() || busy} accessibilityRole="button" onPress={submitName}
              style={[styles.button, (!name.trim() || busy) && { opacity: 0.4 }]}>
              <Text style={styles.buttonText}>{menu.action === 'rename' ? 'Rename' : 'Create'}</Text>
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
              {entry.parent && <>
                <RowAction icon={Pencil} label="Rename" onPress={() => prompt('rename', entry)} />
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
            {places.filter(item => item.folder && !item.parent && item.id !== entryRoot(menu.destination).id)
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
  tabDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.gold, position: 'absolute', top: 8, right: 13 },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, backgroundColor: '#0008' },
  form: { gap: 13, padding: 7 },
  nameInput: {
    minHeight: 50, backgroundColor: colors.rail, borderRadius: 10, paddingHorizontal: 13,
    borderWidth: 1, borderColor: colors.line, fontSize: 17, color: colors.text,
  },
});
