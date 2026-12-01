import u from "@/utils";
import { Router } from "express";

const router = Router();

export default router.get("/", async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  return u.c2d.forwardJson(res, "/api/c2d/projects");
});
