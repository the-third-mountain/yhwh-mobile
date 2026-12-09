import { Image } from 'expo-image';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

export function Welcome({ artwork, samuel, onPlaces, onHome }: {
  artwork: boolean;
  samuel: boolean;
  onPlaces: () => void;
  onHome: () => void;
}) {
  return (
    <View style={welcome.surface}>
      {artwork && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="wadi-wash" cx="92%" cy="94%" rx="93%" ry="90%">
                <Stop offset="0%" stopColor="#a6764a" stopOpacity={0.22} />
                <Stop offset="100%" stopColor="#a6764a" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width="100%" height="100%" fill="url(#wadi-wash)" />
          </Svg>
          <Image source={require('../assets/wadi-el-hol.png')} style={welcome.art} contentFit="contain"
            contentPosition="bottom right" />
        </View>
      )}
      <ScrollView contentContainerStyle={welcome.content} showsVerticalScrollIndicator={false}>
        <View style={welcome.marks} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Image source={require('../assets/welcome-ld.png')} style={welcome.ld} contentFit="contain" />
          <Image source={require('../assets/welcome-yhwh.png')} style={welcome.yhwh} contentFit="contain" />
          <Image source={require('../assets/welcome-shan-san.png')} style={welcome.shan} contentFit="contain" />
        </View>
        <Text accessibilityRole="header" style={welcome.title}>Welcome to We.</Text>
        <Text style={welcome.question}>Where are you?</Text>
        <View style={welcome.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel="cd, bookmarked folders" onPress={onPlaces}
            style={({ pressed }) => [welcome.action, pressed && welcome.pressed]}>
            <Text style={welcome.actionText}>cd</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={samuel ? '~, Samuel Mode folder' : '~, device home'}
            onPress={onHome} style={({ pressed }) => [welcome.action, pressed && welcome.pressed]}>
            <Text style={welcome.actionText}>~</Text>
          </Pressable>
        </View>
        <Text style={welcome.greeting}>Ah! There you are.</Text>
        <Text style={welcome.greeting}>Hey Abe, can I stay with you for a bit?</Text>
      </ScrollView>
    </View>
  );
}

const welcome = StyleSheet.create({
  surface: { flex: 1, backgroundColor: '#2e373e', overflow: 'hidden' },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 24, paddingTop: 30, paddingBottom: 35 },
  art: { position: 'absolute', width: '88%', maxWidth: 600, height: '38%', right: 13, bottom: 13, opacity: 0.31 },
  marks: { flexDirection: 'row', alignItems: 'center', columnGap: 25, marginBottom: 20 },
  ld: { width: 40, height: 51 },
  yhwh: { width: 96, height: 36 },
  shan: { width: 61, height: 33 },
  title: { color: '#e1d5b9', fontSize: 33, fontWeight: '700', letterSpacing: -0.9 },
  question: { color: '#e1d5b9', fontSize: 18, fontWeight: '600', marginTop: 15 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 32, marginBottom: 31 },
  action: {
    minWidth: 64, minHeight: 49, alignItems: 'center', justifyContent: 'center',
    borderRadius: 7, borderWidth: 1, borderColor: '#5b665e', backgroundColor: '#3c4b42',
  },
  pressed: { backgroundColor: '#52665a' },
  actionText: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }), color: '#a5d0b7', fontSize: 22 },
  greeting: { color: '#bac3b9', fontSize: 16, lineHeight: 25, marginBottom: 20 },
});
