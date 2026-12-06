import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 C2: stops a run the Studio started (SIGTERM to its process group); 403 not_studio_run for a command-line run.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/runStop", { method: "POST", body: req.body });
});
