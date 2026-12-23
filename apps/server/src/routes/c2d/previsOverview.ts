import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// One 03 location with every shot's camera, for the 「3D 预演」 tab's scene overview. Read only and free.
export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128),
  locationId: z.string().min(1).max(256),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  const locationId = typeof req.query.locationId === "string" ? req.query.locationId : undefined;
  return u.c2d.forwardJson(res, "/api/c2d/previsOverview", { query: { projectId, locationId }, timeoutMs: 120000 });
});
