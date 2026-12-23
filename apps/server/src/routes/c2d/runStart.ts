import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 C2: 一键出片 (full) / 先出预演给我看 (previs) / 开始出片 after a previs (continue). The sidecar re-estimates and
// answers 409 estimate_changed when the confirmed token no longer matches, 400 confirm_required without confirmSpend.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  target: z.enum(["full", "previs", "continue"]),
  runMode: z.enum(["default", "auto", "ask"]).optional(),
  askPolicy: z.enum(["spend_and_repairs", "every_stage"]).optional(),
  onClarification: z.enum(["ask", "assume"]).optional(),
  approve: z.string().startsWith("appr_").optional(),
  choose: z.string().regex(/^appr_[^:]+:.+$/).optional(),
  grantExtraTake: z.string().min(1).optional(),
  directive: z.string().trim().min(1).optional(),
  approvalEstimateToken: z.string().startsWith("est_").optional(),
  fromStage: z.literal("upstream_01").optional(),
  confirmSpend: z.boolean().optional(),
  // This run stops before it would spend more than this; null takes the remembered limit away.
  maxBudgetUsd: z.number().positive().nullish(),
  estimateToken: z.string().max(256).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/runStart", { method: "POST", body: req.body });
});
