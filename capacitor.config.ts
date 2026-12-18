export interface CapacitorAppConfig {
  appId: string;
  appName: string;
  webDir: string;
  server: {
    androidScheme: string;
  };
  plugins: {
    LocalNotifications: {
      smallIcon: string;
      iconColor: string;
    };
    CapacitorHttp: {
      enabled: boolean;
    };
  };
}

const config: CapacitorAppConfig = {
  appId: 'com.lk.universityos',
  appName: 'LK University OS',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#1D4ED8',
    },
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
