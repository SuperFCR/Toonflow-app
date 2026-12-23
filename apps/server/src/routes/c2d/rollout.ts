import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7: one take per request, at most 2 per segment (D4; 400 blocked quota_exhausted when full). Paid: confirmSpend true
// and the estimateToken of an estimate with kind rollout and these fields as params.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  callId: z.string().min(1).max(128),
  promptOverride: z.string().max(20000).optional(),
  promptSlots: z.record(z.string(), z.string()).optional(),
  videoProvider: z.string().max(64).optional(),
  model: z.string().max(128).optional(),
  confirmWholeFilmSwitch: z.boolean().optional(),
  /** Why the take on hand is shot again; the sidecar records it before anything is paid. */
  reason: z.string().max(500).optional(),
  recompile: z.boolean().optional(),
  confirmSpend: z.boolean().optional(),
  estimateToken: z.string().max(256).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/rollout", { method: "POST", body: req.body });
});
