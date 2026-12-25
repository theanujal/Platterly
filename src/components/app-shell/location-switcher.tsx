"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { MapPin } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { setActiveLocationAction } from "@/app/(app)/actions";

const ALL = "ALL";

/** Chunk 23 — the owner's location switcher, top right. Every list that knows about locations follows it. On a phone it is a pin button, orange while one location is picked. */
export function LocationSwitcher({ locations, activeId }: { locations: { id: string; name: string }[]; activeId: string | null }) {
  const router = useRouter();
  const t = useTranslations("shell.location");
  const [pending, startTransition] = useTransition();
  const activeName = locations.find((l) => l.id === activeId)?.name;
  return (
    <div className="flex items-center gap-1.5">
      <MapPin className="hidden size-4 text-muted-foreground sm:block" aria-hidden />
      <Select
        items={{ [ALL]: t("all"), ...Object.fromEntries(locations.map((l) => [l.id, l.name])) }}
        value={activeId ?? ALL}
        disabled={pending}
        onValueChange={(value) =>
          startTransition(async () => {
            await setActiveLocationAction(value === ALL ? null : value);
            router.refresh();
          })
        }
      >
        <SelectTrigger
          aria-label={`${t("label")}: ${activeName ?? t("all")}`}
          className={cn(
            "w-48 max-sm:w-9 max-sm:justify-center max-sm:p-0 max-sm:data-[size=default]:h-9 max-sm:*:data-[slot=select-value]:hidden max-sm:[&>svg:last-child]:hidden",
            activeName && "max-sm:border-primary/30 max-sm:bg-primary/10 max-sm:text-primary",
          )}
        >
          <MapPin className="sm:hidden" aria-hidden />
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" className="max-sm:w-56">
          <SelectItem value={ALL}>{t("all")}</SelectItem>
          {locations.map((location) => (
            <SelectItem key={location.id} value={location.id}>
              {location.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
