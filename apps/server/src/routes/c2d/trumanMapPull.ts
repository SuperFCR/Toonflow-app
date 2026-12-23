import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// What the latest TrumanMap board of one 03 location (or its version `generation`) would write back to 03, per shot
// (desk records, checks); read only and free. The desk checks of changed shots take about a second each.
export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128),
  locationId: z.string().min(1).max(128),
  generation: z.coerce.number().int().positive().optional(),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  const locationId = typeof req.query.locationId === "string" ? req.query.locationId : undefined;
  const generation = typeof req.query.generation === "string" ? req.query.generation : undefined;
  return u.c2d.forwardJson(res, "/api/c2d/trumanMapPull", { query: { projectId, locationId, generation }, timeoutMs: 120000 });
});
