import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { FilesScreen } from './src/files-screen';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <FilesScreen />
    </SafeAreaProvider>
  );
}
