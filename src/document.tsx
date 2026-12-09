import { Image } from 'expo-image';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { ExternalLink, File, Pause, Play, Save } from 'lucide-react-native';
import MarkdownIt from 'markdown-it';
import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, ReduceMotion, SlideInRight } from 'react-native-reanimated';
import { isMarkdown, type Entry } from './files';
import { colors, RowAction, styles } from './ui';

export type Document = {
  entry: Entry;
  instance: number;
  mode: 'read' | 'source';
  original: string;
  draft: string;
  mediaUri?: string;
  pinned?: boolean;
  parked?: boolean;
  slide?: boolean;
};
const markdown = new MarkdownIt({ html: false, typographer: false });
type Token = ReturnType<typeof markdown.parse>[number];

const createdDocumentEntrance = SlideInRight.duration(160)
  .easing(Easing.bezier(0.23, 1, 0.32, 1)).reduceMotion(ReduceMotion.System);

export function CreatedDocumentEntrance({ children }: { children: ReactNode }) {
  return <Animated.View entering={createdDocumentEntrance} style={doc.editor}>{children}</Animated.View>;
}

function Inline({ tokens }: { tokens: Token[] }) {
  let bold = false;
  let italic = false;
  let link = false;
  return tokens.map((token, index) => {
    if (token.type.startsWith('strong_')) bold = token.type === 'strong_open';
    if (token.type.startsWith('em_')) italic = token.type === 'em_open';
    if (token.type.startsWith('link_')) link = token.type === 'link_open';
    if (token.type.endsWith('_open') || token.type.endsWith('_close')) return null;
    return <Text key={index} style={{
      fontWeight: bold ? '700' : '400', fontStyle: italic ? 'italic' : 'normal',
      color: token.type === 'code_inline' || link ? colors.lavender : undefined,
      fontFamily: token.type === 'code_inline' ? mono : undefined,
    }}>{token.type.endsWith('break') ? '\n' : token.content}</Text>;
  });
}

function ReadingView({ content, fontSize }: { content: string; fontSize: number }) {
  const nodes: ReactNode[] = [];
  const lists: { type: string; next: number }[] = [];
  let prefix = '';
  let heading = '';
  let quoteDepth = 0;
  markdown.parse(content, {}).forEach((token, index) => {
    switch (token.type) {
      case 'bullet_list_open':
      case 'ordered_list_open':
        lists.push({ type: token.type, next: Number(token.attrGet('start') ?? 1) });
        break;
      case 'bullet_list_close':
      case 'ordered_list_close':
        lists.pop();
        break;
      case 'list_item_open': {
        const list = lists.at(-1);
        prefix = list?.type === 'ordered_list_open' ? list.next++ + '. ' : '•  ';
        break;
      }
      case 'list_item_close':
        prefix = '';
        break;
      case 'blockquote_open':
        quoteDepth++;
        break;
      case 'blockquote_close':
        quoteDepth--;
        break;
      case 'heading_open':
        heading = token.tag;
        break;
      case 'heading_close':
        heading = '';
        break;
      case 'inline': {
        const size = heading === 'h1' ? fontSize + 13 : heading ? fontSize + 5 : fontSize;
        nodes.push(<Text key={index} selectable style={[
          doc.paragraph, { fontSize: size, lineHeight: Math.ceil(size * 1.5) },
          !!heading && doc.heading, quoteDepth > 0 && doc.quote,
          lists.length > 0 && { marginLeft: 16 * lists.length, marginBottom: 5 },
        ]}>{prefix}<Inline tokens={token.children ?? []} /></Text>);
        prefix = '';
        break;
      }
      case 'fence':
      case 'code_block':
        nodes.push(<Text key={index} selectable style={[doc.code, { fontSize: fontSize - 2 }]}>{token.content.trimEnd()}</Text>);
        break;
      case 'hr':
        nodes.push(<View key={index} style={doc.rule} />);
        break;
    }
  });
  return <>{nodes}</>;
}

