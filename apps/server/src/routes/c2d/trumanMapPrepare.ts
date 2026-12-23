import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// Opens the free TrumanMap board of one 03 location (the sidecar seeds a new version from 03 the first time, or when
// newGeneration is true), or an older version (generation); a first seed exports the whole location, hence the longer
// timeout.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  locationId: z.string().min(1).max(128),
  newGeneration: z.boolean().optional(),
  generation: z.number().int().positive().optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/trumanMapPrepare", { method: "POST", body: req.body, timeoutMs: 120000 });
});
