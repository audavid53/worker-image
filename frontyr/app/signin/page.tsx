import { Suspense } from "react";
import { SignInScreen } from "@/components/auth/sign-in-screen";

export const metadata = { title: "Sign in" };

export default function Page() {
  return (
    <Suspense>
      <SignInScreen />
    </Suspense>
  );
}