function Video({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={doc.video} contentFit="contain" fullscreenOptions={{ enable: true }} />;
}

function Audio({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri);
  const { playing, currentTime, duration } = useAudioPlayerStatus(player);
  return (
    <View style={styles.group}>
      <RowAction icon={playing ? Pause : Play} label={playing ? 'Pause' : 'Play'}
        detail={Math.floor(currentTime) + ' / ' + Math.floor(duration) + ' seconds'}
        onPress={() => {
          if (playing) player.pause();
          else {
            if (duration > 0 && currentTime >= duration) void player.seekTo(0);
            player.play();
          }
        }} />
    </View>
  );
}

export function DocumentPane({ document, fontSize, saving, onDraft, onSave, onPreview }: {
  document: Document;
  fontSize: number;
  saving: boolean;
  onDraft: (value: string) => void;
  onSave: () => void;
  onPreview: () => void;
}) {
  const { entry, draft, original, mode, mediaUri } = document;
  const dirty = draft !== original;
  if (!mediaUri && mode === 'source') {
    return (
      <View style={doc.editor}>
        <TextInput accessibilityLabel="File contents" multiline value={draft}
          onChangeText={onDraft} autoCapitalize="none" autoCorrect={false} spellCheck={false}
          placeholder="Start writing…" placeholderTextColor={colors.muted}
          style={[doc.input, { fontSize, lineHeight: Math.ceil(fontSize * 1.55) }]} />
        <View style={doc.editorBar}>
          <Text style={styles.label}>{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !dirty || saving }}
            disabled={!dirty || saving} onPress={onSave}
            style={[doc.save, (!dirty || saving) && { opacity: 0.45 }]}>
            <Save size={17} color={colors.lavender} />
            <Text style={styles.buttonText}>Save</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={doc.read} keyboardShouldPersistTaps="handled">
      {mediaUri ? (
        <>
          {entry.mime.startsWith('image/') ? <Image source={mediaUri} contentFit="contain" style={doc.video} /> :
            entry.mime.startsWith('video/') ? <Video uri={mediaUri} /> :
            entry.mime.startsWith('audio/') ? <Audio uri={mediaUri} /> :
              <View style={doc.file}><File size={40} color={colors.gold} /><Text style={styles.label}>{entry.mime}</Text></View>}
          <View style={styles.group}><RowAction icon={ExternalLink} label="Open system preview" onPress={onPreview} /></View>
        </>
      ) : isMarkdown(entry) ?
        <ReadingView content={draft} fontSize={fontSize} /> :
        <Text selectable style={[doc.paragraph, { fontSize, lineHeight: Math.ceil(fontSize * 1.5) }]}>{draft || 'Empty file'}</Text>}
    </ScrollView>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
const doc = StyleSheet.create({
  editor: { flex: 1 },
  input: { flex: 1, padding: 20, paddingTop: 19, color: colors.text, fontFamily: mono, textAlignVertical: 'top' },
  editorBar: {
    minHeight: 58, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', borderTopWidth: 1, borderColor: colors.line,
  },
  save: {
    paddingHorizontal: 16, minHeight: 44, flexDirection: 'row', alignItems: 'center',
    gap: 8, backgroundColor: colors.selected, borderRadius: 12,
  },
  read: { padding: 23, paddingBottom: 55, maxWidth: 730, width: '100%', alignSelf: 'center' },
  paragraph: { color: colors.text, marginBottom: 16 },
  heading: { fontWeight: '700', color: colors.gold, marginBottom: 12 },
  quote: { borderLeftWidth: 2, borderColor: colors.lavender, paddingLeft: 13, color: colors.muted },
  code: {
    color: colors.text, backgroundColor: colors.rail, fontFamily: mono,
    padding: 16, borderRadius: 9, lineHeight: 22, marginBottom: 16,
  },
  rule: { height: 1, backgroundColor: colors.line, marginVertical: 16 },
  video: { width: '100%', minHeight: 250, aspectRatio: 1, backgroundColor: colors.rail, marginBottom: 15 },
  file: { alignItems: 'center', gap: 12, padding: 32 },
});
