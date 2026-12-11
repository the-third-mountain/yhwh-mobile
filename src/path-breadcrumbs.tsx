import { ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Entry } from './files';
import { colors, styles } from './ui';

const labelPadding = 4;
const labelMax = 170;
const separatorWidth = 10;
const overflowWidth = 26;

export function PathBreadcrumbs({ folder, onOpen, onShowAncestors }: {
  folder: Entry;
  onOpen: (entry: Entry) => void;
  onShowAncestors: (entries: Entry[]) => void;
}) {
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [measurement, setMeasurement] = useState<{ fontScale: number; widths: Map<string, number> }>();
  const path = useMemo(() => {
    const entries: Entry[] = [];
    for (let entry: Entry | null = folder; entry; entry = entry.parent) entries.push(entry);
    return entries.reverse();
  }, [folder]);
  const widths = measurement?.fontScale === fontScale ? measurement.widths : undefined;
  const labels = path.map(entry => Math.min(labelMax, widths?.get(entry.name) ?? entry.name.length * 8 * fontScale) + labelPadding * 2);
  const fullWidth = labels.reduce((sum, label) => sum + label, separatorWidth * (labels.length - 1));
  let first = 0;
  if (fullWidth > width) {
    first = path.length - 1;
    let used = labels[first] + overflowWidth + separatorWidth;
    while (first > 1 && used + labels[first - 1] + separatorWidth <= width) {
      first -= 1;
      used += labels[first] + separatorWidth;
    }
  }
  const unmeasured = [...new Set(path.map(entry => entry.name))].filter(name => !widths?.has(name));

  return (
    <View style={crumbs.row} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {unmeasured.length > 0 && <View pointerEvents="none" accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants" style={crumbs.measure}>
        {unmeasured.map(name => <Text key={name} numberOfLines={1} style={[crumbs.label, crumbs.measureLabel]}
          onLayout={event => {
            const { width } = event.nativeEvent.layout;
            setMeasurement(previous => ({
              fontScale, widths: new Map([...(previous?.fontScale === fontScale ? previous.widths : []), [name, width]]),
            }));
          }}>{name}</Text>)}
      </View>}
      {first > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Show parent folders"
        style={({ pressed }) => [crumbs.overflow, pressed && styles.highlight]}
        onPress={() => onShowAncestors(path.slice(0, first))}>
        <Text numberOfLines={1} style={crumbs.label}>…</Text>
      </Pressable>}
      {path.slice(first).map((entry, index) => {
        const current = entry === folder;
        return <View key={entry.id} style={[crumbs.part, current && crumbs.current]}>
          {(first > 0 || index > 0) && <ChevronRight size={separatorWidth} color={colors.muted} />}
          <Pressable accessibilityRole="link" accessibilityLabel={entry.name} accessibilityState={{ selected: current }}
            onPress={() => onOpen(entry)} style={({ pressed }) => [crumbs.link, pressed && styles.highlight]}>
            <Text numberOfLines={1} ellipsizeMode="head" style={[crumbs.label, current && crumbs.currentLabel]}>{entry.name}</Text>
          </Pressable>
        </View>;
      })}
    </View>
  );
}

const crumbs = StyleSheet.create({
  row: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  part: { flexDirection: 'row', alignItems: 'center' },
  current: { flexShrink: 1, minWidth: 0 },
  link: { paddingHorizontal: labelPadding, minHeight: 44, maxWidth: labelMax + labelPadding * 2,
    flexShrink: 1, minWidth: 0, borderRadius: 8, justifyContent: 'center' },
  overflow: { width: overflowWidth, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  label: { color: colors.lavender, fontSize: 14, fontWeight: '600' },
  currentLabel: { color: colors.text },
  measure: { position: 'absolute', width: labelMax, height: 1, opacity: 0, overflow: 'hidden' },
  measureLabel: { maxWidth: labelMax, alignSelf: 'flex-start' },
});
