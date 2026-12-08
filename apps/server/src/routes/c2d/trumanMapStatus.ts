import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// Every 03 location of the project with its latest TrumanMap board (stale, edited cameras); read only.
export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  return u.c2d.forwardJson(res, "/api/c2d/trumanMapStatus", { query: { projectId } });
});
