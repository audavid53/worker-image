import { errorResponse, HttpError, json, requireUser } from "@/lib/server/http";
import { listJobs } from "@/lib/server/jobs";
import { publicJob } from "@/lib/server/job-view";

// The render library: every video this user rendered for a project, newest first.
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const projectId = new URL(req.url).searchParams.get("projectId") ?? "";
    if (!/^[\w-]{1,64}$/.test(projectId)) throw new HttpError(400, "Invalid project id");
    const jobs = await listJobs(user.id, projectId);
    return json({ jobs: jobs.map(publicJob) }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
