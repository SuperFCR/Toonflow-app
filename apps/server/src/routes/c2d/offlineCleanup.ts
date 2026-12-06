import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 E3: moves the old Offline Mode's fake data to a backup as one undoable revision (free, no model calls).
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/offlineCleanup", { method: "POST", body: req.body });
});
