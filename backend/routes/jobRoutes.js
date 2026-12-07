const express = require("express");
const { getJobs } = require("../services/telegramJobs");

const router = express.Router();

router.get("/", async (_req, res) => {
  res.json(await getJobs());
});

module.exports = router;
