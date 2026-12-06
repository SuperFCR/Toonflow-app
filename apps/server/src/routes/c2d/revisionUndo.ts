import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 C5: free, LLM-free undo of one revision (job revision_undo); 409 undo_conflict when a later change touched its files.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  revisionId: z.string().min(1).max(128),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/revisionUndo", { method: "POST", body: req.body });
});
