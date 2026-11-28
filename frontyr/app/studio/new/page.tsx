import { Suspense } from "react";
import { NewProject } from "@/components/studio/new-project";
export const metadata = { title: "New project" };
export default function Page() {
  return (
    <Suspense>
      <NewProject />
    </Suspense>
  );
}
