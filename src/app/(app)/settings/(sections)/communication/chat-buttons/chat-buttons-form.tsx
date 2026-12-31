"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, MessageSquare, Phone } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ChatChannel } from "@platterly/contract/country";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import { CHAT_CHANNELS } from "@/lib/chat-links";
import { FormFooter, PanelHeader, SettingsPanel } from "../../../_components/settings-ui";
import { saveChatChannelsAction } from "../actions";

const CHANNEL: Record<ChatChannel, { icon: LucideIcon; label: string; description: string }> = {
  WHATSAPP: { icon: MessageCircle, label: "WhatsApp", description: "Opens a WhatsApp chat with the message filled in." },
  SMS: { icon: MessageSquare, label: "Text message", description: "Opens the phone's Messages app with the message filled in." },
  CALL: { icon: Phone, label: "Call", description: "Starts a phone call. Your contact card for customers always has it." },
};

/** Three switches, one Save (W8). Starts from the country's defaults until the kitchen saves its own choice. */
export function ChatButtonsForm({ initial }: { initial: ChatChannel[] }) {
  const router = useRouter();
  const [on, setOn] = useState<ChatChannel[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await saveChatChannelsAction(on);
      if (!result.ok) return setError(result.error);
      toast.success("Chat buttons saved.");
      router.refresh();
    });
  }

  return (
    <SettingsPanel>
      <PanelHeader icon={MessageCircle} title="Which buttons to show" description="Used on customers, quotations, abandoned orders, menu approvals, purchase orders and your storefront." />
      <ul className="flex flex-col divide-y divide-border" data-testid="chat-buttons">
        {CHAT_CHANNELS.map((channel) => {
          const { icon: Icon, label, description } = CHANNEL[channel];
          return (
            <li key={channel} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <Icon className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <Label htmlFor={`chat-${channel}`} className="text-sm font-medium">
                  {label}
                </Label>
                <p className="text-sm text-muted-foreground">{description}</p>
              </div>
              <Switch id={`chat-${channel}`} checked={on.includes(channel)} onCheckedChange={(next) => setOn((prev) => (next ? [...prev, channel] : prev.filter((c) => c !== channel)))} />
            </li>
          );
        })}
      </ul>
      {on.length === 0 && <p className="text-sm text-muted-foreground">With every button off, your pages show no chat buttons. Customers still see Call on your contact card.</p>}
      <FormFooter error={error} success={null}>
        <Button onClick={save} disabled={pending}>
          {pending ? "Saving…" : "Save Chat Buttons"}
        </Button>
      </FormFooter>
    </SettingsPanel>
  );
}
