import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 E3: read-only detection of fake data the deleted Offline Mode wrote (also in graph.project.offlineData).
export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  return u.c2d.forwardJson(res, "/api/c2d/offlineData", { query: { projectId: String(req.query.projectId) } });
});
