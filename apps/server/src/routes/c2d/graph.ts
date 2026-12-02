import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.get("/", validateFields({
  projectId: z.string().max(128).optional(),
  sceneFilter: z.string().max(64).optional(),
  shotPage: z.string().max(16).optional(),
  shotPageSize: z.string().max(16).optional(),
  fallback: z.string().max(16).optional(),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  const sceneFilter = typeof req.query.sceneFilter === "string" ? req.query.sceneFilter : undefined;
  const shotPage = typeof req.query.shotPage === "string" ? req.query.shotPage : undefined;
  const shotPageSize = typeof req.query.shotPageSize === "string" ? req.query.shotPageSize : undefined;
  const fallback = typeof req.query.fallback === "string" ? req.query.fallback : undefined;
  return u.c2d.forwardJson(res, "/api/c2d/graph", {
    query: { projectId, sceneFilter, shotPage, shotPageSize, fallback },
  });
});
