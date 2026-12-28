import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.myexpenseview.app",
  appName: "MyExpenseView",
  webDir: "capacitor-web",
  server: {
    url: "https://myexpenseview.vercel.app",
    cleartext: false,
    allowNavigation: [
      "myexpenseview.vercel.app",
      "*.myexpenseview.vercel.app",
      "aypzhxvpxdnisadbeinw.supabase.co",
      "*.supabase.co",
    ],
    errorPath: "index.html",
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#EEF1FB",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      launchFadeOutDuration: 250,
      backgroundColor: "#132660",
      androidSplashResourceName: "splash",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      overlaysWebView: true,
      style: "LIGHT",
      backgroundColor: "#EEF1FB",
    },
    SystemBars: {
      insetsHandling: "css",
      initialViewportFitValueHint: "cover",
      style: "LIGHT",
    },
  },
};

export default config;
