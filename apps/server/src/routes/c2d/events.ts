import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.get("/", validateFields({
  projectId: z.string().max(128).optional(),
}, "query"), (req, res) => {
  u.mcpControl.getAppOrigin(req);
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  u.c2d.forwardEventStream(req, res, projectId);
});
