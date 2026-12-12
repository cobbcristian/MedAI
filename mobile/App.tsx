import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { NavigationContainer, NavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { COLORS } from './src/config/env';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { AuthScreen } from './src/screens/AuthScreen';
import { OverviewScreen } from './src/screens/OverviewScreen';
import { HealthDashboardScreen } from './src/screens/HealthDashboardScreen';
import { LabsScreen } from './src/screens/LabsScreen';
import { ConnectAccountsScreen } from './src/screens/ConnectAccountsScreen';
import { WebPortalScreen } from './src/screens/WebPortalScreen';
import { AccountScreen } from './src/screens/AccountScreen';

const Tab = createBottomTabNavigator();

function RootNavigator() {
  const { isAuthenticated, loading } = useAuth();
  const navRef = useRef<NavigationContainerRef<any>>(null);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const screen = response.notification.request.content.data?.screen;
      if (isAuthenticated && screen === 'Labs' && navRef.current?.isReady()) {
        navRef.current.navigate('Labs');
      }
    });
    return () => sub.remove();
  }, [isAuthenticated]);

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <AuthScreen />;
  }

  return (
    <NavigationContainer ref={navRef}>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: COLORS.primary,
          tabBarInactiveTintColor: COLORS.muted,
          tabBarStyle: {
            backgroundColor: COLORS.card,
            borderTopColor: COLORS.border,
          },
          tabBarIcon: ({ color, size }) => {
            let iconName: keyof typeof Ionicons.glyphMap = 'heart-outline';
            if (route.name === 'Overview') iconName = 'heart-outline';
            if (route.name === 'Health') iconName = 'pulse-outline';
            if (route.name === 'Labs') iconName = 'flask-outline';
            if (route.name === 'Connect') iconName = 'link-outline';
            if (route.name === 'Portal') iconName = 'globe-outline';
            if (route.name === 'Account') iconName = 'person-outline';
            return <Ionicons name={iconName} size={size} color={color} />;
          },
        })}
      >
        <Tab.Screen name="Overview" component={OverviewScreen} options={{ title: 'Hub' }} />
        <Tab.Screen name="Health" component={HealthDashboardScreen} options={{ title: 'Health' }} />
        <Tab.Screen name="Labs" component={LabsScreen} options={{ title: 'Labs' }} />
        <Tab.Screen name="Connect" component={ConnectAccountsScreen} options={{ title: 'Connect' }} />
        <Tab.Screen name="Portal" component={WebPortalScreen} options={{ title: 'Portal' }} />
        <Tab.Screen name="Account" component={AccountScreen} options={{ title: 'Account' }} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="auto" />
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
  },
});
