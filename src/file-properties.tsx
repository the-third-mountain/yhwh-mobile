import { StyleSheet, Text, View } from 'react-native';
import type { Entry } from './files';
import { colors, styles } from './ui';

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const modifiedTime = new Intl.DateTimeFormat(undefined, {
  year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

function pathLabel(entry: Entry) {
  const components: string[] = [];
  for (let item: Entry | null = entry; item; item = item.parent) components.push(item.name);
  return components.reverse().join(' / ');
}

function sizeLabel(size: number) {
  const exact = `${number.format(size)} ${size === 1 ? 'byte' : 'bytes'}`;
  if (size < 1024) return exact;
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  const scale = Math.min(units.length - 1, Math.floor(Math.log(size) / Math.log(1024)));
  return `${number.format(size / 1024 ** scale)} ${units[scale]} (${exact})`;
}

export function FileProperties({ entry, itemCount }: { entry: Entry; itemCount?: number }) {
  const fields = [
    { label: 'Name', value: entry.name },
    { label: 'Location', value: pathLabel(entry) },
    { label: 'Type', value: entry.folder ? 'Folder' : entry.mime === 'application/octet-stream' ? 'File' : entry.mime },
  ];
  if (entry.folder && itemCount !== undefined) {
    fields.push({ label: 'Contents', value: `${number.format(itemCount)} ${itemCount === 1 ? 'item' : 'items'}` });
  }
  if (entry.size !== null && Number.isFinite(entry.size) && entry.size >= 0) {
    fields.push({ label: 'Size', value: sizeLabel(entry.size) });
  }
  if (entry.modified !== null && !Number.isNaN(new Date(entry.modified).getTime())) {
    fields.push({ label: 'Modified', value: modifiedTime.format(entry.modified) });
  }

  return (
    <View style={styles.group}>
      {fields.map(({ label, value }, index) => (
        <View key={label} style={[properties.row, index !== fields.length - 1 && properties.divider]}>
          <Text style={styles.label}>{label}</Text>
          <Text selectable style={properties.value}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

const properties = StyleSheet.create({
  row: { paddingVertical: 11, paddingHorizontal: 15, gap: 4 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  value: { color: colors.text, fontSize: 15, lineHeight: 21 },
});
