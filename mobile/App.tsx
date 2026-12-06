import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  SafeAreaView,
  StyleSheet,
  StatusBar as NativeStatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  WebView,
  type WebViewMessageEvent,
  type WebViewNavigation,
} from 'react-native-webview';

const DASHBOARD_URL_KEY = 'dashboard-url';
const WEBVIEW_BOOTSTRAP = `
  (function () {
    if (window.__tunisiaJobsBlobDownloadsInstalled) return;
    window.__tunisiaJobsBlobDownloadsInstalled = true;
    document.addEventListener('click', function (event) {
      var target = event.target;
      var link = target && target.closest ? target.closest('a') : null;
      if (!link || !link.href || !link.href.startsWith('blob:')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      fetch(link.href).then(function (response) { return response.blob(); })
        .then(function (blob) {
          var reader = new FileReader();
          reader.onloadend = function () {
            var base64 = String(reader.result).split(',')[1] || '';
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'blob-download',
              filename: link.download || 'export.csv',
              mimeType: blob.type || 'text/csv',
              base64: base64
            }));
          };
          reader.readAsDataURL(blob);
        });
    }, true);
  })();
  true;
`;

function normalizeDashboardUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return null;
    }
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function sameOrigin(candidate: string, base: string): boolean {
  try {
    return new URL(candidate).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

export default function App() {
  const webView = useRef<WebView<unknown>>(null);
  const [dashboardUrl, setDashboardUrl] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [settingsVisible, setSettingsVisible] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [inputError, setInputError] = useState('');
  const [canGoBack, setCanGoBack] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(DASHBOARD_URL_KEY)
      .then((savedUrl) => {
        if (savedUrl) {
          setDashboardUrl(savedUrl);
          setUrlInput(savedUrl);
          setSettingsVisible(false);
        }
      })
      .catch(() => setInputError('Could not load the saved server address.'))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (settingsVisible) {
          if (dashboardUrl) {
            setSettingsVisible(false);
            return true;
          }
          return false;
        }
        if (canGoBack) {
          webView.current?.goBack();
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  }, [canGoBack, dashboardUrl, settingsVisible]);

  const connect = async () => {
    const normalized = normalizeDashboardUrl(urlInput);
    if (!normalized) {
      setInputError('Enter a valid http:// or https:// dashboard address.');
      return;
    }

    try {
      await AsyncStorage.setItem(DASHBOARD_URL_KEY, normalized);
      setInputError('');
      setLoadError('');
      setDashboardUrl(normalized);
      setUrlInput(normalized);
      setSettingsVisible(false);
    } catch {
      setInputError('Could not save the server address on this device.');
    }
  };

  const handleMessage = async (event: WebViewMessageEvent) => {
    let message: {
      type?: string;
      filename?: string;
      mimeType?: string;
      base64?: string;
    };

    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }

    if (
      message.type !== 'blob-download' ||
      !message.filename ||
      !message.base64 ||
      !dashboardUrl ||
      !sameOrigin(event.nativeEvent.url, dashboardUrl)
    ) {
      return;
    }

    const filename =
      message.filename
        .split(/[\\/]/)
        .pop()
        ?.replace(/[^A-Za-z0-9._-]/g, '_') || 'export.csv';

    try {
      const fileUri = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(fileUri, message.base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          dialogTitle: 'Save Tunisia Jobs export',
          mimeType: message.mimeType || 'text/csv',
        });
      } else {
        setLoadError('Sharing is unavailable on this device; export was not saved.');
      }
    } catch {
      setLoadError('Could not save the export. Please try again.');
    }
  };

  const handleNavigation = (request: WebViewNavigation): boolean => {
    if (!dashboardUrl || request.url === 'about:blank') return true;
    if (sameOrigin(request.url, dashboardUrl)) return true;
    if (/^https?:\/\//i.test(request.url)) {
      void Linking.openURL(request.url).catch(() => {
        setLoadError('Could not open that link on this device.');
      });
    }
    return false;
  };

  if (!ready) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color="#3155A6" />
        <StatusBar style="dark" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Text style={styles.brand}>Tunisia Jobs</Text>
        {dashboardUrl && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => {
              setInputError('');
              setSettingsVisible(true);
            }}
            style={styles.serverButton}
          >
            <Text style={styles.serverButtonText}>Server</Text>
          </TouchableOpacity>
        )}
      </View>

      {settingsVisible || !dashboardUrl ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.settings}
        >
          <Text style={styles.title}>Connect to your PC</Text>
          <Text style={styles.description}>
            Connect both devices to Tailscale, then enter the dashboard address
            from the project README.
          </Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            onChangeText={setUrlInput}
            onSubmitEditing={() => void connect()}
            placeholder="http://100.x.y.z:3000"
            returnKeyType="go"
            style={styles.input}
            value={urlInput}
          />
          {inputError ? <Text style={styles.error}>{inputError}</Text> : null}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => void connect()}
            style={styles.connectButton}
          >
            <Text style={styles.connectButtonText}>Open dashboard</Text>
          </TouchableOpacity>
          {dashboardUrl && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setSettingsVisible(false)}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.webContainer}>
          <WebView<unknown>
            ref={webView}
            source={{ uri: dashboardUrl }}
            originWhitelist={['http://*', 'https://*']}
            javaScriptEnabled
            domStorageEnabled
            sharedCookiesEnabled
            injectedJavaScript={WEBVIEW_BOOTSTRAP}
            injectedJavaScriptBeforeContentLoaded={WEBVIEW_BOOTSTRAP}
            onMessage={handleMessage}
            onShouldStartLoadWithRequest={handleNavigation}
            onNavigationStateChange={(state) => setCanGoBack(state.canGoBack)}
            onLoadStart={() => {
              setLoading(true);
              setLoadError('');
            }}
            onLoadEnd={() => setLoading(false)}
            onError={(event) => {
              setLoading(false);
              setLoadError(
                `Could not reach ${event.nativeEvent.url}. Check Tailscale and make sure both PC servers are running.`,
              );
            }}
            style={styles.webView}
          />
          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#3155A6" />
            </View>
          )}
          {loadError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{loadError}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => webView.current?.reload()}
              >
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop:
      Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 0 : 0,
    backgroundColor: '#F6F7FB',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6F7FB',
  },
  header: {
    minHeight: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#DDE2EA',
  },
  brand: {
    color: '#172033',
    fontSize: 20,
    fontWeight: '700',
  },
  serverButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#EEF2FA',
  },
  serverButtonText: {
    color: '#3155A6',
    fontWeight: '600',
  },
  settings: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  title: {
    color: '#172033',
    fontSize: 26,
    fontWeight: '700',
  },
  description: {
    marginTop: 10,
    marginBottom: 16,
    color: '#475467',
    fontSize: 16,
    lineHeight: 23,
  },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#CBD2DF',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    color: '#172033',
    fontSize: 16,
  },
  error: {
    marginTop: 8,
    color: '#B42318',
  },
  connectButton: {
    minHeight: 48,
    marginTop: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#3155A6',
  },
  connectButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  cancelButton: {
    minHeight: 44,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    color: '#475467',
    fontWeight: '600',
  },
  webContainer: {
    flex: 1,
  },
  webView: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.68)',
  },
  errorBanner: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#FFF1F0',
  },
  errorBannerText: {
    color: '#7A271A',
  },
  retryText: {
    marginTop: 8,
    color: '#3155A6',
    fontWeight: '700',
  },
});
