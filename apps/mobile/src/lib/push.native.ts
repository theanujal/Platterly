import { useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { useAuth } from "./auth";
import { appPathFor } from "./push-path";

// Phones only: Metro picks this file on iOS and Android; push.ts is the web stand-in (expo-notifications' native calls don't exist on web).

// A push that arrives while the app is open still shows as a banner (the in-app lists refresh too, below).
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

/** The EAS project id the push token is issued for (set by `eas init` in app.json). Without it, push is off and nothing is registered. */
const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;

/**
 * Push for the signed-in app (mobile plan, decision 3): asks once for permission, registers this phone's Expo token with Caterly, refreshes the lists
 * when a push arrives, and opens the push's screen when it is tapped (also when the tap started the app).
 */
export function usePush() {
  const { state, api } = useAuth();
  const client = useQueryClient();
  const signedIn = state.status === "signedIn";
  const organizationId = signedIn ? state.me.organization.id : null;
  const last = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!organizationId || !Device.isDevice || !projectId) return;
    void (async () => {
      if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("default", { name: "Caterly", importance: AndroidImportance.HIGH });
      const asked = await Notifications.getPermissionsAsync();
      const permission = asked.granted ? asked : await Notifications.requestPermissionsAsync();
      if (!permission.granted) return;
      const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
      await api.post("/push-tokens", { token, platform: Platform.OS });
    })().catch(() => undefined); // no push is not an error the person can act on
  }, [api, organizationId]);

  useEffect(() => {
    if (!signedIn) return;
    const received = Notifications.addNotificationReceivedListener(() => {
      void client.invalidateQueries({ queryKey: ["notifications"] });
      void client.invalidateQueries({ queryKey: ["dashboard"] });
      void client.invalidateQueries({ queryKey: ["kitchen"] });
    });
    return () => received.remove();
  }, [client, signedIn]);

  const tapped = last?.notification.request.identifier;
  useEffect(() => {
    if (!signedIn || !last) return;
    router.push(appPathFor(last.notification.request.content.data?.url) as never);
    void Notifications.clearLastNotificationResponseAsync();
    // Each tap once: keyed by the notification's id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapped, signedIn]);
}
