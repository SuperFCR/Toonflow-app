import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// Accept (or undo accepting) a 「等你决定」 item as it is; the sidecar rechecks that the item is still acceptable.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  key: z.string().min(1).max(512),
  fingerprint: z.string().max(64).optional(),
  action: z.enum(["accept", "undo"]),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/pendingDecision", { method: "POST", body: req.body });
});
