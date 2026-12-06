import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// Exports the film from the current takes and cut points (free, no LLM). With `revision` (the cut panel's edit of
// one segment) the sidecar keeps a revision record that can be compared and undone (D7 C5).
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  revision: z.object({
    category: z.literal("edit"),
    callId: z.string().max(128).optional(),
    source: z.literal("cut_panel"),
  }).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/reassemble", { method: "POST", body: req.body });
});
