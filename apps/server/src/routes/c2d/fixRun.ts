import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const keyframe = z.object({ t: z.number(), position: vec3, target: vec3, fov: z.number(), roll: z.number() });

// Starts the confirmed fix (job stage_fix; the result carries revisionId). swap is free (impactToken only); every
// other impact that is not free needs confirmSpend true. A request with executionMode gets 400.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  shotId: z.string().min(1).max(128).optional(),
  callId: z.string().min(1).max(128).optional(),
  mode: z.enum(["camera", "replan", "reshoot", "swap", "reedit"]),
  impactToken: z.string().min(1).max(128),
  patchFileSha: z.string().max(128).optional(),
  takeId: z.string().max(256).optional(),
  category: z.enum(["camera", "people", "quality", "edit"]).optional(),
  source: z.enum(["fix_dialog", "cut_panel"]).optional(),
  keyframes: z.array(keyframe).max(60).optional(),
  interpolation: z.enum(["monotone_cubic", "linear"]).optional(),
  note: z.string().max(500).optional(),
  reason: z.string().max(2000).optional(),
  failureType: z.enum(["action", "character", "camera", "artifact", "other"]).optional(),
  confirmSpend: z.boolean().optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/fixRun", { method: "POST", body: req.body, timeoutMs: 120000 });
});
