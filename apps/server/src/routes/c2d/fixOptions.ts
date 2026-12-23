import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 C4: read-only list of fixes for 「哪里不满意」 (recommended + more), each with its class and cost.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  callId: z.string().min(1).max(128),
  shotId: z.string().max(128).optional(),
  /** Not needed for a segment without a take. */
  category: z.enum(["camera", "people", "quality", "edit"]).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/fixOptions", { method: "POST", body: req.body, timeoutMs: 120000 });
});
