import type { Metadata } from "next";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { getChatChannels } from "@/lib/settings/chat-channels";
import { SettingsCard } from "../../../_components/settings-ui";
import { ChatButtonsForm } from "./chat-buttons-form";

export const metadata: Metadata = {
  title: "Chat Buttons — Caterly",
  robots: { index: false, follow: false },
};

export default async function ChatButtonsPage() {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ settings: ["view"] }, organizationId);
  const { channels } = await getChatChannels(organizationId);

  return (
    <SettingsCard title="Chat Buttons" description="The buttons your team and your customers tap to reach each other. They open the app on the phone; nothing is sent for you.">
      <ChatButtonsForm initial={channels} />
    </SettingsCard>
  );
}
