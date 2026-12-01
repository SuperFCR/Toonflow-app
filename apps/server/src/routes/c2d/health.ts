import u from "@/utils";
import { Router } from "express";

const router = Router();

export default router.get("/", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  return u.c2d.forwardJson(res, "/api/c2d/health");
});
