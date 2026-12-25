import test from "node:test";
import assert from "node:assert/strict";

import { resolveApiBaseUrl } from "../src/api/config.js";

test("API configuration defaults to a production-safe same-origin path", () => {
  assert.equal(resolveApiBaseUrl(undefined), "/api/v1");
  assert.equal(resolveApiBaseUrl(""), "/api/v1");
});

test("API configuration trims explicit URLs and a trailing slash", () => {
  assert.equal(resolveApiBaseUrl(" https://api.example.test/api/v1/ "),
    "https://api.example.test/api/v1");
});
