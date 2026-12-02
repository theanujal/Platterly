import { useQuery } from "@tanstack/react-query";
import { Redirect, Stack } from "expo-router";
import { Text } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Card, Loading, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { TeamMember } from "@/lib/types";

/** The team, view only (web: Settings, Team Members tab, same checks and Privacy rules). Invites and role changes stay on the web. */
export default function TeamScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.team");
  const query = useQuery({ queryKey: ["team"], queryFn: () => api.get<{ members: TeamMember[] }>("/team"), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t("title"), headerBackTitle: "" }} />
      <QueryView query={query}>
        {({ members }) => (
          <>
            <Text style={styles.detail}>{t("onWeb")}</Text>
            {members.map((m) => (
              <Member key={m.id} member={m} />
            ))}
          </>
        )}
      </QueryView>
    </>
  );
}

function Member({ member }: { member: TeamMember }) {
  const t = useTranslations("mobile.team");
  const role = useTranslations("roles");
  const format = useFormatter();
  const joined = format.dateTime(new Date(member.joinedAt), { day: "numeric", month: "short", year: "numeric" });
  const tags = [role.has(member.role as never) ? role(member.role as never) : member.role, member.location === undefined ? null : (member.location ?? t("allLocations"))];
  return (
    <Card>
      <Text style={styles.cardTitle}>{[member.name, member.you ? `(${t("you")})` : null].filter(Boolean).join(" ")}</Text>
      {member.email ? <Text style={styles.detail}>{member.email}</Text> : null}
      <Text style={styles.strong}>{tags.filter(Boolean).join(" · ")}</Text>
      {member.disabled ? <Text style={styles.error}>{t("disabled")}</Text> : null}
      <Text style={styles.label}>{t("joined", { date: joined })}</Text>
    </Card>
  );
}
