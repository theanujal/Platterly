import { DevicesView } from "@/components/account/views";
import { requireAccountSignIn } from "@/lib/account/guard";
import { getSessionRef } from "@/lib/session";
import { DEFAULT_TIME_ZONE, getProfile } from "@/modules/account/profile";
import { identityPool } from "@/modules/auth/identity-db";

export const metadata = { title: "Devices" };

export default async function Page() {
  await requireAccountSignIn("/devices");
  const ref = await getSessionRef();
  const profile = ref ? await getProfile(identityPool(), ref.sub).catch(() => null) : null;
  return <DevicesView timeZone={profile?.timeZone ?? DEFAULT_TIME_ZONE} />;
}
