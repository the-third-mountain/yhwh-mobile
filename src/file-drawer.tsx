import { ArrowUpDown, ChevronDown, ChevronRight, ChevronsUp, FilePenLine, FileText, Folder, FolderPlus, PanelLeftClose, Settings } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Entry, Sort } from './files';
import { listEntries, sortEntries } from './files';
import { colors, IconButton } from './ui';

type Branch = { children?: Entry[]; error?: boolean };
type TreeRow = { entry: Entry; depth: number };

export function FileDrawer({
  root, selected, revision, sort, ascending, showHidden, onOpenFile, onNewFile, onNewFolder, onSettings, onSort, onClose,
}: {
  root: Entry;
  selected?: Entry;
  revision: number;
  sort: Sort;
  ascending: boolean;
  showHidden: boolean;
  onOpenFile: (entry: Entry) => void;
  onNewFile: () => void;
  onNewFolder: () => void;
  onSettings: () => void;
  onSort: () => void;
  onClose: () => void;
}) {
  const [expanded, setExpanded] = useState(new Map<string, Entry>());
  const [branches, setBranches] = useState<Record<string, Branch>>({});
  useEffect(() => {
    let active = true;
    const folders = [root, ...expanded.values()];
    for (const folder of folders) {
      listEntries(folder).then(children => {
        if (active) setBranches(existing => ({ ...existing, [folder.id]: { children } }));
      }, () => {
        if (active) setBranches(existing => ({ ...existing, [folder.id]: { error: true } }));
      });
    }
    return () => { active = false; };
  }, [root, expanded, revision]);

  const rows: TreeRow[] = [];
  function append(folder: Entry, depth: number) {
    const children = branches[folder.id]?.children ?? [];
    for (const entry of sortEntries(children.filter(item => showHidden || !item.name.startsWith('.')), sort, ascending)) {
      rows.push({ entry, depth });
      if (entry.folder && expanded.has(entry.id)) append(entry, depth + 1);
    }
  }
  append(root, 0);

  return (
    <View style={drawer.panel}>
      <View style={drawer.header}>
        <View style={drawer.heading}>
          <Text style={drawer.title}>Files</Text>
          <Text numberOfLines={1} style={drawer.hint}>{root.name}</Text>
        </View>
        <IconButton icon={PanelLeftClose} label="Close file drawer" onPress={onClose} />
      </View>
      <FlatList data={rows} keyExtractor={({ entry }) => entry.id}
        contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 10 }}
        ListEmptyComponent={branches[root.id] ?
          <Text style={drawer.empty}>{branches[root.id].error ? 'Folder unavailable. Refresh from Browse.' : 'This folder is empty.'}</Text> :
          <ActivityIndicator color={colors.lavender} />}
        renderItem={({ item: { entry, depth } }) => {
          const isExpanded = expanded.has(entry.id);
          const Ch = isExpanded ? ChevronDown : ChevronRight;
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={entry.name}
              accessibilityState={entry.folder ? { expanded: isExpanded } : { selected: selected?.id === entry.id }}
              onPress={() => {
                if (!entry.folder) {
                  onOpenFile(entry);
                  return;
                }
                setExpanded(previous => {
                  const next = new Map(previous);
                  if (next.has(entry.id)) next.delete(entry.id);
                  else next.set(entry.id, entry);
                  return next;
                });
              }}
              style={({ pressed }) => [drawer.row, { paddingLeft: 8 + Math.min(depth, 9) * 12 },
                (pressed || selected?.id === entry.id) && { backgroundColor: colors.selected }]}>
              {entry.folder ? <Ch size={16} color={colors.muted} /> : <View style={{ width: 16 }} />}
              {entry.folder ? <Folder size={17} color={colors.gold} strokeWidth={1.55} /> :
                <FileText size={17} color={colors.lavender} strokeWidth={1.55} />}
              <Text numberOfLines={1} style={drawer.name}>{entry.name}</Text>
              {isExpanded && !branches[entry.id] && <ActivityIndicator size="small" color={colors.lavender} />}
              {isExpanded && branches[entry.id]?.error && <Text style={{ color: colors.danger }}>!</Text>}
            </Pressable>
          );
        }}
      />
      <View style={drawer.tools}>
        <IconButton icon={FilePenLine} label="New file" onPress={onNewFile} />
        <IconButton icon={FolderPlus} label="New folder" onPress={onNewFolder} />
        <IconButton icon={ArrowUpDown} label="Sort files" onPress={onSort} />
        <IconButton icon={ChevronsUp} label="Collapse folders" disabled={expanded.size === 0}
          onPress={() => setExpanded(new Map())} />
        <IconButton icon={Settings} label="Settings" onPress={onSettings} />
      </View>
    </View>
  );
}

const drawer = StyleSheet.create({
  panel: { flex: 1, backgroundColor: colors.rail, borderRightWidth: 1, borderColor: colors.line },
  header: {
    flexDirection: 'row', alignItems: 'center', minHeight: 73, paddingHorizontal: 15,
    paddingLeft: 22, borderBottomWidth: 1, borderColor: colors.line,
  },
  heading: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 23, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 13 },
  row: { gap: 7, minHeight: 46, borderRadius: 9, flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  name: { color: colors.text, fontSize: 15, flex: 1 },
  empty: { color: colors.muted, padding: 15 },
  tools: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    borderTopWidth: 1, borderColor: colors.line, paddingVertical: 9,
  },
});
