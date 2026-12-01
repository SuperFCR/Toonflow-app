import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128),
  cardId: z.string().min(1).max(128),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  const cardId = typeof req.query.cardId === "string" ? req.query.cardId : undefined;
  return u.c2d.forwardJson(res, "/api/c2d/cardHistory", { query: { projectId, cardId } });
});
