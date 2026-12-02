import { Router } from "express";

const router = Router();

export default router.get("/", (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ mode: "local" });
});
