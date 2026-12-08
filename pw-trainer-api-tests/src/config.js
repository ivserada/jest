const BASE_URL = (
  process.env.BASE_URL || "https://pw-trainer.onrender.com"
).replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = Number(process.env.REQUEST_TIMEOUT_MS || 60000);
const REALTIME_TIMEOUT_MS = Number(process.env.REALTIME_TIMEOUT_MS || 20000);
const SHARED_HOST = "pw-trainer.onrender.com";
const isSharedApi = new URL(BASE_URL).hostname === SHARED_HOST;
const destructiveRequested = process.env.RUN_DESTRUCTIVE === "1";
const destructiveEnabled = destructiveRequested && !isSharedApi;
const destructiveSkipReason =
  destructiveRequested && isSharedApi
    ? `refused on shared ${SHARED_HOST}; use a local/disposable BASE_URL`
    : "set RUN_DESTRUCTIVE=1 on a local/disposable BASE_URL";

module.exports = {
  BASE_URL,
  REQUEST_TIMEOUT_MS,
  REALTIME_TIMEOUT_MS,
  SHARED_HOST,
  isSharedApi,
  destructiveEnabled,
  destructiveSkipReason,
};
