import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 C1: read-only estimate (no provider, no LLM, no ledger write) with the estimateToken the paid endpoints check.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  kind: z.enum(["run", "rollout", "cardOp", "sceneReview", "saveScript"]),
  target: z.string().max(32).optional(),
  fromStage: z.string().max(32).optional(),
  params: z.record(z.string(), z.json()).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/estimate", { method: "POST", body: req.body, timeoutMs: 120000 });
});
