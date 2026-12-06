import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// generate_one / reroll_one are paid: the sidecar wants confirmSpend true and the estimateToken of an estimate with
// kind cardOp (409 estimate_changed when it moved). The other ops are free. A request with executionMode gets 400.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  cardId: z.string().min(1).max(128),
  op: z.enum(["generate_one", "reroll_one", "upload_override", "revert_version", "lock_card"]),
  promptPatch: z.string().max(10000).optional(),
  clearPromptOverride: z.boolean().optional(),
  summaryOverride: z.string().max(4000).optional(),
  versionId: z.string().max(64).optional(),
  locked: z.boolean().optional(),
  uploadBase64: z.string().max(40 * 1024 * 1024).optional(),
  uploadFilename: z.string().max(256).optional(),
  model: z.string().max(128).optional(),
  unlockEpisodeModel: z.boolean().optional(),
  confirmSpend: z.boolean().optional(),
  estimateToken: z.string().max(256).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/cardOp", { method: "POST", body: req.body, timeoutMs: 290000 });
});
