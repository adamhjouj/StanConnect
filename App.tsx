import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { isDemo, useStanConnect } from './src/useStanConnect';
import StanConnect from './src/web/StanConnect';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <StanConnectWebView />
    </SafeAreaProvider>
  );
}

function StanConnectWebView() {
  const { network, savedIds, ready, refreshing, error, refresh, saveProfile, toggleSaved, submitMeetup, updateMeetup } = useStanConnect();
  if (!ready && Platform.OS !== 'web') {
    return (
      <SafeAreaView style={[styles.root, styles.loading]}>
        <ActivityIndicator accessibilityLabel="Loading StanConnect" color="#5733AD" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StanConnect
        dom={Platform.OS === 'web' ? undefined : {
          style: styles.root,
          contentInsetAdjustmentBehavior: 'never',
          allowsLinkPreview: false,
          bounces: false,
        }}
        network={network}
        savedIds={savedIds}
        ready={ready}
        refreshing={refreshing}
        demo={isDemo}
        error={error}
        refresh={refresh}
        saveProfile={saveProfile}
        toggleSaved={toggleSaved}
        submitMeetup={submitMeetup}
        updateMeetup={updateMeetup}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FAF9F5' },
  loading: { alignItems: 'center', justifyContent: 'center' },
});
