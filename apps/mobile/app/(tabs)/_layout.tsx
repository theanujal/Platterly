import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { Redirect, Tabs } from "expo-router";
import { useTranslations } from "use-intl";
import { Loading } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { usePush } from "@/lib/push";
import type { Inbox } from "@/lib/types";

/** The signed-in app. Anyone else goes back to the start screen (sign-in, or the no-access notice). */
export default function TabsLayout() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.tabs");
  const signedIn = state.status === "signedIn";
  const inbox = useQuery({ queryKey: ["notifications"], queryFn: () => api.get<Inbox>("/notifications"), enabled: signedIn });
  usePush();
  if (state.status === "loading") return <Loading />;
  if (!signedIn) return <Redirect href="/" />;
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: "#c2410c", headerTitleStyle: { color: "#0f172a" }, sceneStyle: { backgroundColor: "#fff8f2" } }}>
      <Tabs.Screen name="dashboard" options={{ title: t("dashboard"), tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color as string} size={size} /> }} />
      <Tabs.Screen
        name="orders"
        // Hidden for a role without orders:view (the kitchen role works from the Kitchen board instead).
        options={{ title: t("orders"), href: state.me.can.orders ? undefined : null, tabBarIcon: ({ color, size }) => <Ionicons name="receipt-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="kitchen"
        options={{ title: t("kitchen"), href: state.me.can.kitchen ? undefined : null, tabBarIcon: ({ color, size }) => <Ionicons name="restaurant-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="stock"
        // Stock alerts and purchasing: roles with inventory:view (owner, manager and the inventory team by default).
        options={{ title: t("stock"), href: state.me.can.stock ? undefined : null, tabBarIcon: ({ color, size }) => <Ionicons name="cube-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="notifications"
        options={{ title: t("notifications"), tabBarBadge: inbox.data?.unread || undefined, tabBarIcon: ({ color, size }) => <Ionicons name="notifications-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen name="account" options={{ title: t("account"), tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" color={color as string} size={size} /> }} />
    </Tabs>
  );
}
