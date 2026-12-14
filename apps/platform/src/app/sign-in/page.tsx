import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth/forms";
import { Branded } from "@/components/auth/branded";
import { requireHost } from "@/modules/auth/host";
import { signUpFirst } from "@/modules/auth/sign-up-origin";

export const metadata = { title: "Sign in" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireHost("auth");
  // A sign-up or paid-plan button sent a new person: show the sign-up page first (#178).
  const signUp = signUpFirst(await searchParams);
  if (signUp) redirect(signUp);
  return (
    <Branded searchParams={searchParams}>
      <Suspense>
        <SignInForm />
      </Suspense>
    </Branded>
  );
}
