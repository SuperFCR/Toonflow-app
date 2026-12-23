import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  clips: z.union([z.array(z.json()), z.record(z.string(), z.json())]).optional(),
  tracks: z.record(z.string(), z.json()).optional(),
  // Segments whose cut points go back to the automatic ones.
  restoreAuto: z.array(z.string().min(1).max(256)).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/editTimeline", { method: "POST", body: req.body });
});
